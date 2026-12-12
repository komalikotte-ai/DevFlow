import { Router } from 'express';
import { prisma } from '../lib/prisma';
import { asyncHandler } from '../utils/asyncHandler';
import { requireAuth } from '../middleware/auth';
import { cacheGet, cacheSet } from '../lib/redis';
import { assertProjectRole } from '../services/access';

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

/**
 * Project health combines delivery signals with operational risk. The score is
 * intentionally transparent: every penalty is returned so teams can act on it.
 */
dashboardRouter.get('/projects/:projectId/health', asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const now = new Date();
  const [statuses, overdueTasks, criticalRisks, openRisks, overdueMilestones, pendingApprovals] = await Promise.all([
    prisma.task.groupBy({ by: ['status'], where: { projectId }, _count: { _all: true } }),
    prisma.task.count({ where: { projectId, status: { not: 'DONE' }, dueDate: { lt: now } } }),
    prisma.projectRisk.count({ where: { projectId, status: { in: ['OPEN', 'MITIGATING'] }, OR: [{ likelihood: 'CRITICAL' }, { impact: 'CRITICAL' }] } }),
    prisma.projectRisk.count({ where: { projectId, status: { in: ['OPEN', 'MITIGATING'] } } }),
    prisma.projectMilestone.count({ where: { projectId, status: { not: 'COMPLETED' }, targetDate: { lt: now } } }),
    prisma.taskApproval.count({ where: { task: { projectId }, status: 'PENDING' } }),
  ]);
  const byStatus = { TODO: 0, IN_PROGRESS: 0, IN_REVIEW: 0, DONE: 0 };
  for (const item of statuses) byStatus[item.status] = item._count._all;
  const totalTasks = Object.values(byStatus).reduce((sum, value) => sum + value, 0);
  const completionRate = totalTasks ? Math.round(byStatus.DONE / totalTasks * 100) : 0;
  const penalties = [
    { signal: 'overdueTasks', count: overdueTasks, points: Math.min(30, overdueTasks * 3) },
    { signal: 'criticalRisks', count: criticalRisks, points: Math.min(25, criticalRisks * 8) },
    { signal: 'openRisks', count: openRisks, points: Math.min(15, Math.max(0, openRisks - criticalRisks) * 2) },
    { signal: 'overdueMilestones', count: overdueMilestones, points: Math.min(20, overdueMilestones * 5) },
    { signal: 'pendingApprovals', count: pendingApprovals, points: Math.min(10, pendingApprovals * 2) },
  ];
  const score = Math.max(0, 100 - penalties.reduce((sum, item) => sum + item.points, 0));
  res.json({
    score,
    status: score >= 80 ? 'HEALTHY' : score >= 55 ? 'AT_RISK' : 'CRITICAL',
    completionRate,
    totalTasks,
    byStatus,
    penalties,
    generatedAt: now.toISOString(),
  });
}));

/** Aggregate the signed-in user's visible projects into a lightweight portfolio view. */
dashboardRouter.get('/portfolio', asyncHandler(async (req, res) => {
  const userId = req.user!.id;
  const memberships = await prisma.projectMember.findMany({
    where: { userId }, include: { project: { select: { id: true, key: true, name: true, updatedAt: true } } },
  });
  const projects = await Promise.all(memberships.map(async ({ project }) => {
    const [statuses, overdueTasks, openRisks, activeSprint] = await Promise.all([
      prisma.task.groupBy({ by: ['status'], where: { projectId: project.id }, _count: { _all: true } }),
      prisma.task.count({ where: { projectId: project.id, status: { not: 'DONE' }, dueDate: { lt: new Date() } } }),
      prisma.projectRisk.count({ where: { projectId: project.id, status: { in: ['OPEN', 'MITIGATING'] } } }),
      prisma.sprint.findFirst({ where: { projectId: project.id, status: 'ACTIVE' }, select: { id: true, name: true, endDate: true } }),
    ]);
    const counts = { TODO: 0, IN_PROGRESS: 0, IN_REVIEW: 0, DONE: 0 };
    for (const item of statuses) counts[item.status] = item._count._all;
    const totalTasks = Object.values(counts).reduce((sum, value) => sum + value, 0);
    return { ...project, tasks: { ...counts, total: totalTasks,
      completionPercent: totalTasks ? Math.round(counts.DONE / totalTasks * 100) : 0 },
      overdueTasks, openRisks, activeSprint };
  }));
  res.json({ totalProjects: projects.length,
    summary: { overdueTasks: projects.reduce((sum, p) => sum + p.overdueTasks, 0),
      openRisks: projects.reduce((sum, p) => sum + p.openRisks, 0),
      activeSprints: projects.filter((p) => p.activeSprint !== null).length },
    projects });
}));
