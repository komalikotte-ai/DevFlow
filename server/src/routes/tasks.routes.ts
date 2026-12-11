import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { asyncHandler } from '../utils/asyncHandler';
import { HttpError } from '../utils/httpError';
import { validate } from '../middleware/validate';
import { requireAuth } from '../middleware/auth';
import { assertProjectRole } from '../services/access';
import { notify, notifyTaskWatchers } from '../services/notifications';
import { emitToProject } from '../lib/socket';
import { cacheDel } from '../lib/redis';
import { wouldCreateDependencyCycle } from '../services/taskDependencies';
import { recordActivity } from '../services/activity';

const status = z.enum(['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE']);
const priority = z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);
export const taskLabelsSchema = z.array(z.string().trim().min(1).max(30)).max(10).default([])
  .transform((items) => [...new Set(items.map((item) => item.toLowerCase()))]);
const createSchema = z.object({
  title: z.string().trim().min(2).max(200),
  description: z.string().max(5000).default(''),
  status: status.default('TODO'),
  priority: priority.default('MEDIUM'),
  labels: taskLabelsSchema,
  points: z.number().int().min(0).max(100).nullable().optional(),
  dueDate: z.coerce.date().nullable().optional(),
  assigneeId: z.string().nullable().optional(),
  sprintId: z.string().nullable().optional(),
});
const updateSchema = createSchema.partial();
const commentSchema = z.object({ body: z.string().trim().min(1).max(2000) });
const dependencySchema = z.object({ dependsOnTaskId: z.string().min(1).max(64) });
const bulkUpdateSchema = z.object({
  taskIds: z.array(z.string().min(1).max(64)).min(1).max(50),
  status: status.optional(), priority: priority.optional(), assigneeId: z.string().nullable().optional(), sprintId: z.string().nullable().optional(),
}).refine((value) => ['status', 'priority', 'assigneeId', 'sprintId'].some((key) => key in value), 'At least one field to update is required');
export const taskListQuerySchema = z.object({
  status: status.optional(),
  sprintId: z.string().optional(),
  assigneeId: z.string().optional(),
  backlog: z.enum(['true', 'false']).optional(),
  label: z.string().trim().min(1).max(30).optional(),
  priority: priority.optional(),
  q: z.string().trim().min(1).max(100).optional(),
  dueBefore: z.coerce.date().optional(),
  dueAfter: z.coerce.date().optional(),
  sort: z.enum(['updatedAt', 'createdAt', 'dueDate', 'priority']).default('updatedAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
}).refine((value) => !value.dueBefore || !value.dueAfter || value.dueAfter <= value.dueBefore, { message: 'dueAfter must be on or before dueBefore' });

const taskInclude = {
  assignee: { select: { id: true, name: true } },
  reporter: { select: { id: true, name: true } },
} as const;

async function validateRefs(projectId: string, assigneeId?: string | null, sprintId?: string | null) {
  if (assigneeId) {
    const m = await prisma.projectMember.findUnique({ where: { projectId_userId: { projectId, userId: assigneeId } } });
    if (!m) throw new HttpError(400, 'Assignee must be a project member');
  }
  if (sprintId) {
    const s = await prisma.sprint.findFirst({ where: { id: sprintId, projectId } });
    if (!s) throw new HttpError(400, 'Sprint does not belong to this project');
  }
}

export const tasksRouter = Router();

tasksRouter.get('/projects/:projectId/tasks', requireAuth, validate(taskListQuerySchema, 'query'), asyncHandler(async (req, res) => {
  await assertProjectRole(req.params.projectId, req.user!.id);
  const q = taskListQuerySchema.parse(req.query);
  const tasks = await prisma.task.findMany({
    where: {
      projectId: req.params.projectId,
      status: q.status,
      assigneeId: q.assigneeId,
      sprintId: q.backlog === 'true' ? null : q.sprintId,
      labels: q.label ? { has: q.label.toLowerCase() } : undefined,
      priority: q.priority,
      OR: q.q ? [{ title: { contains: q.q, mode: 'insensitive' } }, { description: { contains: q.q, mode: 'insensitive' } }] : undefined,
      dueDate: q.dueBefore || q.dueAfter ? { lte: q.dueBefore, gte: q.dueAfter } : undefined,
    },
    include: taskInclude,
    orderBy: { [q.sort]: q.order },
  });
  res.json({ tasks });
}));

tasksRouter.post('/projects/:projectId/tasks', requireAuth, validate(createSchema), asyncHandler(async (req, res) => {
  const { projectId } = req.params;
  await assertProjectRole(projectId, req.user!.id, 'DEVELOPER');
  await validateRefs(projectId, req.body.assigneeId, req.body.sprintId);
  const task = await prisma.$transaction(async (tx) => {
    const p = await tx.project.update({ where: { id: projectId }, data: { taskCounter: { increment: 1 } } });
    return tx.task.create({
      data: {
        ...req.body,
        number: p.taskCounter,
        projectId,
        reporterId: req.user!.id,
        completedAt: req.body.status === 'DONE' ? new Date() : null,
      },
      include: taskInclude,
    });
  });
  if (task.sprintId) await prisma.sprintScopeChange.create({ data: { sprintId: task.sprintId, actorId: req.user!.id, taskNumber: task.number, taskTitle: task.title, changeType: 'ADDED' } });
  if (task.assigneeId && task.assigneeId !== req.user!.id) {
    await notify(task.assigneeId, 'TASK_ASSIGNED', `You were assigned "${task.title}"`, `/projects/${projectId}?task=${task.id}`);
  }
  await recordActivity({ projectId, actorId: req.user!.id, entityType: 'TASK', entityId: task.id, action: 'created', summary: `created task ${task.title}`, metadata: { taskNumber: task.number } });
  await prisma.taskStatusChange.create({ data: { taskId: task.id, status: task.status } });
  emitToProject(projectId, 'task:changed', { taskId: task.id, action: 'created' });
  res.status(201).json({ task });
}));

async function loadTask(id: string, userId: string, min: 'VIEWER' | 'DEVELOPER' | 'MAINTAINER' = 'VIEWER') {
  const task = await prisma.task.findUnique({ where: { id } });
  if (!task) throw new HttpError(404, 'Task not found');
  await assertProjectRole(task.projectId, userId, min);
  return task;
}

tasksRouter.get('/tasks/:id', requireAuth, asyncHandler(async (req, res) => {
  const base = await loadTask(req.params.id, req.user!.id);
  const task = await prisma.task.findUniqueOrThrow({
    where: { id: base.id },
    include: { ...taskInclude, project: { select: { key: true, name: true } }, comments: { include: { author: { select: { id: true, name: true } } }, orderBy: { createdAt: 'asc' } } },
  });
  res.json({ task });
}));

tasksRouter.get('/tasks/:id/status-history', requireAuth, asyncHandler(async (req, res) => {
  const task = await loadTask(req.params.id, req.user!.id);
  const history = await prisma.taskStatusChange.findMany({
    where: { taskId: task.id },
    orderBy: [{ changedAt: 'desc' }, { id: 'desc' }],
    select: { id: true, status: true, changedAt: true },
  });
  res.json({ history });
}));

tasksRouter.get('/tasks/:id/dependencies', requireAuth, asyncHandler(async (req, res) => {
  const task = await loadTask(req.params.id, req.user!.id);
  const [dependencies, dependents] = await Promise.all([
    prisma.taskDependency.findMany({
      where: { taskId: task.id },
      include: { dependsOn: { select: { id: true, number: true, title: true, status: true } } },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.taskDependency.findMany({
      where: { dependsOnTaskId: task.id },
      include: { task: { select: { id: true, number: true, title: true, status: true } } },
      orderBy: { createdAt: 'asc' },
    }),
  ]);
  res.json({
    dependencies: dependencies.map((item) => ({ id: item.id, task: item.dependsOn, createdAt: item.createdAt })),
    dependents: dependents.map((item) => ({ id: item.id, task: item.task, createdAt: item.createdAt })),
  });
}));

tasksRouter.post('/tasks/:id/dependencies', requireAuth, validate(dependencySchema), asyncHandler(async (req, res) => {
  const task = await loadTask(req.params.id, req.user!.id, 'DEVELOPER');
  const blockedTask = await prisma.task.findUnique({ where: { id: req.body.dependsOnTaskId } });
  if (!blockedTask) throw new HttpError(404, 'Blocking task not found');
  if (blockedTask.projectId !== task.projectId) throw new HttpError(400, 'Dependencies must belong to the same project');
  if (blockedTask.id === task.id) throw new HttpError(400, 'A task cannot depend on itself');

  const dependency = await prisma.$transaction(async (tx) => {
    const edges = await tx.taskDependency.findMany({
      where: { task: { projectId: task.projectId } },
      select: { taskId: true, dependsOnTaskId: true },
    });
    if (wouldCreateDependencyCycle(task.id, blockedTask.id, edges)) {
      throw new HttpError(409, 'This dependency would create a cycle');
    }
    return tx.taskDependency.create({
      data: { taskId: task.id, dependsOnTaskId: blockedTask.id, createdById: req.user!.id },
      include: { dependsOn: { select: { id: true, number: true, title: true, status: true } } },
    });
  }, { isolationLevel: 'Serializable' });

  emitToProject(task.projectId, 'task:changed', { taskId: task.id, action: 'dependency-added' });
  res.status(201).json({ dependency: { id: dependency.id, task: dependency.dependsOn, createdAt: dependency.createdAt } });
}));

tasksRouter.delete('/tasks/:id/dependencies/:dependencyId', requireAuth, asyncHandler(async (req, res) => {
  const task = await loadTask(req.params.id, req.user!.id, 'DEVELOPER');
  const dependency = await prisma.taskDependency.findFirst({
    where: { id: req.params.dependencyId, taskId: task.id },
  });
  if (!dependency) throw new HttpError(404, 'Dependency not found');
  await prisma.taskDependency.delete({ where: { id: dependency.id } });
  emitToProject(task.projectId, 'task:changed', { taskId: task.id, action: 'dependency-removed' });
  res.status(204).end();
}));


tasksRouter.patch('/projects/:projectId/tasks/bulk', requireAuth, validate(bulkUpdateSchema), asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id, 'DEVELOPER');
  const { taskIds, ...changes } = req.body as z.infer<typeof bulkUpdateSchema>;
  const uniqueIds = [...new Set(taskIds)];
  if (uniqueIds.length !== taskIds.length) throw new HttpError(400, 'Duplicate task IDs are not allowed');
  await validateRefs(projectId, changes.assigneeId, changes.sprintId);
  const existing = await prisma.task.findMany({ where: { id: { in: uniqueIds }, projectId } });
  if (existing.length !== uniqueIds.length) throw new HttpError(404, 'One or more tasks were not found in this project');
  const updated = await prisma.$transaction(async (tx) => {
    const results = [];
    for (const task of existing) {
      const data: any = { ...changes };
      if (changes.status && changes.status !== task.status) data.completedAt = changes.status === 'DONE' ? new Date() : null;
      const next = await tx.task.update({ where: { id: task.id }, data, include: taskInclude });
      if (changes.status && changes.status !== task.status) {
        await tx.taskStatusChange.create({ data: { taskId: task.id, status: changes.status } });
      }
      results.push(next);
    }
    return results;
  });
  emitToProject(projectId, 'task:changed', { action: 'bulk-updated', taskIds: uniqueIds });
  res.json({ updated: updated.length, tasks: updated });
}));

