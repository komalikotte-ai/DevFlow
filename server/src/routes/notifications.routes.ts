import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { asyncHandler } from '../utils/asyncHandler';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';

const inboxQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  unreadOnly: z.enum(['true', 'false']).default('false'),
  type: z.string().trim().min(1).max(50).optional(),
});

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

notificationsRouter.get('/', validate(inboxQuery, 'query'), asyncHandler(async (req, res) => {
  const query = inboxQuery.parse(req.query);
  const where = {
    userId: req.user!.id,
    read: query.unreadOnly === 'true' ? false : undefined,
    type: query.type,
  };
  const [notifications, unread, total] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
    prisma.notification.count({ where: { userId: req.user!.id, read: false } }),
    prisma.notification.count({ where }),
  ]);
  res.json({
    notifications,
    unread,
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.ceil(total / query.pageSize),
      hasPrevious: query.page > 1,
      hasNext: query.page * query.pageSize < total,
    },
  });
}));

notificationsRouter.post('/read-all', asyncHandler(async (req, res) => {
  const result = await prisma.notification.updateMany({ where: { userId: req.user!.id, read: false }, data: { read: true } });
  res.json({ updated: result.count });
}));

notificationsRouter.patch('/:id/read', asyncHandler(async (req, res) => {
  await prisma.notification.updateMany({ where: { id: req.params.id, userId: req.user!.id }, data: { read: true } });
  res.status(204).end();
}));
