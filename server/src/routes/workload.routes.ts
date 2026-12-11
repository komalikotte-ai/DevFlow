import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { HttpError } from '../utils/httpError';
import { assertProjectRole } from '../services/access';
import { buildWorkload } from '../services/workload';

const querySchema = z.object({
  sprintId: z.string().min(1).optional(),
  dueBefore: z.coerce.date().optional(),
  dueAfter: z.coerce.date().optional(),
}).refine((value) => !value.dueBefore || !value.dueAfter || value.dueAfter <= value.dueBefore, {
  message: 'dueAfter must be on or before dueBefore',
});

export const workloadRouter = Router();
workloadRouter.get('/projects/:projectId/workload', requireAuth, validate(querySchema, 'query'), asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const query = querySchema.parse(req.query);
  if (query.sprintId) {
    const sprint = await prisma.sprint.findFirst({ where: { id: query.sprintId, projectId }, select: { id: true } });
    if (!sprint) throw new HttpError(404, 'Sprint not found in this project');
  }
  const [members, tasks] = await Promise.all([
    prisma.projectMember.findMany({ where: { projectId }, include: { user: { select: { id: true, name: true } } } }),
    prisma.task.findMany({
      where: {
        projectId,
        sprintId: query.sprintId,
        dueDate: query.dueBefore || query.dueAfter ? {
          lte: query.dueBefore,
          gte: query.dueAfter,
        } : undefined,
      },
      select: { assigneeId: true, status: true, points: true, dueDate: true },
    }),
  ]);
  res.json({ ...buildWorkload(members, tasks), filters: { sprintId: query.sprintId ?? null, dueBefore: query.dueBefore ?? null, dueAfter: query.dueAfter ?? null } });
}));

const forecastQuery = z.object({ days: z.coerce.number().int().min(7).max(90).default(30) });
/** Forecast assigned and unassigned effort due within a bounded planning window. */
workloadRouter.get('/projects/:projectId/workload/forecast', requireAuth, validate(forecastQuery, 'query'), asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const { days } = forecastQuery.parse(req.query);
  const now = new Date();
  const end = new Date(now.getTime() + days * 864e5);
  const [members, tasks] = await Promise.all([
    prisma.projectMember.findMany({ where: { projectId }, include: { user: { select: { id: true, name: true } } } }),
    prisma.task.findMany({ where: { projectId, status: { not: 'DONE' }, dueDate: { not: null, lte: end } },
      select: { id: true, number: true, title: true, points: true, dueDate: true, assigneeId: true, priority: true },
      orderBy: [{ dueDate: 'asc' }, { priority: 'desc' }] }),
  ]);
  const people = new Map(members.map((member) => [member.user.id, { user: member.user, taskCount: 0, estimatedPoints: 0, unestimated: 0, tasks: [] as typeof tasks }]));
  const unassigned = { user: null, taskCount: 0, estimatedPoints: 0, unestimated: 0, tasks: [] as typeof tasks };
  for (const task of tasks) {
    const bucket = task.assigneeId ? people.get(task.assigneeId) : undefined;
    const target = bucket ?? unassigned;
    target.taskCount += 1;
    target.estimatedPoints += task.points ?? 0;
    if (task.points === null) target.unestimated += 1;
    target.tasks.push(task);
  }
  const assigned = [...people.values()].filter((item) => item.taskCount > 0);
  res.json({ window: { start: now, end, days }, summary: {
    tasks: tasks.length, estimatedPoints: tasks.reduce((sum, task) => sum + (task.points ?? 0), 0),
    unestimated: tasks.filter((task) => task.points === null).length, unassigned: unassigned.taskCount,
  }, assignees: assigned, unassigned });
}));
