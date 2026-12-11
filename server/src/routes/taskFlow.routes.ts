import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { assertProjectRole } from '../services/access';
import { buildTaskFlowReport } from '../services/taskFlow';

const querySchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
}).refine((value) => !value.from || !value.to || value.from <= value.to, {
  message: 'from must be on or before to',
}).refine((value) => !value.from || !value.to || value.to.getTime() - value.from.getTime() <= 90 * 86_400_000, {
  message: 'date range cannot exceed 90 days',
});
export const taskFlowRouter = Router();

/** Report recorded task status transitions and completed-task cycle time. */
taskFlowRouter.get('/projects/:projectId/task-flow', requireAuth, validate(querySchema, 'query'), asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const query = querySchema.parse(req.query);
  const to = query.to ?? new Date();
  const from = query.from ?? new Date(to.getTime() - 30 * 86_400_000);
  if (to.getTime() - from.getTime() > 90 * 86_400_000) {
    res.status(400).json({ error: 'date range cannot exceed 90 days' });
    return;
  }
  const events = await prisma.taskStatusChange.findMany({
    where: { changedAt: { gte: from, lte: to }, task: { projectId } },
    select: {
      status: true,
      changedAt: true,
      task: { select: { id: true, number: true, title: true, createdAt: true } },
    },
    orderBy: [{ changedAt: 'asc' }, { id: 'asc' }],
  });
  res.json(buildTaskFlowReport(events, from, to));
}));
