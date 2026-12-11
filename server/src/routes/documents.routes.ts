import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { HttpError } from '../utils/httpError';
import { assertProjectRole } from '../services/access';
import { emitToProject } from '../lib/socket';

const documentSchema = z.object({ title: z.string().trim().min(2).max(160), content: z.string().max(30000).default('') });
const updateSchema = documentSchema.partial();
export const documentsRouter = Router();

documentsRouter.get('/projects/:projectId/documents', requireAuth, asyncHandler(async (req, res) => {
  await assertProjectRole(req.params.projectId, req.user!.id);
  const documents = await prisma.projectDocument.findMany({ where: { projectId: req.params.projectId }, include: { author: { select: { id: true, name: true } } }, orderBy: { updatedAt: 'desc' } });
  res.json({ documents });
}));
documentsRouter.post('/projects/:projectId/documents', requireAuth, validate(documentSchema), asyncHandler(async (req, res) => {
  await assertProjectRole(req.params.projectId, req.user!.id, 'DEVELOPER');
  const document = await prisma.projectDocument.create({ data: { ...req.body, projectId: req.params.projectId, authorId: req.user!.id }, include: { author: { select: { id: true, name: true } } } });
  emitToProject(req.params.projectId, 'task:changed', { action: 'document-created' });
  res.status(201).json({ document });
}));
documentsRouter.patch('/documents/:id', requireAuth, validate(updateSchema), asyncHandler(async (req, res) => {
  const existing = await prisma.projectDocument.findUnique({ where: { id: req.params.id } });
  if (!existing) throw new HttpError(404, 'Document not found');
  const member = await assertProjectRole(existing.projectId, req.user!.id);
  if (existing.authorId !== req.user!.id && !['OWNER', 'MAINTAINER'].includes(member.role)) throw new HttpError(403, 'Only the author or a project maintainer can edit this document');
  const document = await prisma.projectDocument.update({ where: { id: existing.id }, data: req.body });
  emitToProject(existing.projectId, 'task:changed', { action: 'document-updated' });
  res.json({ document });
}));
documentsRouter.delete('/documents/:id', requireAuth, asyncHandler(async (req, res) => {
  const document = await prisma.projectDocument.findUnique({ where: { id: req.params.id } });
  if (!document) throw new HttpError(404, 'Document not found');
  const member = await assertProjectRole(document.projectId, req.user!.id);
  if (document.authorId !== req.user!.id && !['OWNER', 'MAINTAINER'].includes(member.role)) throw new HttpError(403, 'Only the author or a project maintainer can delete this document');
  await prisma.projectDocument.delete({ where: { id: document.id } });
  emitToProject(document.projectId, 'task:changed', { action: 'document-deleted' });
  res.status(204).end();
}));

/** Highlight project documents that may need review due to age or missing content. */
documentsRouter.get('/projects/:projectId/documents/freshness', requireAuth, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const now = new Date();
  const documents = await prisma.projectDocument.findMany({
    where: { projectId }, include: { author: { select: { id: true, name: true } } },
    orderBy: { updatedAt: 'asc' },
  });
  const items = documents.map((document) => {
    const ageDays = Math.floor((now.getTime() - document.updatedAt.getTime()) / 864e5);
    return { id: document.id, title: document.title, author: document.author,
      updatedAt: document.updatedAt, ageDays, contentLength: document.content.length,
      empty: document.content.trim().length === 0, freshness: ageDays >= 90 ? 'STALE' : ageDays >= 30 ? 'REVIEW' : 'CURRENT' };
  });
  res.json({ summary: { total: items.length, stale: items.filter((item) => item.freshness === 'STALE').length,
    needsReview: items.filter((item) => item.freshness === 'REVIEW').length,
    empty: items.filter((item) => item.empty).length }, documents: items });
}));
