import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { HttpError } from '../utils/httpError';
import { assertProjectRole } from '../services/access';
import { emitToProject } from '../lib/socket';

const templateSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().max(5000).default(''),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).default('MEDIUM'),
  points: z.number().int().min(0).max(100).nullable().optional(),
  labels: z.array(z.string().trim().min(1).max(30)).max(10).default([]).transform((v) => [...new Set(v.map((x) => x.toLowerCase()))]),
});
export const taskTemplatesRouter = Router();

taskTemplatesRouter.get('/projects/:projectId/task-templates', requireAuth, asyncHandler(async (req, res) => {
  await assertProjectRole(req.params.projectId, req.user!.id);
  const templates = await prisma.taskTemplate.findMany({ where: { projectId: req.params.projectId }, orderBy: { name: 'asc' } });
  res.json({ templates });
}));

taskTemplatesRouter.post('/projects/:projectId/task-templates', requireAuth, validate(templateSchema), asyncHandler(async (req, res) => {
  await assertProjectRole(req.params.projectId, req.user!.id, 'MAINTAINER');
  const template = await prisma.taskTemplate.create({ data: { ...req.body, projectId: req.params.projectId, createdById: req.user!.id } });
  res.status(201).json({ template });
}));

taskTemplatesRouter.patch('/task-templates/:id', requireAuth, validate(templateSchema.partial()), asyncHandler(async (req, res) => {
  const existing = await prisma.taskTemplate.findUnique({ where: { id: req.params.id } });
  if (!existing) throw new HttpError(404, 'Task template not found');
  await assertProjectRole(existing.projectId, req.user!.id, 'MAINTAINER');
  const template = await prisma.taskTemplate.update({ where: { id: existing.id }, data: req.body });
  res.json({ template });
}));

taskTemplatesRouter.delete('/task-templates/:id', requireAuth, asyncHandler(async (req, res) => {
  const existing = await prisma.taskTemplate.findUnique({ where: { id: req.params.id } });
  if (!existing) throw new HttpError(404, 'Task template not found');
  await assertProjectRole(existing.projectId, req.user!.id, 'MAINTAINER');
  await prisma.taskTemplate.delete({ where: { id: existing.id } });
  res.status(204).end();
}));

taskTemplatesRouter.post('/projects/:projectId/tasks/from-template/:templateId', requireAuth, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id, 'DEVELOPER');
  const template = await prisma.taskTemplate.findFirst({ where: { id: req.params.templateId, projectId } });
  if (!template) throw new HttpError(404, 'Template not found in this project');
  const task = await prisma.$transaction(async (tx) => {
    const project = await tx.project.update({ where: { id: projectId }, data: { taskCounter: { increment: 1 } } });
    return tx.task.create({ data: {
      number: project.taskCounter, projectId, reporterId: req.user!.id,
      title: template.name, description: template.description, priority: template.priority,
      points: template.points, labels: template.labels,
    }, include: { assignee: { select: { id: true, name: true } }, reporter: { select: { id: true, name: true } } } });
  });
  emitToProject(projectId, 'task:changed', { taskId: task.id, action: 'created-from-template' });
  res.status(201).json({ task });
}));

const duplicateSchema = z.object({ name: z.string().trim().min(2).max(80) });

taskTemplatesRouter.post('/task-templates/:id/duplicate', requireAuth, validate(duplicateSchema), asyncHandler(async (req, res) => {
  const source = await prisma.taskTemplate.findUnique({ where: { id: req.params.id } });
  if (!source) throw new HttpError(404, 'Task template not found');
  await assertProjectRole(source.projectId, req.user!.id, 'MAINTAINER');
  const duplicate = await prisma.taskTemplate.create({
    data: {
      projectId: source.projectId,
      createdById: req.user!.id,
      name: req.body.name,
      description: source.description,
      priority: source.priority,
      points: source.points,
      labels: source.labels,
    },
  });
  res.status(201).json({ template: duplicate });
}));
