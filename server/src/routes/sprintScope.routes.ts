import { Router } from 'express';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { asyncHandler } from '../utils/asyncHandler';
import { HttpError } from '../utils/httpError';
import { assertProjectRole } from '../services/access';
export const sprintScopeRouter=Router();
sprintScopeRouter.get('/sprints/:id/scope-history',requireAuth,asyncHandler(async(req,res)=>{
 const sprint=await prisma.sprint.findUnique({where:{id:req.params.id},select:{id:true,projectId:true}});
 if(!sprint) throw new HttpError(404,'Sprint not found');
 await assertProjectRole(sprint.projectId,req.user!.id);
 const changes=await prisma.sprintScopeChange.findMany({where:{sprintId:sprint.id},include:{actor:{select:{id:true,name:true}}},orderBy:{createdAt:'desc'},take:100});
 res.json({changes});
}));
