import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { HttpError } from '../utils/httpError';
import { assertProjectRole } from '../services/access';
import { buildWorkload } from '../services/workload';

const querySchema = z.object({
  sprintId: z.string().min(1).optional(),
  dueBefore: z.coerce.date().optional(),
  dueAfter: z.coerce.date().optional(),
}).refine((value) => !value.dueBefore || !value.dueAfter || value.dueAfter <= value.dueBefore, {
  message: 'dueAfter must be on or before dueBefore',
});

export const workloadRouter = Router();
workloadRouter.get('/projects/:projectId/workload', requireAuth, validate(querySchema, 'query'), asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const query = querySchema.parse(req.query);
  if (query.sprintId) {
    const sprint = await prisma.sprint.findFirst({ where: { id: query.sprintId, projectId }, select: { id: true } });
    if (!sprint) throw new HttpError(404, 'Sprint not found in this project');
  }
  const [members, tasks] = await Promise.all([
    prisma.projectMember.findMany({ where: { projectId }, include: { user: { select: { id: true, name: true } } } }),
    prisma.task.findMany({
      where: {
        projectId,
        sprintId: query.sprintId,
        dueDate: query.dueBefore || query.dueAfter ? {
          lte: query.dueBefore,
          gte: query.dueAfter,
        } : undefined,
      },
      select: { assigneeId: true, status: true, points: true, dueDate: true },
    }),
  ]);
  res.json({ ...buildWorkload(members, tasks), filters: { sprintId: query.sprintId ?? null, dueBefore: query.dueBefore ?? null, dueAfter: query.dueAfter ?? null } });
}));
