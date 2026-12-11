import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { HttpError } from '../utils/httpError';
import { assertProjectRole } from '../services/access';
import { emitToProject } from '../lib/socket';

const attachmentSchema = z.object({
  name: z.string().trim().min(1).max(180),
  url: z.string().url().max(2048).refine((value) => ['http:', 'https:'].includes(new URL(value).protocol), 'Attachment links must use HTTP or HTTPS'),
});
export const attachmentsRouter = Router();

attachmentsRouter.get('/tasks/:taskId/attachments', requireAuth, asyncHandler(async (req, res) => {
  const task = await prisma.task.findUnique({ where: { id: req.params.taskId } });
  if (!task) throw new HttpError(404, 'Task not found');
  await assertProjectRole(task.projectId, req.user!.id);
  const attachments = await prisma.taskAttachment.findMany({ where: { taskId: task.id }, include: { uploadedBy: { select: { id: true, name: true } } }, orderBy: { createdAt: 'desc' } });
  res.json({ attachments });
}));
attachmentsRouter.post('/tasks/:taskId/attachments', requireAuth, validate(attachmentSchema), asyncHandler(async (req, res) => {
  const task = await prisma.task.findUnique({ where: { id: req.params.taskId } });
  if (!task) throw new HttpError(404, 'Task not found');
  await assertProjectRole(task.projectId, req.user!.id, 'DEVELOPER');
  const attachment = await prisma.taskAttachment.create({ data: { ...req.body, taskId: task.id, uploadedById: req.user!.id }, include: { uploadedBy: { select: { id: true, name: true } } } });
  emitToProject(task.projectId, 'task:changed', { taskId: task.id, action: 'attachment-added' });
  res.status(201).json({ attachment });
}));
attachmentsRouter.delete('/attachments/:id', requireAuth, asyncHandler(async (req, res) => {
  const attachment = await prisma.taskAttachment.findUnique({ where: { id: req.params.id }, include: { task: true } });
  if (!attachment) throw new HttpError(404, 'Attachment not found');
  const member = await assertProjectRole(attachment.task.projectId, req.user!.id);
  if (attachment.uploadedById !== req.user!.id && !['OWNER', 'MAINTAINER'].includes(member.role)) throw new HttpError(403, 'Only the uploader or a project maintainer can remove this attachment');
  await prisma.taskAttachment.delete({ where: { id: attachment.id } });
  emitToProject(attachment.task.projectId, 'task:changed', { taskId: attachment.taskId, action: 'attachment-removed' });
  res.status(204).end();
}));

/** Inventory project attachments with task and uploader context. */
attachmentsRouter.get('/projects/:projectId/attachments', requireAuth, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const rawLimit = Number.parseInt(String(req.query.limit ?? '100'), 10);
  const limit = Number.isFinite(rawLimit) ? Math.min(200, Math.max(1, rawLimit)) : 100;
  const attachments = await prisma.taskAttachment.findMany({
    where: { task: { projectId } },
    include: { task: { select: { id: true, number: true, title: true } },
      uploadedBy: { select: { id: true, name: true } } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit,
  });
  const byUploader = new Map<string, { uploader: { id: string; name: string }; count: number }>();
  for (const attachment of attachments) {
    const item = byUploader.get(attachment.uploadedById) ?? { uploader: attachment.uploadedBy, count: 0 };
    item.count += 1; byUploader.set(attachment.uploadedById, item);
  }
  res.json({ returned: attachments.length, hasMore: attachments.length === limit,
    summary: { totalReturned: attachments.length, distinctTasks: new Set(attachments.map((item) => item.taskId)).size,
      uploaders: byUploader.size },
    uploaders: [...byUploader.values()], attachments });
}));
