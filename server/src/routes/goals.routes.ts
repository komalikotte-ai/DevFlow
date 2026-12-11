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
