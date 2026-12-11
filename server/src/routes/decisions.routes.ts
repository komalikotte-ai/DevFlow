import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { HttpError } from '../utils/httpError';
import { assertProjectRole } from '../services/access';

const createSchema=z.object({title:z.string().trim().min(5).max(180),context:z.string().trim().min(10).max(5000),decision:z.string().trim().min(5).max(5000),consequences:z.string().max(5000).default('')});
const updateSchema=z.object({title:z.string().trim().min(5).max(180).optional(),context:z.string().trim().min(10).max(5000).optional(),decision:z.string().trim().min(5).max(5000).optional(),consequences:z.string().max(5000).optional(),status:z.enum(['PROPOSED','ACCEPTED','REJECTED','SUPERSEDED']).optional()}).refine(v=>Object.keys(v).length>0);
export const decisionsRouter=Router();
decisionsRouter.get('/projects/:projectId/decisions',requireAuth,asyncHandler(async(req,res)=>{
 await assertProjectRole(req.params.projectId,req.user!.id);
 const decisions=await prisma.architectureDecision.findMany({where:{projectId:req.params.projectId},include:{author:{select:{id:true,name:true}}},orderBy:{number:'desc'}});
 res.json({decisions});
}));
decisionsRouter.post('/projects/:projectId/decisions',requireAuth,validate(createSchema),asyncHandler(async(req,res)=>{
 await assertProjectRole(req.params.projectId,req.user!.id,'DEVELOPER');
 const decision=await prisma.$transaction(async tx=>{
  const latest=await tx.architectureDecision.aggregate({where:{projectId:req.params.projectId},_max:{number:true}});
  return tx.architectureDecision.create({data:{...req.body,projectId:req.params.projectId,authorId:req.user!.id,number:(latest._max.number??0)+1},include:{author:{select:{id:true,name:true}}}});
 });
 res.status(201).json({decision});
}));
decisionsRouter.patch('/decisions/:id',requireAuth,validate(updateSchema),asyncHandler(async(req,res)=>{
 const current=await prisma.architectureDecision.findUnique({where:{id:req.params.id}});
 if(!current) throw new HttpError(404,'Decision record not found');
 const member=await assertProjectRole(current.projectId,req.user!.id);
 if(current.authorId!==req.user!.id&&!['OWNER','MAINTAINER'].includes(member.role)) throw new HttpError(403,'Only the author or a maintainer can update this decision');
 const decision=await prisma.architectureDecision.update({where:{id:current.id},data:req.body,include:{author:{select:{id:true,name:true}}}});
 res.json({decision});
}));
decisionsRouter.delete('/decisions/:id',requireAuth,asyncHandler(async(req,res)=>{
 const current=await prisma.architectureDecision.findUnique({where:{id:req.params.id}});
 if(!current) throw new HttpError(404,'Decision record not found');
 const member=await assertProjectRole(current.projectId,req.user!.id);
 if(current.authorId!==req.user!.id&&!['OWNER','MAINTAINER'].includes(member.role)) throw new HttpError(403,'Only the author or a maintainer can delete this decision');
 await prisma.architectureDecision.delete({where:{id:current.id}});
 res.status(204).end();
}));

/** Provide a compact decision register for governance and follow-up. */
decisionsRouter.get('/projects/:projectId/decisions/report', requireAuth, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const decisions = await prisma.architectureDecision.findMany({
    where: { projectId },
    select: { id: true, number: true, title: true, status: true, createdAt: true, updatedAt: true,
      author: { select: { id: true, name: true } } },
    orderBy: [{ number: 'desc' }],
  });
  const now = new Date();
  const open = decisions.filter((decision) => decision.status === 'PROPOSED');
  const aged = open.filter((decision) => now.getTime() - decision.createdAt.getTime() >= 14 * 864e5);
  const byStatus = { proposed: open.length, accepted: decisions.filter((d) => d.status === 'ACCEPTED').length,
    rejected: decisions.filter((d) => d.status === 'REJECTED').length,
    superseded: decisions.filter((d) => d.status === 'SUPERSEDED').length };
  res.json({ summary: { total: decisions.length, ...byStatus, proposalsOlderThan14Days: aged.length },
    awaitingDecision: aged, decisions });
}));
