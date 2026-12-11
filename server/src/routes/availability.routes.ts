import {Router} from 'express';
import {z} from 'zod';
import {prisma} from '../lib/prisma';
import {requireAuth} from '../middleware/auth';
import {validate} from '../middleware/validate';
import {asyncHandler} from '../utils/asyncHandler';
import {HttpError} from '../utils/httpError';
import {assertProjectRole} from '../services/access';
import {emitToProject} from '../lib/socket';
const createSchema=z.object({kind:z.enum(['TIME_OFF','LIMITED','FOCUS']),startDate:z.coerce.date(),endDate:z.coerce.date(),note:z.string().max(500).default('')}).refine(v=>v.endDate>=v.startDate,{message:'End date must be on or after start date',path:['endDate']});
export const availabilityRouter=Router();
availabilityRouter.get('/projects/:projectId/availability',requireAuth,asyncHandler(async(req,res)=>{
 const member=await assertProjectRole(req.params.projectId,req.user!.id);
 const entries=await prisma.projectAvailability.findMany({where:{projectId:req.params.projectId},include:{user:{select:{id:true,name:true}}},orderBy:[{startDate:'asc'},{createdAt:'desc'}]});
 res.json({entries:entries.map(entry=>({...entry,canDelete:entry.userId===req.user!.id||['OWNER','MAINTAINER'].includes(member.role)}))});
}));
availabilityRouter.post('/projects/:projectId/availability',requireAuth,validate(createSchema),asyncHandler(async(req,res)=>{
 await assertProjectRole(req.params.projectId,req.user!.id,'DEVELOPER');
 const overlap=await prisma.projectAvailability.findFirst({where:{projectId:req.params.projectId,userId:req.user!.id,startDate:{lte:req.body.endDate},endDate:{gte:req.body.startDate}}});
 if(overlap) throw new HttpError(409,'This availability period overlaps an existing entry');
 const entry=await prisma.projectAvailability.create({data:{...req.body,projectId:req.params.projectId,userId:req.user!.id},include:{user:{select:{id:true,name:true}}}});
 emitToProject(req.params.projectId,'project:availability',{action:'created',id:entry.id});
 res.status(201).json({entry});
}));
availabilityRouter.delete('/availability/:id',requireAuth,asyncHandler(async(req,res)=>{
 const entry=await prisma.projectAvailability.findUnique({where:{id:req.params.id}});
 if(!entry) throw new HttpError(404,'Availability entry not found');
 const member=await assertProjectRole(entry.projectId,req.user!.id);
 if(entry.userId!==req.user!.id&&!['OWNER','MAINTAINER'].includes(member.role)) throw new HttpError(403,'Only the owner or a maintainer can remove this entry');
 await prisma.projectAvailability.delete({where:{id:entry.id}});
 emitToProject(entry.projectId,'project:availability',{action:'deleted',id:entry.id});
 res.status(204).end();
}));

const availabilityRange = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
}).refine((range) => !range.from || !range.to || range.to >= range.from, {
  message: 'to must be on or after from',
});

/** Summarize who is unavailable or in focus mode during a requested window. */
availabilityRouter.get('/projects/:projectId/availability/summary', requireAuth, validate(availabilityRange, 'query'), asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const range = availabilityRange.parse(req.query);
  const from = range.from ?? new Date();
  const to = range.to ?? new Date(from.getTime() + 30 * 864e5);
  const entries = await prisma.projectAvailability.findMany({
    where: { projectId, startDate: { lte: to }, endDate: { gte: from } },
    include: { user: { select: { id: true, name: true } } },
    orderBy: [{ startDate: 'asc' }, { user: { name: 'asc' } }],
  });
  const members = await prisma.projectMember.findMany({
    where: { projectId },
    select: { user: { select: { id: true, name: true } } },
  });
  const byMember = members.map(({ user }) => {
    const periods = entries.filter((entry) => entry.userId === user.id);
    return {
      user,
      periods,
      timeOffPeriods: periods.filter((entry) => entry.kind === 'TIME_OFF').length,
      limitedPeriods: periods.filter((entry) => entry.kind === 'LIMITED').length,
      focusPeriods: periods.filter((entry) => entry.kind === 'FOCUS').length,
      hasTimeOff: periods.some((entry) => entry.kind === 'TIME_OFF'),
    };
  });
  res.json({
    range: { from, to },
    totals: {
      members: members.length,
      membersWithTimeOff: byMember.filter((member) => member.hasTimeOff).length,
      entries: entries.length,
      timeOff: entries.filter((entry) => entry.kind === 'TIME_OFF').length,
      limited: entries.filter((entry) => entry.kind === 'LIMITED').length,
      focus: entries.filter((entry) => entry.kind === 'FOCUS').length,
    },
    members: byMember,
  });
}));

const coverageQuery = z.object({ from: z.coerce.date(), days: z.coerce.number().int().min(1).max(31).default(14) });
/** Build a daily team coverage series for sprint and meeting planning. */
availabilityRouter.get('/projects/:projectId/availability/coverage', requireAuth, validate(coverageQuery, 'query'), asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const { from, days } = coverageQuery.parse(req.query);
  const start = new Date(from); start.setUTCHours(0, 0, 0, 0);
  const end = new Date(start); end.setUTCDate(end.getUTCDate() + days);
  const [members, entries] = await Promise.all([
    prisma.projectMember.findMany({ where: { projectId }, select: { userId: true } }),
    prisma.projectAvailability.findMany({ where: { projectId, startDate: { lt: end }, endDate: { gte: start } },
      select: { userId: true, kind: true, startDate: true, endDate: true } }),
  ]);
  const series = Array.from({ length: days }, (_, index) => {
    const date = new Date(start); date.setUTCDate(date.getUTCDate() + index);
    const active = entries.filter((entry) => entry.startDate < new Date(date.getTime() + 864e5) && entry.endDate >= date);
    const count = (kind: 'TIME_OFF' | 'LIMITED' | 'FOCUS') => new Set(active.filter((entry) => entry.kind === kind).map((entry) => entry.userId)).size;
    const timeOff = count('TIME_OFF');
    return { date: date.toISOString().slice(0, 10), teamSize: members.length, timeOff,
      limited: count('LIMITED'), focus: count('FOCUS'), available: Math.max(0, members.length - timeOff) };
  });
  res.json({ range: { from: start, days }, teamSize: members.length, coverage: series });
}));
