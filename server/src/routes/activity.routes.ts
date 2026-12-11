import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { assertProjectRole } from '../services/access';

const querySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(25),
  entityType: z.enum(['TASK', 'SPRINT', 'PROJECT', 'GITHUB']).optional(),
});

export const activityRouter = Router();

activityRouter.get('/projects/:projectId/activity', requireAuth, validate(querySchema, 'query'), asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const q = querySchema.parse(req.query);
  const rows = await prisma.activityEvent.findMany({
    where: { projectId, entityType: q.entityType },
    include: { actor: { select: { id: true, name: true } } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: q.limit + 1,
    ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
  });
  const hasMore = rows.length > q.limit;
  const events = hasMore ? rows.slice(0, q.limit) : rows;
  res.json({ events, nextCursor: hasMore ? events[events.length - 1]?.id ?? null : null });
}));
