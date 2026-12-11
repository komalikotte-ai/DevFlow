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
