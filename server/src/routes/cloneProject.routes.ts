import {Router} from 'express';
import {z} from 'zod';
import {prisma} from '../lib/prisma';
import {requireAuth} from '../middleware/auth';
import {validate} from '../middleware/validate';
import {asyncHandler} from '../utils/asyncHandler';
import {HttpError} from '../utils/httpError';
import {assertProjectRole} from '../services/access';
const cloneSchema=z.object({name:z.string().trim().min(2).max(80),key:z.string().trim().toUpperCase().regex(/^[A-Z]{2,6}$/,'Key must be 2-6 letters')});
export const cloneProjectRouter=Router();
cloneProjectRouter.post('/projects/:id/clone',requireAuth,validate(cloneSchema),asyncHandler(async(req,res)=>{
 const member=await assertProjectRole(req.params.id,req.user!.id,'MAINTAINER');
 const source=await prisma.project.findUnique({where:{id:req.params.id},include:{sprints:true,tasks:true,taskTemplates:true,milestones:true,goals:true,releases:true,labels:true}});
 if(!source) throw new HttpError(404,'Project not found');
 if(await prisma.project.findUnique({where:{key:req.body.key}})) throw new HttpError(409,'A project with this key already exists');
 const cloned=await prisma.$transaction(async tx=>{
  const project=await tx.project.create({data:{name:req.body.name,key:req.body.key,description:source.description,ownerId:req.user!.id,members:{create:{userId:req.user!.id,role:'OWNER'}}}});
  const sprintIds=new Map<string,string>();
  for(const sprint of source.sprints){
   const created=await tx.sprint.create({data:{projectId:project.id,name:sprint.name,goal:sprint.goal,startDate:sprint.startDate,endDate:sprint.endDate,status:'PLANNED',capacityPoints:sprint.capacityPoints}});
   sprintIds.set(sprint.id,created.id);
  }
  let number=0;
  for(const task of source.tasks){
   number+=1;
   await tx.task.create({data:{number,projectId:project.id,sprintId:task.sprintId?sprintIds.get(task.sprintId)??null:null,title:task.title,description:task.description,status:'TODO',priority:task.priority,labels:task.labels,points:task.points,dueDate:task.dueDate,assigneeId:null,reporterId:req.user!.id,completedAt:null}});
  }
  await tx.project.update({where:{id:project.id},data:{taskCounter:number}});
  if(source.taskTemplates.length) await tx.taskTemplate.createMany({data:source.taskTemplates.map(t=>({projectId:project.id,createdById:req.user!.id,name:t.name,description:t.description,priority:t.priority,points:t.points,labels:t.labels}))});
  if(source.milestones.length) await tx.projectMilestone.createMany({data:source.milestones.map(m=>({projectId:project.id,name:m.name,description:m.description,targetDate:m.targetDate,status:'PLANNED'}))});
  if(source.goals.length) await tx.projectGoal.createMany({data:source.goals.map(g=>({projectId:project.id,createdById:req.user!.id,title:g.title,description:g.description,targetValue:g.targetValue,currentValue:0,unit:g.unit,status:'NOT_STARTED',dueDate:g.dueDate}))});
  if(source.releases.length) await tx.projectRelease.createMany({data:source.releases.map(r=>({projectId:project.id,name:r.name,version:r.version,description:r.description,status:'PLANNED',targetDate:r.targetDate}))});
  if(source.labels.length) await tx.projectLabel.createMany({data:source.labels.map(l=>({projectId:project.id,name:l.name,color:l.color,description:l.description}))});
  return tx.project.findUniqueOrThrow({where:{id:project.id},include:{_count:{select:{tasks:true,members:true}}}});
 });
 res.status(201).json({project:cloned,clonedFrom:source.id,summary:{tasks:source.tasks.length,sprints:source.sprints.length,templates:source.taskTemplates.length,goals:source.goals.length,milestones:source.milestones.length,releases:source.releases.length,labels:source.labels.length}});
}));
