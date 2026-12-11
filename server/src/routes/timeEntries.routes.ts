import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { HttpError } from '../utils/httpError';
import { assertProjectRole } from '../services/access';
import { emitToProject } from '../lib/socket';

const createSchema = z.object({
  durationMinutes: z.number().int().min(1).max(1440),
  description: z.string().trim().max(500).default(''),
  startedAt: z.coerce.date().optional(),
});
export const timeEntriesRouter = Router();

timeEntriesRouter.get('/tasks/:taskId/time-entries', requireAuth, asyncHandler(async (req, res) => {
  const task = await prisma.task.findUnique({ where: { id: req.params.taskId } });
  if (!task) throw new HttpError(404, 'Task not found');
  await assertProjectRole(task.projectId, req.user!.id);
  const entries = await prisma.timeEntry.findMany({
    where: { taskId: task.id },
    include: { user: { select: { id: true, name: true } } },
    orderBy: { startedAt: 'desc' },
  });
  res.json({ entries, totalMinutes: entries.reduce((sum, entry) => sum + entry.durationMinutes, 0) });
}));

timeEntriesRouter.post('/tasks/:taskId/time-entries', requireAuth, validate(createSchema), asyncHandler(async (req, res) => {
  const task = await prisma.task.findUnique({ where: { id: req.params.taskId } });
  if (!task) throw new HttpError(404, 'Task not found');
  await assertProjectRole(task.projectId, req.user!.id, 'DEVELOPER');
  const entry = await prisma.timeEntry.create({
    data: { ...req.body, taskId: task.id, userId: req.user!.id },
    include: { user: { select: { id: true, name: true } } },
  });
  emitToProject(task.projectId, 'task:changed', { taskId: task.id, action: 'time-logged' });
  res.status(201).json({ entry });
}));

timeEntriesRouter.delete('/time-entries/:id', requireAuth, asyncHandler(async (req, res) => {
  const entry = await prisma.timeEntry.findUnique({ where: { id: req.params.id }, include: { task: true } });
  if (!entry) throw new HttpError(404, 'Time entry not found');
  const member = await assertProjectRole(entry.task.projectId, req.user!.id);
  if (entry.userId !== req.user!.id && !['OWNER', 'MAINTAINER'].includes(member.role)) {
    throw new HttpError(403, 'Only the author or a project maintainer can remove this entry');
  }
  await prisma.timeEntry.delete({ where: { id: entry.id } });
  emitToProject(entry.task.projectId, 'task:changed', { taskId: entry.taskId, action: 'time-entry-removed' });
  res.status(204).end();
}));
