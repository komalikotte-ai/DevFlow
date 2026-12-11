import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { HttpError } from '../utils/httpError';
import { assertProjectRole } from '../services/access';

const filtersSchema = z.object({
  status: z.enum(['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE']).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
  assigneeId: z.string().max(64).optional(),
  label: z.string().trim().min(1).max(30).optional(),
  backlog: z.boolean().optional(),
  boardFilter: z.enum(['all', 'active', 'backlog']).optional(),
});
const createSchema = z.object({ name: z.string().trim().min(2).max(50), filters: filtersSchema });
export const savedTaskViewsRouter = Router();

savedTaskViewsRouter.get('/projects/:projectId/saved-views', requireAuth, asyncHandler(async (req, res) => {
  await assertProjectRole(req.params.projectId, req.user!.id);
  const views = await prisma.savedTaskView.findMany({ where: { projectId: req.params.projectId, userId: req.user!.id }, orderBy: { name: 'asc' } });
  res.json({ views });
}));

savedTaskViewsRouter.post('/projects/:projectId/saved-views', requireAuth, validate(createSchema), asyncHandler(async (req, res) => {
  await assertProjectRole(req.params.projectId, req.user!.id);
  const view = await prisma.savedTaskView.create({ data: { projectId: req.params.projectId, userId: req.user!.id, ...req.body } });
  res.status(201).json({ view });
}));

savedTaskViewsRouter.delete('/saved-views/:id', requireAuth, asyncHandler(async (req, res) => {
  const view = await prisma.savedTaskView.findUnique({ where: { id: req.params.id } });
  if (!view) throw new HttpError(404, 'Saved view not found');
  if (view.userId !== req.user!.id) throw new HttpError(404, 'Saved view not found');
  await prisma.savedTaskView.delete({ where: { id: view.id } });
  res.status(204).end();
}));

const updateSavedViewSchema = z.object({
  name: z.string().trim().min(2).max(50).optional(),
  filters: filtersSchema.optional(),
}).refine((value) => Object.keys(value).length > 0, { message: 'Provide a name or filters to update' });
savedTaskViewsRouter.patch('/saved-views/:id', requireAuth, validate(updateSavedViewSchema), asyncHandler(async (req, res) => {
  const view = await prisma.savedTaskView.findUnique({ where: { id: req.params.id } });
  if (!view || view.userId !== req.user!.id) throw new HttpError(404, 'Saved view not found');
  const updated = await prisma.savedTaskView.update({ where: { id: view.id }, data: req.body });
  res.json({ view: updated });
}));
