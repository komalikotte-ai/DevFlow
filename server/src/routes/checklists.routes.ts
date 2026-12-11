import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { HttpError } from '../utils/httpError';
import { assertProjectRole } from '../services/access';
import { emitToProject } from '../lib/socket';

const createSchema = z.object({ title: z.string().trim().min(1).max(240) });
const updateSchema = z.object({ title: z.string().trim().min(1).max(240).optional(), completed: z.boolean().optional(), position: z.number().int().min(0).max(10000).optional() }).refine(v => Object.keys(v).length > 0);
export const checklistsRouter = Router();

checklistsRouter.get('/tasks/:taskId/checklist', requireAuth, asyncHandler(async (req,res) => {
  const task = await prisma.task.findUnique({ where: { id: req.params.taskId }, select: { id: true, projectId: true } });
  if (!task) throw new HttpError(404, 'Task not found');
  await assertProjectRole(task.projectId, req.user!.id);
  const items = await prisma.taskChecklistItem.findMany({ where: { taskId: task.id }, orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] });
  res.json({ items, completed: items.filter(i => i.completed).length, total: items.length });
}));
checklistsRouter.post('/tasks/:taskId/checklist', requireAuth, validate(createSchema), asyncHandler(async (req,res) => {
  const task = await prisma.task.findUnique({ where: { id: req.params.taskId }, select: { id: true, projectId: true } });
  if (!task) throw new HttpError(404, 'Task not found');
  await assertProjectRole(task.projectId, req.user!.id, 'DEVELOPER');
  const position = await prisma.taskChecklistItem.count({ where: { taskId: task.id } });
  const item = await prisma.taskChecklistItem.create({ data: { taskId: task.id, title: req.body.title, position } });
  emitToProject(task.projectId, 'task:changed', { taskId: task.id, action: 'checklist-item-created' });
  res.status(201).json({ item });
}));
checklistsRouter.patch('/checklist-items/:id', requireAuth, validate(updateSchema), asyncHandler(async (req,res) => {
  const item = await prisma.taskChecklistItem.findUnique({ where: { id: req.params.id }, include: { task: { select: { projectId: true } } } });
  if (!item) throw new HttpError(404, 'Checklist item not found');
  await assertProjectRole(item.task.projectId, req.user!.id, 'DEVELOPER');
  const updated = await prisma.taskChecklistItem.update({ where: { id: item.id }, data: req.body });
  emitToProject(item.task.projectId, 'task:changed', { taskId: item.taskId, action: 'checklist-item-updated' });
  res.json({ item: updated });
}));
checklistsRouter.delete('/checklist-items/:id', requireAuth, asyncHandler(async (req,res) => {
  const item = await prisma.taskChecklistItem.findUnique({ where: { id: req.params.id }, include: { task: { select: { projectId: true } } } });
  if (!item) throw new HttpError(404, 'Checklist item not found');
  await assertProjectRole(item.task.projectId, req.user!.id, 'DEVELOPER');
  await prisma.taskChecklistItem.delete({ where: { id: item.id } });
  emitToProject(item.task.projectId, 'task:changed', { taskId: item.taskId, action: 'checklist-item-deleted' });
  res.status(204).end();
}));
