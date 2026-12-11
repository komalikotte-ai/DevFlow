import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { HttpError } from '../utils/httpError';
import { assertProjectRole } from '../services/access';
import { emitToProject } from '../lib/socket';

const riskSchema = z.object({
  title: z.string().trim().min(2).max(180),
  description: z.string().max(3000).default(''),
  mitigation: z.string().max(3000).default(''),
  likelihood: z.enum(['LOW','MEDIUM','HIGH','CRITICAL']).default('MEDIUM'),
  impact: z.enum(['LOW','MEDIUM','HIGH','CRITICAL']).default('MEDIUM'),
  status: z.enum(['OPEN','MITIGATING','ACCEPTED','CLOSED']).default('OPEN'),
  reviewDate: z.union([z.coerce.date(), z.null()]).optional(),
});
const updateSchema = riskSchema.partial();
export const risksRouter = Router();

risksRouter.get('/projects/:projectId/risks', requireAuth, asyncHandler(async (req, res) => {
  await assertProjectRole(req.params.projectId, req.user!.id);
  const risks = await prisma.projectRisk.findMany({ where: { projectId: req.params.projectId }, include: { reporter: { select: { id: true, name: true } } }, orderBy: [{ status: 'asc' }, { impact: 'desc' }, { createdAt: 'desc' }] });
  res.json({ risks });
}));
risksRouter.post('/projects/:projectId/risks', requireAuth, validate(riskSchema), asyncHandler(async (req, res) => {
  await assertProjectRole(req.params.projectId, req.user!.id, 'DEVELOPER');
  const risk = await prisma.projectRisk.create({ data: { ...req.body, projectId: req.params.projectId, reporterId: req.user!.id } });
  emitToProject(req.params.projectId, 'task:changed', { action: 'risk-created' });
  res.status(201).json({ risk });
}));
risksRouter.patch('/risks/:id', requireAuth, validate(updateSchema), asyncHandler(async (req, res) => {
  const existing = await prisma.projectRisk.findUnique({ where: { id: req.params.id } });
  if (!existing) throw new HttpError(404, 'Risk not found');
  const member = await assertProjectRole(existing.projectId, req.user!.id);
  if (existing.reporterId !== req.user!.id && !['OWNER','MAINTAINER'].includes(member.role)) throw new HttpError(403, 'Only the reporter or a project maintainer can update this risk');
  const risk = await prisma.projectRisk.update({ where: { id: existing.id }, data: req.body });
  emitToProject(existing.projectId, 'task:changed', { action: 'risk-updated' });
  res.json({ risk });
}));
risksRouter.delete('/risks/:id', requireAuth, asyncHandler(async (req, res) => {
  const risk = await prisma.projectRisk.findUnique({ where: { id: req.params.id } });
  if (!risk) throw new HttpError(404, 'Risk not found');
  const member = await assertProjectRole(risk.projectId, req.user!.id);
  if (risk.reporterId !== req.user!.id && !['OWNER','MAINTAINER'].includes(member.role)) throw new HttpError(403, 'Only the reporter or a project maintainer can delete this risk');
  await prisma.projectRisk.delete({ where: { id: risk.id } });
  emitToProject(risk.projectId, 'task:changed', { action: 'risk-deleted' });
  res.status(204).end();
}));
