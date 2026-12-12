import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { assertProjectRole } from '../services/access';
import { buildTaskAgingPageInfo, buildTaskAgingReport } from '../services/taskAging';

const querySchema = z.object({
  staleDays: z.coerce.number().int().min(1).max(365).default(7),
  limit: z.coerce.number().int().min(1).max(500).default(100),
});
export const taskAgingRouter = Router();

/** Summarize inactive and overdue work without including completed tasks. */
taskAgingRouter.get('/projects/:projectId/task-aging', requireAuth, validate(querySchema, 'query'), asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const { staleDays, limit } = querySchema.parse(req.query);
  const where = { projectId, status: { not: 'DONE' as const } };
  const [tasks, total] = await Promise.all([
    prisma.task.findMany({
      where,
      select: {
        id: true, number: true, title: true, status: true, priority: true,
        createdAt: true, updatedAt: true, dueDate: true,
        assignee: { select: { id: true, name: true } },
      },
      orderBy: [{ updatedAt: 'asc' }, { number: 'asc' }],
      take: limit,
    }),
    prisma.task.count({ where }),
  ]);
  res.json({
    ...buildTaskAgingReport(tasks, { staleDays }),
    pagination: buildTaskAgingPageInfo(total, tasks.length, limit),
  });
}));