tasksRouter.patch('/tasks/:id', requireAuth, validate(updateSchema), asyncHandler(async (req, res) => {
  const existing = await loadTask(req.params.id, req.user!.id, 'DEVELOPER');
  await validateRefs(existing.projectId, req.body.assigneeId, req.body.sprintId);
  const data: any = { ...req.body };
  if (req.body.status && req.body.status !== existing.status) {
    data.completedAt = req.body.status === 'DONE' ? new Date() : null;
  }
  const task = await prisma.task.update({ where: { id: existing.id }, data, include: taskInclude });
  if (req.body.sprintId !== undefined && req.body.sprintId !== existing.sprintId) {
    const scopeChanges: Promise<unknown>[] = [];
    if (existing.sprintId) scopeChanges.push(prisma.sprintScopeChange.create({ data: { sprintId: existing.sprintId, actorId: req.user!.id, taskNumber: existing.number, taskTitle: existing.title, changeType: 'REMOVED' } }));
    if (task.sprintId) scopeChanges.push(prisma.sprintScopeChange.create({ data: { sprintId: task.sprintId, actorId: req.user!.id, taskNumber: task.number, taskTitle: task.title, changeType: 'ADDED' } }));
    await Promise.all(scopeChanges);
  }
  if (req.body.status && req.body.status !== existing.status) {
    await prisma.taskStatusChange.create({ data: { taskId: task.id, status: task.status } });
  }
  if (req.body.assigneeId && req.body.assigneeId !== existing.assigneeId && req.body.assigneeId !== req.user!.id) {
    await notify(req.body.assigneeId, 'TASK_ASSIGNED', `You were assigned "${task.title}"`, `/projects/${task.projectId}?task=${task.id}`);
  }
  await cacheDel(...[existing.assigneeId, task.assigneeId, req.user!.id].filter(Boolean).map((id) => `dashboard:${id}`));
  await recordActivity({ projectId: task.projectId, actorId: req.user!.id, entityType: 'TASK', entityId: task.id, action: 'updated', summary: `updated task ${task.title}`, metadata: { status: task.status, priority: task.priority } });
  await notifyTaskWatchers(task.id, req.user!.id, 'TASK_UPDATED', `Task \"${task.title}\" was updated`, `/projects/${task.projectId}?task=${task.id}`, [task.assigneeId, task.reporterId].filter((id): id is string => !!id));
  emitToProject(task.projectId, 'task:changed', { taskId: task.id, action: 'updated' });
  res.json({ task });
}));

