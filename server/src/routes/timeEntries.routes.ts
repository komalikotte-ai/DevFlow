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

const reportQuery = z.object({
  from: z.coerce.date(),
  to: z.coerce.date(),
}).refine((value) => value.to >= value.from, { message: 'to must be on or after from' });

/** Project-level time report grouped by contributor and task for a bounded date range. */
timeEntriesRouter.get('/projects/:projectId/time-report', requireAuth, validate(reportQuery, 'query'), asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const { from, to } = reportQuery.parse(req.query);
  const entries = await prisma.timeEntry.findMany({
    where: { task: { projectId }, startedAt: { gte: from, lte: to } },
    select: {
      id: true, durationMinutes: true, startedAt: true, description: true,
      user: { select: { id: true, name: true } },
      task: { select: { id: true, number: true, title: true } },
    },
    orderBy: { startedAt: 'desc' },
  });
  const byContributor = new Map<string, { user: { id: string; name: string }; minutes: number; entries: number }>();
  const byTask = new Map<string, { task: { id: string; number: number; title: string }; minutes: number; entries: number }>();
  for (const entry of entries) {
    const contributor = byContributor.get(entry.user.id) ?? { user: entry.user, minutes: 0, entries: 0 };
    contributor.minutes += entry.durationMinutes; contributor.entries += 1;
    byContributor.set(entry.user.id, contributor);
    const task = byTask.get(entry.task.id) ?? { task: entry.task, minutes: 0, entries: 0 };
    task.minutes += entry.durationMinutes; task.entries += 1;
    byTask.set(entry.task.id, task);
  }
  const totalMinutes = entries.reduce((sum, entry) => sum + entry.durationMinutes, 0);
  res.json({
    range: { from, to },
    totals: { minutes: totalMinutes, hours: Math.round(totalMinutes / 60 * 100) / 100, entries: entries.length },
    contributors: [...byContributor.values()].sort((a, b) => b.minutes - a.minutes),
    tasks: [...byTask.values()].sort((a, b) => b.minutes - a.minutes),
    entries,
  });
}));

const trendQuery = z.object({ from: z.coerce.date(), to: z.coerce.date() })
  .refine((value) => value.to >= value.from, { message: 'to must be on or after from' });
/** Group project time logs by UTC day and contributor for trend charts. */
timeEntriesRouter.get('/projects/:projectId/time-report/daily', requireAuth, validate(trendQuery, 'query'), asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const { from, to } = trendQuery.parse(req.query);
  const entries = await prisma.timeEntry.findMany({
    where: { task: { projectId }, startedAt: { gte: from, lte: to } },
    select: { durationMinutes: true, startedAt: true, user: { select: { id: true, name: true } } },
    orderBy: { startedAt: 'asc' },
  });
  const days = new Map<string, { date: string; minutes: number; entries: number; contributors: Map<string, { user: { id: string; name: string }; minutes: number }> }>();
  for (const entry of entries) {
    const date = entry.startedAt.toISOString().slice(0, 10);
    const day = days.get(date) ?? { date, minutes: 0, entries: 0, contributors: new Map() };
    day.minutes += entry.durationMinutes; day.entries += 1;
    const contributor = day.contributors.get(entry.user.id) ?? { user: entry.user, minutes: 0 };
    contributor.minutes += entry.durationMinutes; day.contributors.set(entry.user.id, contributor);
    days.set(date, day);
  }
  const series = [...days.values()].map((day) => ({ date: day.date, minutes: day.minutes, hours: Math.round(day.minutes / 60 * 100) / 100,
    entries: day.entries, contributors: [...day.contributors.values()].sort((a, b) => b.minutes - a.minutes) }));
  const totalMinutes = series.reduce((sum, day) => sum + day.minutes, 0);
  res.json({ range: { from, to }, summary: { days: series.length, entries: entries.length, totalMinutes,
    averageMinutesPerActiveDay: series.length ? Math.round(totalMinutes / series.length) : 0 }, series });
}));
