import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { assertProjectRole } from '../services/access';

const querySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(25),
  entityType: z.enum(['TASK', 'SPRINT', 'PROJECT', 'GITHUB']).optional(),
});

export const activityRouter = Router();

activityRouter.get('/projects/:projectId/activity', requireAuth, validate(querySchema, 'query'), asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const q = querySchema.parse(req.query);
  const rows = await prisma.activityEvent.findMany({
    where: { projectId, entityType: q.entityType },
    include: { actor: { select: { id: true, name: true } } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: q.limit + 1,
    ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
  });
  const hasMore = rows.length > q.limit;
  const events = hasMore ? rows.slice(0, q.limit) : rows;
  res.json({ events, nextCursor: hasMore ? events[events.length - 1]?.id ?? null : null });
}));

activityRouter.get('/projects/:projectId/activity/summary', requireAuth, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const since = new Date(Date.now() - 30 * 864e5);
  const [byEntity, byAction, recentCount, totalCount] = await Promise.all([
    prisma.activityEvent.groupBy({ by: ['entityType'], where: { projectId, createdAt: { gte: since } }, _count: { _all: true } }),
    prisma.activityEvent.groupBy({ by: ['action'], where: { projectId, createdAt: { gte: since } }, _count: { _all: true }, orderBy: { _count: { action: 'desc' } }, take: 8 }),
    prisma.activityEvent.count({ where: { projectId, createdAt: { gte: since } } }),
    prisma.activityEvent.count({ where: { projectId } }),
  ]);
  res.json({
    windowDays: 30,
    totalCount,
    recentCount,
    byEntity: byEntity.map((item) => ({ entityType: item.entityType, count: item._count._all })),
    topActions: byAction.map((item) => ({ action: item.action, count: item._count._all })),
  });
}));

const contributorQuery = z.object({
  days: z.coerce.number().int().min(7).max(90).default(30),
  limit: z.coerce.number().int().min(1).max(20).default(10),
});

/** Summarize meaningful project participation without exposing other projects. */
activityRouter.get('/projects/:projectId/activity/contributors', requireAuth, validate(contributorQuery, 'query'), asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const query = contributorQuery.parse(req.query);
  const since = new Date(Date.now() - query.days * 864e5);
  const [groups, eventCount, actionGroups] = await Promise.all([
    prisma.activityEvent.groupBy({
      by: ['actorId'],
      where: { projectId, createdAt: { gte: since }, actorId: { not: null } },
      _count: { _all: true },
      orderBy: { _count: { actorId: 'desc' } },
      take: query.limit,
    }),
    prisma.activityEvent.count({ where: { projectId, createdAt: { gte: since } } }),
    prisma.activityEvent.groupBy({
      by: ['action'],
      where: { projectId, createdAt: { gte: since } },
      _count: { _all: true },
      orderBy: { _count: { action: 'desc' } },
      take: 5,
    }),
  ]);
  const users = await prisma.user.findMany({
    where: { id: { in: groups.map((group) => group.actorId!).filter(Boolean) } },
    select: { id: true, name: true },
  });
  const contributors = groups.map((group) => ({
    userId: group.actorId,
    name: users.find((user) => user.id === group.actorId)?.name ?? 'Former member',
    events: group._count._all,
  }));
  res.json({
    windowDays: query.days,
    totalEvents: eventCount,
    contributors,
    topActions: actionGroups.map((group) => ({ action: group.action, events: group._count._all })),
  });
}));

const dailyActivityQuery = z.object({ days: z.coerce.number().int().min(7).max(90).default(30) });
/** Return a daily collaboration trend for a project. */
activityRouter.get('/projects/:projectId/activity/daily', requireAuth, validate(dailyActivityQuery, 'query'), asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const { days } = dailyActivityQuery.parse(req.query);
  const since = new Date(Date.now() - days * 864e5);
  const events = await prisma.activityEvent.findMany({
    where: { projectId, createdAt: { gte: since } },
    select: { actorId: true, createdAt: true },
  });
  const byDay = new Map<string, { date: string; events: number; actors: Set<string> }>();
  for (const event of events) {
    const date = event.createdAt.toISOString().slice(0, 10);
    const value = byDay.get(date) ?? { date, events: 0, actors: new Set<string>() };
    value.events += 1; if (event.actorId) value.actors.add(event.actorId); byDay.set(date, value);
  }
  const series = [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date))
    .map((item) => ({ date: item.date, events: item.events, contributors: item.actors.size }));
  res.json({ windowDays: days, totalEvents: events.length, activeDays: series.length, series });
}));

const advancedActivityQuery = z.object({
  actorId: z.string().min(1).max(64).optional(),
  action: z.string().trim().min(1).max(80).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
}).refine((value) => !value.from || !value.to || value.from <= value.to, { message: 'from must be before to' });
/** Filter the activity stream without downloading unrelated project events. */
activityRouter.get('/projects/:projectId/activity/filter', requireAuth, validate(advancedActivityQuery, 'query'), asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const query = advancedActivityQuery.parse(req.query);
  const rows = await prisma.activityEvent.findMany({
    where: { projectId, actorId: query.actorId, action: query.action,
      createdAt: query.from || query.to ? { gte: query.from, lte: query.to } : undefined },
    include: { actor: { select: { id: true, name: true } } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: query.limit + 1,
    ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
  });
  const hasMore = rows.length > query.limit;
  const events = hasMore ? rows.slice(0, query.limit) : rows;
  res.json({ events, nextCursor: hasMore ? events[events.length - 1]?.id ?? null : null,
    filters: { actorId: query.actorId ?? null, action: query.action ?? null, from: query.from ?? null, to: query.to ?? null } });
}));
