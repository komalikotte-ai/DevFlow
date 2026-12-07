import { Router } from 'express';
import { prisma } from '../lib/prisma';
import { asyncHandler } from '../utils/asyncHandler';
import { requireAuth } from '../middleware/auth';
import { cacheGet, cacheSet } from '../lib/redis';

export const dashboardRouter = Router();
dashboardRouter.use(requireAuth);

dashboardRouter.get('/', asyncHandler(async (req, res) => {
  const userId = req.user!.id;
  const cacheKey = `dashboard:${userId}`;
  const cached = await cacheGet(cacheKey);
  if (cached) return res.json(cached);

  const memberships = await prisma.projectMember.findMany({ where: { userId }, select: { projectId: true } });
  const projectIds = memberships.map((m) => m.projectId);
  const since7 = new Date(Date.now() - 7 * 864e5);
  const since30 = new Date(Date.now() - 30 * 864e5);

  const [statusGroups, myTasks, overdue, completedRecent, contributors, commits, openPulls, activeSprints] = await Promise.all([
    prisma.task.groupBy({ by: ['status'], where: { projectId: { in: projectIds } }, _count: true }),
    prisma.task.findMany({
      where: { assigneeId: userId, status: { not: 'DONE' }, projectId: { in: projectIds } },
      include: { project: { select: { id: true, key: true, name: true } } },
      orderBy: [{ priority: 'desc' }, { dueDate: 'asc' }],
      take: 8,
    }),
    prisma.task.count({ where: { projectId: { in: projectIds }, status: { not: 'DONE' }, dueDate: { lt: new Date() } } }),
    prisma.task.findMany({ where: { projectId: { in: projectIds }, completedAt: { gte: since7 } }, select: { completedAt: true } }),
    prisma.task.groupBy({ by: ['assigneeId'], where: { projectId: { in: projectIds }, completedAt: { gte: since30 }, assigneeId: { not: null } }, _count: true, orderBy: { _count: { assigneeId: 'desc' } }, take: 5 }),
    prisma.gitCommit.findMany({ where: { projectId: { in: projectIds } }, orderBy: { committedAt: 'desc' }, take: 8, include: { project: { select: { key: true } } } }),
    prisma.pullRequest.count({ where: { projectId: { in: projectIds }, state: 'open' } }),
    prisma.sprint.findMany({ where: { projectId: { in: projectIds }, status: 'ACTIVE' }, include: { project: { select: { key: true } }, tasks: { select: { status: true } } } }),
  ]);

  const users = await prisma.user.findMany({ where: { id: { in: contributors.map((c) => c.assigneeId!) } }, select: { id: true, name: true } });
  const velocity = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(Date.now() - (6 - i) * 864e5);
    const key = day.toISOString().slice(0, 10);
    return { date: key, completed: completedRecent.filter((t) => t.completedAt!.toISOString().slice(0, 10) === key).length };
  });
  const byStatus = { TODO: 0, IN_PROGRESS: 0, IN_REVIEW: 0, DONE: 0 } as Record<string, number>;
  statusGroups.forEach((g) => { byStatus[g.status] = g._count; });

  const payload = {
    stats: { projects: projectIds.length, openPulls, overdue, totalTasks: Object.values(byStatus).reduce((a, b) => a + b, 0) },
    byStatus,
    velocity,
    myTasks,
    recentCommits: commits,
    topContributors: contributors.map((c) => ({ name: users.find((u) => u.id === c.assigneeId)?.name ?? 'Unknown', completed: c._count })),
    activeSprints: activeSprints.map((s) => ({ id: s.id, name: s.name, projectKey: s.project.key, projectId: s.projectId, endDate: s.endDate, total: s.tasks.length, done: s.tasks.filter((t) => t.status === 'DONE').length })),
  };
  await cacheSet(cacheKey, payload, 30);
  res.json(payload);
}));