tasksRouter.delete('/tasks/:id', requireAuth, asyncHandler(async (req, res) => {
  const task = await loadTask(req.params.id, req.user!.id, 'MAINTAINER');
  if (task.sprintId) await prisma.sprintScopeChange.create({ data: { sprintId: task.sprintId, actorId: req.user!.id, taskNumber: task.number, taskTitle: task.title, changeType: 'REMOVED' } });
  await recordActivity({ projectId: task.projectId, actorId: req.user!.id, entityType: 'TASK', entityId: task.id, action: 'deleted', summary: `deleted task ${task.title}` });
  await prisma.task.delete({ where: { id: task.id } });
  emitToProject(task.projectId, 'task:changed', { taskId: task.id, action: 'deleted' });
  res.status(204).end();
}));

tasksRouter.post('/tasks/:id/comments', requireAuth, validate(commentSchema), asyncHandler(async (req, res) => {
  const task = await loadTask(req.params.id, req.user!.id, 'DEVELOPER');
  const comment = await prisma.comment.create({
    data: { taskId: task.id, authorId: req.user!.id, body: req.body.body },
    include: { author: { select: { id: true, name: true } } },
  });
  await recordActivity({ projectId: task.projectId, actorId: req.user!.id, entityType: 'TASK', entityId: task.id, action: 'commented', summary: `commented on task ${task.title}`, metadata: { commentId: comment.id } });
  const recipients = new Set([task.assigneeId, task.reporterId].filter((id): id is string => !!id && id !== req.user!.id));
  for (const uid of recipients) {
    await notify(uid, 'COMMENT', `${comment.author.name} commented on "${task.title}"`, `/projects/${task.projectId}?task=${task.id}`);
  }
  await notifyTaskWatchers(task.id, req.user!.id, 'COMMENT', `${comment.author.name} commented on \"${task.title}\"`, `/projects/${task.projectId}?task=${task.id}`, [...recipients]);
  emitToProject(task.projectId, 'task:changed', { taskId: task.id, action: 'commented' });
  res.status(201).json({ comment });
}));

