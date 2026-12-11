import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { HttpError } from '../utils/httpError';
import { assertProjectRole } from '../services/access';
import { emitToProject } from '../lib/socket';

const goalSchema = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().max(2000).default(''),
  targetValue: z.number().finite().nullable().optional(),
  currentValue: z.number().finite().nullable().optional(),
  unit: z.string().trim().max(30).default(''),
  status: z.enum(['NOT_STARTED', 'ON_TRACK', 'AT_RISK', 'COMPLETED']).default('NOT_STARTED'),
  dueDate: z.union([z.coerce.date(), z.null()]).optional(),
});
const updateSchema = goalSchema.partial();
export const goalsRouter = Router();

goalsRouter.get('/projects/:projectId/goals', requireAuth, asyncHandler(async (req, res) => {
  await assertProjectRole(req.params.projectId, req.user!.id);
  const goals = await prisma.projectGoal.findMany({ where: { projectId: req.params.projectId }, include: { createdBy: { select: { id: true, name: true } } }, orderBy: [{ dueDate: 'asc' }, { createdAt: 'desc' }] });
  res.json({ goals });
}));

goalsRouter.post('/projects/:projectId/goals', requireAuth, validate(goalSchema), asyncHandler(async (req, res) => {
  await assertProjectRole(req.params.projectId, req.user!.id, 'MAINTAINER');
  const goal = await prisma.projectGoal.create({ data: { ...req.body, projectId: req.params.projectId, createdById: req.user!.id } });
  emitToProject(req.params.projectId, 'task:changed', { action: 'goal-created' });
  res.status(201).json({ goal });
}));

goalsRouter.patch('/goals/:id', requireAuth, validate(updateSchema), asyncHandler(async (req, res) => {
  const existing = await prisma.projectGoal.findUnique({ where: { id: req.params.id } });
  if (!existing) throw new HttpError(404, 'Goal not found');
  await assertProjectRole(existing.projectId, req.user!.id, 'MAINTAINER');
  const goal = await prisma.projectGoal.update({ where: { id: existing.id }, data: req.body });
  emitToProject(existing.projectId, 'task:changed', { action: 'goal-updated' });
  res.json({ goal });
}));

goalsRouter.delete('/goals/:id', requireAuth, asyncHandler(async (req, res) => {
  const goal = await prisma.projectGoal.findUnique({ where: { id: req.params.id } });
  if (!goal) throw new HttpError(404, 'Goal not found');
  await assertProjectRole(goal.projectId, req.user!.id, 'MAINTAINER');
  await prisma.projectGoal.delete({ where: { id: goal.id } });
  emitToProject(goal.projectId, 'task:changed', { action: 'goal-deleted' });
  res.status(204).end();
}));

/** Return normalized progress and due-date health for every project goal. */
goalsRouter.get('/projects/:projectId/goals/progress', requireAuth, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const goals = await prisma.projectGoal.findMany({
    where: { projectId },
    select: { id: true, title: true, targetValue: true, currentValue: true, unit: true, status: true, dueDate: true, updatedAt: true },
    orderBy: [{ dueDate: 'asc' }, { title: 'asc' }],
  });
  const now = new Date();
  const items = goals.map((goal) => {
    const measurable = goal.targetValue !== null && goal.targetValue > 0 && goal.currentValue !== null;
    const percent = measurable ? Math.max(0, Math.min(100, Math.round(goal.currentValue! / goal.targetValue! * 100))) : null;
    const overdue = !!goal.dueDate && goal.dueDate < now && goal.status !== 'COMPLETED';
    const staleDays = Math.floor((now.getTime() - goal.updatedAt.getTime()) / 864e5);
    return { ...goal, progressPercent: percent, overdue, staleDays, needsAttention: overdue || goal.status === 'AT_RISK' || staleDays >= 14 };
  });
  res.json({
    goals: items,
    summary: {
      total: items.length,
      completed: items.filter((goal) => goal.status === 'COMPLETED').length,
      overdue: items.filter((goal) => goal.overdue).length,
      atRisk: items.filter((goal) => goal.status === 'AT_RISK').length,
      needsAttention: items.filter((goal) => goal.needsAttention).length,
      measurable: items.filter((goal) => goal.progressPercent !== null).length,
    },
  });
}));

/** Identify goals that need follow-up, including stale updates and overdue targets. */
goalsRouter.get('/projects/:projectId/goals/attention', requireAuth, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const now = new Date();
  const goals = await prisma.projectGoal.findMany({
    where: { projectId, status: { not: 'COMPLETED' } },
    select: { id: true, title: true, status: true, targetValue: true, currentValue: true, unit: true, dueDate: true, updatedAt: true },
    orderBy: [{ dueDate: 'asc' }, { updatedAt: 'asc' }],
  });
  const items = goals.map((goal) => {
    const overdue = !!goal.dueDate && goal.dueDate < now;
    const staleDays = Math.floor((now.getTime() - goal.updatedAt.getTime()) / 864e5);
    const measurable = goal.targetValue !== null && goal.targetValue > 0 && goal.currentValue !== null;
    const progressPercent = measurable ? Math.max(0, Math.min(100, Math.round(goal.currentValue! / goal.targetValue! * 100))) : null;
    return { ...goal, overdue, staleDays, progressPercent, reason: overdue ? 'OVERDUE' : goal.status === 'AT_RISK' ? 'AT_RISK' : staleDays >= 14 ? 'STALE' : 'REVIEW' };
  });
  res.json({ total: items.length, overdue: items.filter((g) => g.overdue).length,
    atRisk: items.filter((g) => g.status === 'AT_RISK').length,
    stale: items.filter((g) => g.staleDays >= 14).length, goals: items });
}));
