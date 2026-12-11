import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { HttpError } from '../utils/httpError';
import { assertProjectRole } from '../services/access';
import { emitToProject } from '../lib/socket';

const releaseSchema = z.object({
  name: z.string().trim().min(2).max(120),
  version: z.string().trim().min(1).max(40).regex(/^[\w.+-]+$/, 'Use a valid version identifier'),
  description: z.string().max(2000).default(''),
  status: z.enum(['PLANNED', 'IN_PROGRESS', 'RELEASED', 'CANCELLED']).default('PLANNED'),
  targetDate: z.union([z.coerce.date(), z.null()]).optional(),
});
const updateSchema = releaseSchema.partial();
export const releasesRouter = Router();

releasesRouter.get('/projects/:projectId/releases', requireAuth, asyncHandler(async (req, res) => {
  await assertProjectRole(req.params.projectId, req.user!.id);
  const releases = await prisma.projectRelease.findMany({ where: { projectId: req.params.projectId }, orderBy: [{ targetDate: 'asc' }, { createdAt: 'desc' }] });
  res.json({ releases });
}));
releasesRouter.post('/projects/:projectId/releases', requireAuth, validate(releaseSchema), asyncHandler(async (req, res) => {
  await assertProjectRole(req.params.projectId, req.user!.id, 'MAINTAINER');
  const release = await prisma.projectRelease.create({ data: { ...req.body, projectId: req.params.projectId, releasedAt: req.body.status === 'RELEASED' ? new Date() : null } });
  emitToProject(req.params.projectId, 'task:changed', { action: 'release-created' });
  res.status(201).json({ release });
}));
releasesRouter.patch('/releases/:id', requireAuth, validate(updateSchema), asyncHandler(async (req, res) => {
  const existing = await prisma.projectRelease.findUnique({ where: { id: req.params.id } });
  if (!existing) throw new HttpError(404, 'Release not found');
  await assertProjectRole(existing.projectId, req.user!.id, 'MAINTAINER');
  const data = { ...req.body, ...(req.body.status === 'RELEASED' && !existing.releasedAt ? { releasedAt: new Date() } : {}), ...(req.body.status && req.body.status !== 'RELEASED' ? { releasedAt: null } : {}) };
  const release = await prisma.projectRelease.update({ where: { id: existing.id }, data });
  emitToProject(existing.projectId, 'task:changed', { action: 'release-updated' });
  res.json({ release });
}));
releasesRouter.delete('/releases/:id', requireAuth, asyncHandler(async (req, res) => {
  const release = await prisma.projectRelease.findUnique({ where: { id: req.params.id } });
  if (!release) throw new HttpError(404, 'Release not found');
  await assertProjectRole(release.projectId, req.user!.id, 'MAINTAINER');
  await prisma.projectRelease.delete({ where: { id: release.id } });
  emitToProject(release.projectId, 'task:changed', { action: 'release-deleted' });
  res.status(204).end();
}));
