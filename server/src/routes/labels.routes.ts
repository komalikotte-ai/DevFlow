import {Router} from 'express';
import {z} from 'zod';
import {prisma} from '../lib/prisma';
import {requireAuth} from '../middleware/auth';
import {validate} from '../middleware/validate';
import {asyncHandler} from '../utils/asyncHandler';
import {HttpError} from '../utils/httpError';
import {assertProjectRole} from '../services/access';
const createSchema=z.object({name:z.string().trim().min(1).max(30).transform(v=>v.toLowerCase()),color:z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#64748b'),description:z.string().max(300).default('')});
const updateSchema=z.object({color:z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),description:z.string().max(300).optional()}).refine(v=>Object.keys(v).length>0);
export const labelsRouter=Router();
labelsRouter.get('/projects/:projectId/labels',requireAuth,asyncHandler(async(req,res)=>{
 await assertProjectRole(req.params.projectId,req.user!.id);
 const [labels,tasks]=await Promise.all([prisma.projectLabel.findMany({where:{projectId:req.params.projectId},orderBy:{name:'asc'}}),prisma.task.findMany({where:{projectId:req.params.projectId},select:{labels:true}})]);
 const counts=new Map<string,number>();
 for(const task of tasks) for(const name of new Set(task.labels)) counts.set(name,(counts.get(name)??0)+1);
 res.json({labels:labels.map(label=>({...label,usageCount:counts.get(label.name)??0}))});
}));
labelsRouter.post('/projects/:projectId/labels',requireAuth,validate(createSchema),asyncHandler(async(req,res)=>{
 await assertProjectRole(req.params.projectId,req.user!.id,'MAINTAINER');
 const label=await prisma.projectLabel.create({data:{...req.body,projectId:req.params.projectId}});
 res.status(201).json({label});
}));
labelsRouter.patch('/labels/:id',requireAuth,validate(updateSchema),asyncHandler(async(req,res)=>{
 const label=await prisma.projectLabel.findUnique({where:{id:req.params.id}});
 if(!label) throw new HttpError(404,'Label not found');
 await assertProjectRole(label.projectId,req.user!.id,'MAINTAINER');
 const updated=await prisma.projectLabel.update({where:{id:label.id},data:req.body});
 res.json({label:updated});
}));
labelsRouter.delete('/labels/:id',requireAuth,asyncHandler(async(req,res)=>{
 const label=await prisma.projectLabel.findUnique({where:{id:req.params.id}});
 if(!label) throw new HttpError(404,'Label not found');
 await assertProjectRole(label.projectId,req.user!.id,'MAINTAINER');
 await prisma.projectLabel.delete({where:{id:label.id}});
 res.status(204).end();
}));

/** Find unused catalog labels and task labels that are not registered in the catalog. */
labelsRouter.get('/projects/:projectId/labels/audit',requireAuth,asyncHandler(async(req,res)=>{
 const projectId=req.params.projectId;
 await assertProjectRole(projectId,req.user!.id);
 const [catalog,tasks]=await Promise.all([
  prisma.projectLabel.findMany({where:{projectId},orderBy:{name:'asc'}}),
  prisma.task.findMany({where:{projectId},select:{labels:true}}),
 ]);
 const usage=new Map<string,number>();
 for(const task of tasks) for(const name of new Set(task.labels)) usage.set(name,(usage.get(name)??0)+1);
 const catalogNames=new Set(catalog.map(label=>label.name));
 const unused=catalog.filter(label=>(usage.get(label.name)??0)===0);
 const unregistered=[...usage.entries()].filter(([name])=>!catalogNames.has(name)).map(([name,count])=>({name,count})).sort((a,b)=>b.count-a.count);
 res.json({summary:{catalogLabels:catalog.length,usedCatalogLabels:catalog.length-unused.length,unusedLabels:unused.length,unregisteredLabels:unregistered.length},
  unused:unused.map(label=>({...label,usageCount:0})),unregistered:unregistered.map(label=>({...label,registered:false}))});
}));
