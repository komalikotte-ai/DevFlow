import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { HttpError } from '../utils/httpError';
import { assertProjectRole } from '../services/access';
import { evaluateSla } from '../services/sla';

const policySchema = z.object({
  criticalHours: z.number().int().min(1).max(720),
  highHours: z.number().int().min(1).max(720),
  mediumHours: z.number().int().min(1).max(720),
  lowHours: z.number().int().min(1).max(720),
});
export const slaRouter = Router();

slaRouter.get('/projects/:projectId/sla', requireAuth, asyncHandler(async (req,res) => {
  await assertProjectRole(req.params.projectId, req.user!.id);
  const policy = await prisma.projectSlaPolicy.findUnique({ where: { projectId: req.params.projectId } });
  res.json({ policy: policy ?? { criticalHours: 4, highHours: 24, mediumHours: 72, lowHours: 120, projectId: req.params.projectId } });
}));
slaRouter.put('/projects/:projectId/sla', requireAuth, validate(policySchema), asyncHandler(async (req,res) => {
  await assertProjectRole(req.params.projectId, req.user!.id, 'MAINTAINER');
  const policy = await prisma.projectSlaPolicy.upsert({ where: { projectId: req.params.projectId }, create: { ...req.body, projectId: req.params.projectId }, update: req.body });
  res.json({ policy });
}));
slaRouter.get('/projects/:projectId/sla/overview', requireAuth, asyncHandler(async (req,res) => {
  await assertProjectRole(req.params.projectId, req.user!.id);
  const [policy, tasks] = await Promise.all([
    prisma.projectSlaPolicy.findUnique({ where: { projectId: req.params.projectId } }),
    prisma.task.findMany({ where: { projectId: req.params.projectId, status: { not: 'DONE' } }, select: { id: true, number: true, title: true, priority: true, status: true, createdAt: true, assignee: { select: { id: true, name: true } } } }),
  ]);
  const effective = policy ?? { criticalHours: 4, highHours: 24, mediumHours: 72, lowHours: 120 };
  const evaluated = evaluateSla(tasks, effective);
  res.json({ tasks: evaluated, breached: evaluated.filter(task => task.breached).length, monitored: evaluated.length });
}));
