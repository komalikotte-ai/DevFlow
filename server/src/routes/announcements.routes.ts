import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { HttpError } from '../utils/httpError';
import { assertProjectRole } from '../services/access';
import { emitToProject } from '../lib/socket';

const createSchema=z.object({title:z.string().trim().min(3).max(160),body:z.string().trim().min(1).max(5000),expiresAt:z.union([z.coerce.date(),z.null()]).optional()});
const updateSchema=z.object({title:z.string().trim().min(3).max(160).optional(),body:z.string().trim().min(1).max(5000).optional(),pinned:z.boolean().optional(),expiresAt:z.union([z.coerce.date(),z.null()]).optional()}).refine(v=>Object.keys(v).length>0);
export const announcementsRouter=Router();
announcementsRouter.get('/projects/:projectId/announcements',requireAuth,asyncHandler(async(req,res)=>{
 await assertProjectRole(req.params.projectId,req.user!.id);
 const announcements=await prisma.projectAnnouncement.findMany({where:{projectId:req.params.projectId,OR:[{expiresAt:null},{expiresAt:{gt:new Date()}}]},include:{author:{select:{id:true,name:true}}},orderBy:[{pinned:'desc'},{createdAt:'desc'}]});
 res.json({announcements});
}));
announcementsRouter.post('/projects/:projectId/announcements',requireAuth,validate(createSchema),asyncHandler(async(req,res)=>{
 await assertProjectRole(req.params.projectId,req.user!.id,'MAINTAINER');
 const announcement=await prisma.projectAnnouncement.create({data:{...req.body,projectId:req.params.projectId,authorId:req.user!.id},include:{author:{select:{id:true,name:true}}}});
 emitToProject(req.params.projectId,'project:announcement',{action:'created',id:announcement.id});
 res.status(201).json({announcement});
}));
announcementsRouter.patch('/announcements/:id',requireAuth,validate(updateSchema),asyncHandler(async(req,res)=>{
 const current=await prisma.projectAnnouncement.findUnique({where:{id:req.params.id}});
 if(!current) throw new HttpError(404,'Announcement not found');
 await assertProjectRole(current.projectId,req.user!.id,'MAINTAINER');
 const announcement=await prisma.projectAnnouncement.update({where:{id:current.id},data:req.body,include:{author:{select:{id:true,name:true}}}});
 emitToProject(current.projectId,'project:announcement',{action:'updated',id:current.id});
 res.json({announcement});
}));
announcementsRouter.delete('/announcements/:id',requireAuth,asyncHandler(async(req,res)=>{
 const current=await prisma.projectAnnouncement.findUnique({where:{id:req.params.id}});
 if(!current) throw new HttpError(404,'Announcement not found');
 await assertProjectRole(current.projectId,req.user!.id,'MAINTAINER');
 await prisma.projectAnnouncement.delete({where:{id:current.id}});
 emitToProject(current.projectId,'project:announcement',{action:'deleted',id:current.id});
 res.status(204).end();
}));

/** Help maintainers review expired notices and notices nearing their expiry date. */
announcementsRouter.get('/projects/:projectId/announcements/expiry-queue',requireAuth,asyncHandler(async(req,res)=>{
 const projectId=req.params.projectId;
 await assertProjectRole(projectId,req.user!.id,'MAINTAINER');
 const now=new Date();
 const horizon=new Date(now.getTime()+7*864e5);
 const [expired, expiring]=await Promise.all([
  prisma.projectAnnouncement.findMany({where:{projectId,expiresAt:{lt:now}},include:{author:{select:{id:true,name:true}}},orderBy:{expiresAt:'asc'},take:100}),
  prisma.projectAnnouncement.findMany({where:{projectId,expiresAt:{gte:now,lte:horizon}},include:{author:{select:{id:true,name:true}}},orderBy:{expiresAt:'asc'},take:100}),
 ]);
 res.json({summary:{expired:expired.length,expiringWithinSevenDays:expiring.length},expired,expiring});
}));
