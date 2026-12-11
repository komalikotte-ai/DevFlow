import { Router } from 'express';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { asyncHandler } from '../utils/asyncHandler';
import { HttpError } from '../utils/httpError';
import { assertProjectRole } from '../services/access';

export const taskWatchersRouter = Router();

async function loadTaskForMember(taskId: string, userId: string) {
  const task = await prisma.task.findUnique({ where: { id: taskId }, select: { id: true, projectId: true } });
  if (!task) throw new HttpError(404, 'Task not found');
  await assertProjectRole(task.projectId, userId, 'VIEWER');
  return task;
}

// A watcher follows task activity without needing to be assigned to the task.
taskWatchersRouter.get('/tasks/:id/watchers', requireAuth, asyncHandler(async (req, res) => {
  const task = await loadTaskForMember(req.params.id, req.user!.id);
  const [watchers, total] = await Promise.all([
    prisma.taskWatcher.findMany({
      where: { taskId: task.id },
      include: { user: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.taskWatcher.count({ where: { taskId: task.id } }),
  ]);
  res.json({
    watchers: watchers.map(({ user, createdAt }) => ({ user, createdAt })),
    total,
    isWatching: watchers.some((watcher) => watcher.user.id === req.user!.id),
  });
}));

taskWatchersRouter.post('/tasks/:id/watchers/me', requireAuth, asyncHandler(async (req, res) => {
  const task = await loadTaskForMember(req.params.id, req.user!.id);
  const watcher = await prisma.taskWatcher.upsert({
    where: { taskId_userId: { taskId: task.id, userId: req.user!.id } },
    create: { taskId: task.id, userId: req.user!.id },
    update: {},
    include: { user: { select: { id: true, name: true } } },
  });
  res.status(200).json({ watching: true, watcher: { user: watcher.user, createdAt: watcher.createdAt } });
}));

taskWatchersRouter.delete('/tasks/:id/watchers/me', requireAuth, asyncHandler(async (req, res) => {
  const task = await loadTaskForMember(req.params.id, req.user!.id);
  await prisma.taskWatcher.deleteMany({ where: { taskId: task.id, userId: req.user!.id } });
  res.status(204).end();
}));

/** Show which tasks attract the most watchers and how the team follows project work. */
taskWatchersRouter.get('/projects/:projectId/watchers/report', requireAuth, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const watchers = await prisma.taskWatcher.findMany({
    where: { task: { projectId } },
    include: { user: { select: { id: true, name: true } },
      task: { select: { id: true, number: true, title: true, status: true, priority: true } } },
    orderBy: { createdAt: 'desc' },
  });
  const taskMap = new Map<string, { task: typeof watchers[number]['task']; watchers: Map<string, { id: string; name: string }> }>();
  const userCounts = new Map<string, { user: { id: string; name: string }; watchedTasks: number }>();
  for (const item of watchers) {
    const task = taskMap.get(item.taskId) ?? { task: item.task, watchers: new Map() };
    task.watchers.set(item.user.id, item.user); taskMap.set(item.taskId, task);
    const user = userCounts.get(item.user.id) ?? { user: item.user, watchedTasks: 0 };
    user.watchedTasks += 1; userCounts.set(item.user.id, user);
  }
  const popularTasks = [...taskMap.values()].map((item) => ({ ...item.task,
    watcherCount: item.watchers.size, watchers: [...item.watchers.values()] }))
    .sort((a, b) => b.watcherCount - a.watcherCount);
  res.json({ summary: { watcherSubscriptions: watchers.length, participatingUsers: userCounts.size,
    watchedTasks: popularTasks.length },
    popularTasks, mostActiveWatchers: [...userCounts.values()].sort((a, b) => b.watchedTasks - a.watchedTasks) });
}));
