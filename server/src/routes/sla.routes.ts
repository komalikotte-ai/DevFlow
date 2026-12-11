import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { HttpError } from '../utils/httpError';
import { assertProjectRole } from '../services/access';
import { evaluateSla } from '../services/sla';

const policySchema = z.object({
  criticalHours: z.number().int().min(1).max(720),
  highHours: z.number().int().min(1).max(720),
  mediumHours: z.number().int().min(1).max(720),
  lowHours: z.number().int().min(1).max(720),
});
export const slaRouter = Router();

slaRouter.get('/projects/:projectId/sla', requireAuth, asyncHandler(async (req,res) => {
  await assertProjectRole(req.params.projectId, req.user!.id);
  const policy = await prisma.projectSlaPolicy.findUnique({ where: { projectId: req.params.projectId } });
  res.json({ policy: policy ?? { criticalHours: 4, highHours: 24, mediumHours: 72, lowHours: 120, projectId: req.params.projectId } });
}));
slaRouter.put('/projects/:projectId/sla', requireAuth, validate(policySchema), asyncHandler(async (req,res) => {
  await assertProjectRole(req.params.projectId, req.user!.id, 'MAINTAINER');
  const policy = await prisma.projectSlaPolicy.upsert({ where: { projectId: req.params.projectId }, create: { ...req.body, projectId: req.params.projectId }, update: req.body });
  res.json({ policy });
}));
slaRouter.get('/projects/:projectId/sla/overview', requireAuth, asyncHandler(async (req,res) => {
  await assertProjectRole(req.params.projectId, req.user!.id);
  const [policy, tasks] = await Promise.all([
    prisma.projectSlaPolicy.findUnique({ where: { projectId: req.params.projectId } }),
    prisma.task.findMany({ where: { projectId: req.params.projectId, status: { not: 'DONE' } }, select: { id: true, number: true, title: true, priority: true, status: true, createdAt: true, assignee: { select: { id: true, name: true } } } }),
  ]);
  const effective = policy ?? { criticalHours: 4, highHours: 24, mediumHours: 72, lowHours: 120 };
  const evaluated = evaluateSla(tasks, effective);
  res.json({ tasks: evaluated, breached: evaluated.filter(task => task.breached).length, monitored: evaluated.length });
}));

/** Break down SLA performance to make the largest sources of breaches visible. */
slaRouter.get('/projects/:projectId/sla/breakdown', requireAuth, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const [policy, tasks] = await Promise.all([
    prisma.projectSlaPolicy.findUnique({ where: { projectId } }),
    prisma.task.findMany({ where: { projectId, status: { not: 'DONE' } },
      select: { id: true, number: true, title: true, priority: true, status: true, createdAt: true,
        assignee: { select: { id: true, name: true } } } }),
  ]);
  const effective = policy ?? { criticalHours: 4, highHours: 24, mediumHours: 72, lowHours: 120 };
  const evaluated = evaluateSla(tasks, effective);
  const byPriority = new Map<string, { priority: string; breached: number; withinSla: number }>();
  const byAssignee = new Map<string, { assignee: { id: string; name: string } | null; breached: number; withinSla: number }>();
  for (const task of evaluated) {
    const priorityItem = byPriority.get(task.priority) ?? { priority: task.priority, breached: 0, withinSla: 0 };
    if (task.breached) priorityItem.breached += 1; else priorityItem.withinSla += 1;
    byPriority.set(task.priority, priorityItem);
    const key = task.assignee?.id ?? 'unassigned';
    const assigneeItem = byAssignee.get(key) ?? { assignee: task.assignee, breached: 0, withinSla: 0 };
    if (task.breached) assigneeItem.breached += 1; else assigneeItem.withinSla += 1;
    byAssignee.set(key, assigneeItem);
  }
  res.json({ monitored: evaluated.length, breached: evaluated.filter((task) => task.breached).length,
    byPriority: [...byPriority.values()], byAssignee: [...byAssignee.values()].sort((a, b) => b.breached - a.breached) });
}));