const agingQuery = z.object({
  olderThanDays: z.coerce.number().int().min(1).max(365).default(7),
  includeCompleted: z.enum(['true', 'false']).default('false'),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

/** Find long-running work and group it into useful aging bands. */
tasksRouter.get('/projects/:projectId/tasks/aging', requireAuth, validate(agingQuery, 'query'), asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const query = agingQuery.parse(req.query);
  const now = new Date();
  const cutoff = new Date(now.getTime() - query.olderThanDays * 864e5);
  const tasks = await prisma.task.findMany({
    where: {
      projectId,
      createdAt: { lte: cutoff },
      status: query.includeCompleted === 'true' ? undefined : { not: 'DONE' },
    },
    select: {
      id: true, number: true, title: true, status: true, priority: true,
      createdAt: true, updatedAt: true, dueDate: true,
      assignee: { select: { id: true, name: true } },
    },
    orderBy: [{ createdAt: 'asc' }, { priority: 'desc' }],
    take: query.limit,
  });
  const items = tasks.map((task) => {
    const ageDays = Math.floor((now.getTime() - task.createdAt.getTime()) / 864e5);
    return { ...task, ageDays, agingBand: ageDays >= 30 ? '30_PLUS' : ageDays >= 14 ? '14_TO_29' : '7_TO_13', overdue: !!task.dueDate && task.dueDate < now && task.status !== 'DONE' };
  });
  res.json({
    cutoff,
    returned: items.length,
    hasMore: items.length === query.limit,
    summary: {
      overdue: items.filter((task) => task.overdue).length,
      unassigned: items.filter((task) => !task.assignee).length,
      critical: items.filter((task) => task.priority === 'CRITICAL').length,
      bands: {
        '7_TO_13': items.filter((task) => task.agingBand === '7_TO_13').length,
        '14_TO_29': items.filter((task) => task.agingBand === '14_TO_29').length,
        '30_PLUS': items.filter((task) => task.agingBand === '30_PLUS').length,
      },
    },
    tasks: items,
  });
}));

