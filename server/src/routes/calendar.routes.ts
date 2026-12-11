import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { assertProjectRole } from '../services/access';

const querySchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  types: z.string().optional(),
});

export const calendarRouter = Router();
calendarRouter.get('/projects/:projectId/calendar', requireAuth, validate(querySchema, 'query'), asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const query = querySchema.parse(req.query);
  if (query.from && query.to && query.to < query.from) {
    return res.status(400).json({ error: 'Calendar end date must be on or after start date' });
  }
  const types = new Set((query.types ?? 'tasks,milestones,sprints').split(','));
  const range = { gte: query.from, lte: query.to };
  const [tasks, milestones, sprints, releases] = await Promise.all([
    types.has('tasks') ? prisma.task.findMany({
      where: { projectId, dueDate: { not: null, ...range } },
      select: { id: true, number: true, title: true, status: true, priority: true, dueDate: true, assignee: { select: { id: true, name: true } } },
      orderBy: { dueDate: 'asc' },
    }) : [],
    types.has('milestones') ? prisma.projectMilestone.findMany({
      where: { projectId, targetDate: { not: null, ...range } },
      select: { id: true, name: true, status: true, targetDate: true },
      orderBy: { targetDate: 'asc' },
    }) : [],
    types.has('sprints') ? prisma.sprint.findMany({
      where: { projectId, OR: [{ startDate: range }, { endDate: range }] },
      select: { id: true, name: true, status: true, startDate: true, endDate: true },
      orderBy: { startDate: 'asc' },
    }) : [],
    types.has('releases') ? prisma.projectRelease.findMany({ where: { projectId, OR: [{ targetDate: range }, { releasedAt: range }] }, select: { id: true, name: true, version: true, status: true, targetDate: true, releasedAt: true }, orderBy: { targetDate: 'asc' } }) : [],
  ]);
  const events = [
    ...tasks.map((item) => ({ id: item.id, type: 'TASK_DUE', title: item.title, date: item.dueDate, status: item.status, priority: item.priority, taskNumber: item.number, assignee: item.assignee })),
    ...milestones.map((item) => ({ id: item.id, type: 'MILESTONE', title: item.name, date: item.targetDate, status: item.status })),
    ...releases.flatMap((item) => [
      ...(item.targetDate ? [{ id: item.id, type: 'RELEASE_TARGET', title: `${item.name} (${item.version})`, date: item.targetDate, status: item.status }] : []),
      ...(item.releasedAt ? [{ id: item.id, type: 'RELEASED', title: `${item.name} (${item.version})`, date: item.releasedAt, status: item.status }] : []),
    ]),
    ...sprints.flatMap((item) => [
      { id: item.id, type: 'SPRINT_START', title: item.name, date: item.startDate, status: item.status },
      { id: item.id, type: 'SPRINT_END', title: item.name, date: item.endDate, status: item.status },
    ]),
  ].sort((a, b) => new Date(a.date!).getTime() - new Date(b.date!).getTime());
  res.json({ events, total: events.length });
}));

const scheduleSummaryQuery = z.object({ from: z.coerce.date(), days: z.coerce.number().int().min(1).max(90).default(30) });
/** Count calendar events per day so teams can spot schedule-heavy periods. */
calendarRouter.get('/projects/:projectId/calendar/summary', requireAuth, validate(scheduleSummaryQuery, 'query'), asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const { from, days } = scheduleSummaryQuery.parse(req.query);
  const start = new Date(from); start.setUTCHours(0, 0, 0, 0);
  const end = new Date(start); end.setUTCDate(end.getUTCDate() + days);
  const [tasks, milestones, sprints, releases] = await Promise.all([
    prisma.task.findMany({ where: { projectId, dueDate: { gte: start, lt: end } }, select: { dueDate: true, status: true } }),
    prisma.projectMilestone.findMany({ where: { projectId, targetDate: { gte: start, lt: end } }, select: { targetDate: true, status: true } }),
    prisma.sprint.findMany({ where: { projectId, OR: [{ startDate: { gte: start, lt: end } }, { endDate: { gte: start, lt: end } }] }, select: { startDate: true, endDate: true } }),
    prisma.projectRelease.findMany({ where: { projectId, OR: [{ targetDate: { gte: start, lt: end } }, { releasedAt: { gte: start, lt: end } }] }, select: { targetDate: true, releasedAt: true } }),
  ]);
  const counts = new Map<string, { date: string; tasks: number; milestones: number; sprintBoundaries: number; releases: number }>();
  const get = (date: Date) => {
    const key = date.toISOString().slice(0, 10);
    const value = counts.get(key) ?? { date: key, tasks: 0, milestones: 0, sprintBoundaries: 0, releases: 0 };
    counts.set(key, value); return value;
  };
  tasks.forEach((item) => { if (item.dueDate) get(item.dueDate).tasks += 1; });
  milestones.forEach((item) => { if (item.targetDate) get(item.targetDate).milestones += 1; });
  sprints.forEach((item) => { get(item.startDate).sprintBoundaries += 1; get(item.endDate).sprintBoundaries += 1; });
  releases.forEach((item) => { if (item.targetDate) get(item.targetDate).releases += 1; if (item.releasedAt) get(item.releasedAt).releases += 1; });
  const series = [...counts.values()].sort((a, b) => a.date.localeCompare(b.date));
  res.json({ range: { from: start, days }, eventCount: series.reduce((sum, day) => sum + day.tasks + day.milestones + day.sprintBoundaries + day.releases, 0), daysWithEvents: series.length, series });
}));
