import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { HttpError } from '../utils/httpError';
import { assertProjectRole } from '../services/access';
import { emitToProject } from '../lib/socket';

const createSchema = z.object({ name: z.string().trim().min(2).max(100), description: z.string().max(1000).default(''), targetDate: z.union([z.coerce.date(), z.null()]).optional() });
const updateSchema = z.object({ name: z.string().trim().min(2).max(100).optional(), description: z.string().max(1000).optional(), targetDate: z.coerce.date().nullable().optional(), status: z.enum(['PLANNED', 'IN_PROGRESS', 'COMPLETED']).optional() });
export const milestonesRouter = Router();

milestonesRouter.get('/projects/:projectId/milestones', requireAuth, asyncHandler(async (req, res) => {
  await assertProjectRole(req.params.projectId, req.user!.id);
  const milestones = await prisma.projectMilestone.findMany({ where: { projectId: req.params.projectId }, orderBy: [{ targetDate: 'asc' }, { createdAt: 'asc' }] });
  res.json({ milestones });
}));

milestonesRouter.post('/projects/:projectId/milestones', requireAuth, validate(createSchema), asyncHandler(async (req, res) => {
  await assertProjectRole(req.params.projectId, req.user!.id, 'MAINTAINER');
  const milestone = await prisma.projectMilestone.create({ data: { ...req.body, projectId: req.params.projectId } });
  emitToProject(req.params.projectId, 'project:milestone', { action: 'created', milestoneId: milestone.id });
  res.status(201).json({ milestone });
}));

milestonesRouter.patch('/milestones/:id', requireAuth, validate(updateSchema), asyncHandler(async (req, res) => {
  const current = await prisma.projectMilestone.findUnique({ where: { id: req.params.id } });
  if (!current) throw new HttpError(404, 'Milestone not found');
  await assertProjectRole(current.projectId, req.user!.id, 'MAINTAINER');
  const milestone = await prisma.projectMilestone.update({ where: { id: current.id }, data: req.body });
  emitToProject(current.projectId, 'project:milestone', { action: 'updated', milestoneId: milestone.id });
  res.json({ milestone });
}));

milestonesRouter.delete('/milestones/:id', requireAuth, asyncHandler(async (req, res) => {
  const current = await prisma.projectMilestone.findUnique({ where: { id: req.params.id } });
  if (!current) throw new HttpError(404, 'Milestone not found');
  await assertProjectRole(current.projectId, req.user!.id, 'MAINTAINER');
  await prisma.projectMilestone.delete({ where: { id: current.id } });
  res.status(204).end();
}));
