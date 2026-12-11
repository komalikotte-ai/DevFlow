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
  capacityPoints: z.number().int().min(1).max(10000).nullable().optional(),
}).refine((v) => v.endDate > v.startDate, { message: 'endDate must be after startDate', path: ['endDate'] });
const updateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  goal: z.string().max(500).optional(),
  status: z.enum(['PLANNED', 'ACTIVE', 'COMPLETED']).optional(),
  capacityPoints: z.number().int().min(1).max(10000).nullable().optional(),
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
      capacityPoints: s.capacityPoints,
      capacityUsed: s.capacityPoints ? Math.round(tasks.reduce((a, t) => a + (t.points ?? 0), 0) / s.capacityPoints * 100) : null,
    })),
  });
}));

sprintsRouter.get('/projects/:projectId/sprints/velocity', requireAuth, asyncHandler(async (req, res) => {
  await assertProjectRole(req.params.projectId, req.user!.id);
  const limit = Math.min(20, Math.max(1, Number.parseInt(String(req.query.limit ?? '8'), 10) || 8));
  const sprints = await prisma.sprint.findMany({
    where: { projectId: req.params.projectId, status: 'COMPLETED' },
    include: { tasks: { select: { status: true, points: true } } },
    orderBy: [{ endDate: 'desc' }, { createdAt: 'desc' }],
    take: limit,
  });
  const history = sprints.reverse().map((sprint) => {
    const committedPoints = sprint.tasks.reduce((sum, task) => sum + (task.points ?? 0), 0);
    const completedPoints = sprint.tasks.filter((task) => task.status === 'DONE')
      .reduce((sum, task) => sum + (task.points ?? 0), 0);
    return {
      id: sprint.id, name: sprint.name, startDate: sprint.startDate, endDate: sprint.endDate,
      taskCount: sprint.tasks.length, committedPoints, completedPoints,
      completionPercent: committedPoints === 0 ? 0 : Math.round(completedPoints / committedPoints * 100),
    };
  });
  const averageCompletedPoints = history.length
    ? Math.round(history.reduce((sum, sprint) => sum + sprint.completedPoints, 0) / history.length * 10) / 10
    : 0;
  res.json({ sprints: history, summary: { completedSprints: history.length, averageCompletedPoints } });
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

sprintsRouter.get('/sprints/:id/scope-changes', requireAuth, asyncHandler(async (req, res) => {
  const sprint = await prisma.sprint.findUnique({ where: { id: req.params.id }, select: { id: true, projectId: true, name: true } });
  if (!sprint) throw new HttpError(404, 'Sprint not found');
  await assertProjectRole(sprint.projectId, req.user!.id);
  const limitValue = Number.parseInt(String(req.query.limit ?? '50'), 10);
  const limit = Number.isFinite(limitValue) ? Math.min(100, Math.max(1, limitValue)) : 50;
  const changes = await prisma.sprintScopeChange.findMany({
    where: { sprintId: sprint.id },
    include: { actor: { select: { id: true, name: true } } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit,
  });
  const [added, removed] = await Promise.all([
    prisma.sprintScopeChange.count({ where: { sprintId: sprint.id, changeType: 'ADDED' } }),
    prisma.sprintScopeChange.count({ where: { sprintId: sprint.id, changeType: 'REMOVED' } }),
  ]);
  res.json({ sprint, summary: { added, removed, netChange: added - removed }, changes });
}));

sprintsRouter.get('/sprints/:id/burndown', requireAuth, asyncHandler(async (req, res) => {
  const sprint = await prisma.sprint.findUnique({ where: { id: req.params.id } });
  if (!sprint) throw new HttpError(404, 'Sprint not found');
  await assertProjectRole(sprint.projectId, req.user!.id);
  const tasks = await prisma.task.findMany({
    where: { sprintId: sprint.id },
    select: { id: true, points: true, createdAt: true, status: true, statusHistory: { orderBy: { changedAt: 'asc' }, select: { status: true, changedAt: true } } },
  });
  const totalScope = tasks.reduce((sum, task) => sum + (task.points ?? 0), 0);
  const days: { date: string; remainingPoints: number; completedPoints: number }[] = [];
  const start = new Date(sprint.startDate); start.setUTCHours(0, 0, 0, 0);
  const end = new Date(sprint.endDate); end.setUTCHours(0, 0, 0, 0);
  const today = new Date(); today.setUTCHours(0, 0, 0, 0);
  const last = end < today ? end : today;
  for (const day = new Date(start); day <= last; day.setUTCDate(day.getUTCDate() + 1)) {
    const completed = tasks.reduce((sum, task) => {
      const history = task.statusHistory.filter((entry) => entry.changedAt <= day);
      const statusAtDay = history.length ? history[history.length - 1].status : (task.createdAt <= day ? 'TODO' : null);
      return sum + (statusAtDay === 'DONE' ? (task.points ?? 0) : 0);
    }, 0);
    days.push({ date: day.toISOString().slice(0, 10), completedPoints: completed, remainingPoints: Math.max(0, totalScope - completed) });
  }
  res.json({ sprint: { id: sprint.id, name: sprint.name, startDate: sprint.startDate, endDate: sprint.endDate }, totalScope, days });
}));

/** Compare committed sprint scope with completed work and expose estimation gaps. */
sprintsRouter.get('/sprints/:id/commitment', requireAuth, asyncHandler(async (req, res) => {
  const sprint = await prisma.sprint.findUnique({ where: { id: req.params.id } });
  if (!sprint) throw new HttpError(404, 'Sprint not found');
  await assertProjectRole(sprint.projectId, req.user!.id);
  const tasks = await prisma.task.findMany({
    where: { sprintId: sprint.id },
    select: { id: true, number: true, title: true, status: true, points: true, assigneeId: true },
    orderBy: { number: 'asc' },
  });
  const committedPoints = tasks.reduce((sum, task) => sum + (task.points ?? 0), 0);
  const completedTasks = tasks.filter((task) => task.status === 'DONE');
  const completedPoints = completedTasks.reduce((sum, task) => sum + (task.points ?? 0), 0);
  const unestimated = tasks.filter((task) => task.points === null);
  const unassigned = tasks.filter((task) => !task.assigneeId && task.status !== 'DONE');
  const activeTasks = tasks.filter((task) => task.status !== 'DONE');
  const capacity = sprint.capacityPoints;
  res.json({
    sprint: { id: sprint.id, name: sprint.name, status: sprint.status, startDate: sprint.startDate, endDate: sprint.endDate },
    scope: {
      totalTasks: tasks.length,
      completedTasks: completedTasks.length,
      activeTasks: activeTasks.length,
      committedPoints,
      completedPoints,
      remainingPoints: Math.max(0, committedPoints - completedPoints),
      completionPercent: committedPoints ? Math.round(completedPoints / committedPoints * 100) : null,
      unestimatedCount: unestimated.length,
      unassignedCount: unassigned.length,
    },
    capacity: {
      points: capacity,
      usedPercent: capacity ? Math.round(committedPoints / capacity * 100) : null,
      remainingPoints: capacity === null ? null : capacity - committedPoints,
      overCapacity: capacity !== null && committedPoints > capacity,
    },
    unestimatedTasks: unestimated.map(({ id, number, title }) => ({ id, number, title })),
    unassignedTasks: unassigned.map(({ id, number, title }) => ({ id, number, title })),
  });
}));

/** Detect overlapping planned and active sprint windows before teams commit to a schedule. */
sprintsRouter.get('/projects/:projectId/sprints/schedule-audit', requireAuth, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const sprints = await prisma.sprint.findMany({
    where: { projectId, status: { in: ['PLANNED', 'ACTIVE'] } },
    select: { id: true, name: true, status: true, startDate: true, endDate: true },
    orderBy: [{ startDate: 'asc' }, { endDate: 'asc' }],
  });
  const conflicts: Array<{ first: typeof sprints[number]; second: typeof sprints[number]; overlapStart: Date; overlapEnd: Date; overlapDays: number }> = [];
  for (let i = 0; i < sprints.length; i += 1) {
    for (let j = i + 1; j < sprints.length; j += 1) {
      const first = sprints[i], second = sprints[j];
      const overlapStart = first.startDate > second.startDate ? first.startDate : second.startDate;
      const overlapEnd = first.endDate < second.endDate ? first.endDate : second.endDate;
      if (overlapStart <= overlapEnd) {
        conflicts.push({ first, second, overlapStart, overlapEnd,
          overlapDays: Math.floor((overlapEnd.getTime() - overlapStart.getTime()) / 864e5) + 1 });
      }
    }
  }
  res.json({ checked: sprints.length, conflictCount: conflicts.length, conflicts });
}));