/** Surface overdue and near-term work without requiring clients to scan every task. */
const dueRiskQuery = z.object({
  windowDays: z.coerce.number().int().min(1).max(90).default(14),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
tasksRouter.get('/projects/:projectId/tasks/due-risk', requireAuth, validate(dueRiskQuery, 'query'), asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const query = dueRiskQuery.parse(req.query);
  const now = new Date();
  const horizon = new Date(now.getTime() + query.windowDays * 864e5);
  const tasks = await prisma.task.findMany({
    where: { projectId, status: { not: 'DONE' }, OR: [
      { dueDate: { lt: now } }, { dueDate: { gte: now, lte: horizon } }, { dueDate: null },
    ] },
    select: { id: true, number: true, title: true, status: true, priority: true, dueDate: true,
      assignee: { select: { id: true, name: true } } },
    orderBy: [{ dueDate: 'asc' }, { priority: 'desc' }],
    take: query.limit,
  });
  const overdue = tasks.filter((task) => task.dueDate !== null && task.dueDate < now);
  const dueSoon = tasks.filter((task) => task.dueDate !== null && task.dueDate >= now);
  const undated = tasks.filter((task) => task.dueDate === null);
  res.json({
    windowDays: query.windowDays,
    returned: tasks.length,
    hasMore: tasks.length === query.limit,
    summary: { overdue: overdue.length, dueSoon: dueSoon.length, undated: undated.length,
      unassigned: tasks.filter((task) => !task.assignee).length,
      critical: tasks.filter((task) => task.priority === 'CRITICAL').length },
    overdue, dueSoon, undated,
  });
}));

/** Identify blocked tasks and the unresolved dependencies causing downstream delays. */
tasksRouter.get('/projects/:projectId/tasks/blocker-impact', requireAuth, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const dependencies = await prisma.taskDependency.findMany({
    where: { task: { projectId } },
    include: {
      task: { select: { id: true, number: true, title: true, status: true, priority: true, assigneeId: true } },
      dependsOn: { select: { id: true, number: true, title: true, status: true, priority: true } },
    },
  });
  const blocked = new Map<string, { task: typeof dependencies[number]['task']; blockers: typeof dependencies[number]['dependsOn'][] }>();
  const impact = new Map<string, { blocker: typeof dependencies[number]['dependsOn']; blockedTaskCount: number; blockedTasks: number[] }>();
  for (const edge of dependencies) {
    if (edge.task.status === 'DONE' || edge.dependsOn.status === 'DONE') continue;
    const item = blocked.get(edge.task.id) ?? { task: edge.task, blockers: [] };
    item.blockers.push(edge.dependsOn); blocked.set(edge.task.id, item);
    const blocker = impact.get(edge.dependsOn.id) ?? { blocker: edge.dependsOn, blockedTaskCount: 0, blockedTasks: [] };
    blocker.blockedTaskCount += 1; blocker.blockedTasks.push(edge.task.number); impact.set(edge.dependsOn.id, blocker);
  }
  const blockedTasks = [...blocked.values()].map((item) => ({ ...item, blockerCount: item.blockers.length }));
  const topBlockers = [...impact.values()].sort((a, b) => b.blockedTaskCount - a.blockedTaskCount);
  res.json({ summary: { dependencyEdges: dependencies.length, blockedTasks: blockedTasks.length,
    unresolvedBlockers: topBlockers.length, highestImpact: topBlockers[0]?.blockedTaskCount ?? 0 },
    blockedTasks, topBlockers });
}));
