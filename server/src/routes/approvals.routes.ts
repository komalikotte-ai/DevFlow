import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { HttpError } from '../utils/httpError';
import { assertProjectRole } from '../services/access';
import { notify } from '../services/notifications';
import { emitToProject } from '../lib/socket';

const requestSchema=z.object({reviewerId:z.string().min(1),note:z.string().max(2000).default('')});
const resolveSchema=z.object({status:z.enum(['APPROVED','REJECTED']),note:z.string().max(2000).optional()});
export const approvalsRouter=Router();
approvalsRouter.get('/tasks/:taskId/approvals',requireAuth,asyncHandler(async(req,res)=>{
 const task=await prisma.task.findUnique({where:{id:req.params.taskId},select:{id:true,projectId:true}});
 if(!task) throw new HttpError(404,'Task not found');
 await assertProjectRole(task.projectId,req.user!.id);
 const approvals=await prisma.taskApproval.findMany({where:{taskId:task.id},include:{requester:{select:{id:true,name:true}},reviewer:{select:{id:true,name:true}}},orderBy:{requestedAt:'desc'}});
 res.json({approvals});
}));
approvalsRouter.post('/tasks/:taskId/approvals',requireAuth,validate(requestSchema),asyncHandler(async(req,res)=>{
 const task=await prisma.task.findUnique({where:{id:req.params.taskId},select:{id:true,projectId:true,title:true}});
 if(!task) throw new HttpError(404,'Task not found');
 await assertProjectRole(task.projectId,req.user!.id,'DEVELOPER');
 const reviewer=await prisma.projectMember.findUnique({where:{projectId_userId:{projectId:task.projectId,userId:req.body.reviewerId}}});
 if(!reviewer||!['OWNER','MAINTAINER'].includes(reviewer.role)) throw new HttpError(400,'Reviewer must be a project owner or maintainer');
 const pending=await prisma.taskApproval.findFirst({where:{taskId:task.id,status:'PENDING'}});
 if(pending) throw new HttpError(409,'This task already has a pending approval request');
 const approval=await prisma.taskApproval.create({data:{taskId:task.id,requesterId:req.user!.id,reviewerId:req.body.reviewerId,note:req.body.note},include:{requester:{select:{id:true,name:true}},reviewer:{select:{id:true,name:true}}}});
 await notify(req.body.reviewerId,'APPROVAL_REQUEST',`Approval requested for "${task.title}"`,`/projects/${task.projectId}?task=${task.id}`);
 emitToProject(task.projectId,'task:changed',{taskId:task.id,action:'approval-requested'});
 res.status(201).json({approval});
}));
approvalsRouter.patch('/task-approvals/:id',requireAuth,validate(resolveSchema),asyncHandler(async(req,res)=>{
 const current=await prisma.taskApproval.findUnique({where:{id:req.params.id},include:{task:{select:{projectId:true,title:true}}}});
 if(!current) throw new HttpError(404,'Approval request not found');
 const member=await assertProjectRole(current.task.projectId,req.user!.id);
 if(current.reviewerId!==req.user!.id&&!['OWNER','MAINTAINER'].includes(member.role)) throw new HttpError(403,'Only the assigned reviewer or a maintainer can resolve this request');
 if(current.status!=='PENDING') throw new HttpError(409,'Approval request has already been resolved');
 const approval=await prisma.taskApproval.update({where:{id:current.id},data:{status:req.body.status,note:req.body.note??current.note,resolvedAt:new Date()},include:{requester:{select:{id:true,name:true}},reviewer:{select:{id:true,name:true}}}});
 await notify(current.requesterId,'APPROVAL_RESOLVED',`Your approval request for "${current.task.title}" was ${req.body.status.toLowerCase()}`,`/projects/${current.task.projectId}?task=${current.taskId}`);
 emitToProject(current.task.projectId,'task:changed',{taskId:current.taskId,action:'approval-resolved'});
 res.json({approval});
}));

/** Give maintainers a project-wide view of pending and resolved approvals. */
approvalsRouter.get('/projects/:projectId/approvals/report', requireAuth, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const approvals = await prisma.taskApproval.findMany({
    where: { task: { projectId } },
    include: {
      task: { select: { id: true, number: true, title: true } },
      requester: { select: { id: true, name: true } },
      reviewer: { select: { id: true, name: true } },
    },
    orderBy: { requestedAt: 'desc' },
    take: 200,
  });
  const now = new Date();
  const pending = approvals.filter((item) => item.status === 'PENDING');
  const resolved = approvals.filter((item) => item.status !== 'PENDING' && item.resolvedAt);
  const averageResolutionHours = resolved.length
    ? Math.round(resolved.reduce((sum, item) => sum + (item.resolvedAt!.getTime() - item.requestedAt.getTime()), 0) / resolved.length / 36e5 * 10) / 10
    : null;
  const byReviewer = new Map<string, { reviewer: { id: string; name: string }; pending: number; resolved: number }>();
  for (const item of approvals) {
    const entry = byReviewer.get(item.reviewerId) ?? { reviewer: item.reviewer, pending: 0, resolved: 0 };
    if (item.status === 'PENDING') entry.pending += 1;
    else entry.resolved += 1;
    byReviewer.set(item.reviewerId, entry);
  }
  res.json({
    summary: {
      returned: approvals.length,
      pending: pending.length,
      approved: approvals.filter((item) => item.status === 'APPROVED').length,
      rejected: approvals.filter((item) => item.status === 'REJECTED').length,
      averageResolutionHours,
      oldestPendingHours: pending.length ? Math.round(Math.max(...pending.map((item) => now.getTime() - item.requestedAt.getTime())) / 36e5 * 10) / 10 : null,
    },
    reviewers: [...byReviewer.values()].sort((a, b) => b.pending - a.pending),
    pendingRequests: pending.map((item) => ({
      id: item.id, task: item.task, requester: item.requester, reviewer: item.reviewer,
      requestedAt: item.requestedAt,
      ageHours: Math.round((now.getTime() - item.requestedAt.getTime()) / 36e5 * 10) / 10,
    })),
  });
}));

const reviewerInboxQuery = z.object({ limit: z.coerce.number().int().min(1).max(100).default(30) });
/** Give each reviewer a focused list of approvals awaiting their decision. */
approvalsRouter.get('/approvals/inbox', requireAuth, validate(reviewerInboxQuery, 'query'), asyncHandler(async (req, res) => {
  const { limit } = reviewerInboxQuery.parse(req.query);
  const approvals = await prisma.taskApproval.findMany({
    where: { reviewerId: req.user!.id, status: 'PENDING' },
    include: { task: { select: { id: true, number: true, title: true, status: true, priority: true,
      project: { select: { id: true, key: true, name: true } } } },
      requester: { select: { id: true, name: true } } },
    orderBy: [{ requestedAt: 'asc' }, { id: 'asc' }],
    take: limit + 1,
  });
  const now = new Date();
  const hasMore = approvals.length > limit;
  const items = hasMore ? approvals.slice(0, limit) : approvals;
  res.json({ pending: items.length, hasMore, approvals: items.map((item) => ({
    id: item.id, task: item.task, requester: item.requester, note: item.note,
    requestedAt: item.requestedAt, ageHours: Math.round((now.getTime() - item.requestedAt.getTime()) / 36e5 * 10) / 10,
  })) });
}));
