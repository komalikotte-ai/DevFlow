import { Router } from 'express';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { asyncHandler } from '../utils/asyncHandler';
import { assertProjectRole } from '../services/access';
import { buildWorkload } from '../services/workload';

export const workloadRouter = Router();
workloadRouter.get('/projects/:projectId/workload', requireAuth, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const [members, tasks] = await Promise.all([
    prisma.projectMember.findMany({ where: { projectId }, include: { user: { select: { id: true, name: true } } } }),
    prisma.task.findMany({ where: { projectId }, select: { assigneeId: true, status: true, points: true, dueDate: true } }),
  ]);
  res.json(buildWorkload(members, tasks));
}));
