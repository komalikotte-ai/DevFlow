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
