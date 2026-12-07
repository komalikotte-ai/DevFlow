import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { asyncHandler } from '../utils/asyncHandler';
import { HttpError } from '../utils/httpError';
import { validate } from '../middleware/validate';
import { requireAuth } from '../middleware/auth';
import { assertProjectRole } from '../services/access';
import { emitToProject } from '../lib/socket';

const createSchema = z.object({
  name: z.string().trim().min(2).max(100),
  goal: z.string().max(500).default(''),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
}).refine((v) => v.endDate > v.startDate, { message: 'endDate must be after startDate', path: ['endDate'] });
const updateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  goal: z.string().max(500).optional(),
  status: z.enum(['PLANNED', 'ACTIVE', 'COMPLETED']).optional(),
});

export const sprintsRouter = Router();

sprintsRouter.get('/projects/:projectId/sprints', requireAuth, asyncHandler(async (req, res) => {
  await assertProjectRole(req.params.projectId, req.user!.id);
  const sprints = await prisma.sprint.findMany({
    where: { projectId: req.params.projectId },
    include: { tasks: { select: { status: true, points: true } } },
    orderBy: { startDate: 'desc' },
  });
  res.json({
    sprints: sprints.map(({ tasks, ...s }) => ({
      ...s,
      totalTasks: tasks.length,
      doneTasks: tasks.filter((t) => t.status === 'DONE').length,
      totalPoints: tasks.reduce((a, t) => a + (t.points ?? 0), 0),
      donePoints: tasks.filter((t) => t.status === 'DONE').reduce((a, t) => a + (t.points ?? 0), 0),
    })),
  });
}));

sprintsRouter.post('/projects/:projectId/sprints', requireAuth, validate(createSchema), asyncHandler(async (req, res) => {
  await assertProjectRole(req.params.projectId, req.user!.id, 'MAINTAINER');
  const sprint = await prisma.sprint.create({ data: { ...req.body, projectId: req.params.projectId } });
  res.status(201).json({ sprint });
}));

sprintsRouter.patch('/sprints/:id', requireAuth, validate(updateSchema), asyncHandler(async (req, res) => {
  const sprint = await prisma.sprint.findUnique({ where: { id: req.params.id } });
  if (!sprint) throw new HttpError(404, 'Sprint not found');
  await assertProjectRole(sprint.projectId, req.user!.id, 'MAINTAINER');

  if (req.body.status === 'ACTIVE') {
    const active = await prisma.sprint.findFirst({ where: { projectId: sprint.projectId, status: 'ACTIVE', id: { not: sprint.id } } });
    if (active) throw new HttpError(409, `Sprint "${active.name}" is already active`);
  }
  const updated = await prisma.$transaction(async (tx) => {
    if (req.body.status === 'COMPLETED' && sprint.status !== 'COMPLETED') {
      // unfinished work returns to the backlog
      await tx.task.updateMany({ where: { sprintId: sprint.id, status: { not: 'DONE' } }, data: { sprintId: null } });
    }
    return tx.sprint.update({ where: { id: sprint.id }, data: req.body });
  });
  emitToProject(sprint.projectId, 'task:changed', { action: 'sprint' });
  res.json({ sprint: updated });
}));
