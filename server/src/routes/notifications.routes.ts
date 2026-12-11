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

const activitySummaryQuery = z.object({ days: z.coerce.number().int().min(1).max(90).default(30) });
/** Summarize the signed-in user's notification volume and unread backlog. */
notificationsRouter.get('/summary', validate(activitySummaryQuery, 'query'), asyncHandler(async (req, res) => {
  const { days } = activitySummaryQuery.parse(req.query);
  const since = new Date(Date.now() - days * 864e5);
  const [recent, unreadTotal] = await Promise.all([
    prisma.notification.findMany({ where: { userId: req.user!.id, createdAt: { gte: since } },
      select: { type: true, read: true, createdAt: true } }),
    prisma.notification.count({ where: { userId: req.user!.id, read: false } }),
  ]);
  const byType = new Map<string, { type: string; total: number; unread: number }>();
  for (const item of recent) {
    const value = byType.get(item.type) ?? { type: item.type, total: 0, unread: 0 };
    value.total += 1; if (!item.read) value.unread += 1; byType.set(item.type, value);
  }
  res.json({ windowDays: days, since, total: recent.length, unreadTotal,
    read: recent.filter((item) => item.read).length, unreadInWindow: recent.filter((item) => !item.read).length,
    byType: [...byType.values()].sort((a, b) => b.total - a.total) });
}));

const bulkReadSchema = z.object({ ids: z.array(z.string().min(1).max(64)).min(1).max(100) }).refine(
  (value) => new Set(value.ids).size === value.ids.length, { message: 'Notification IDs must be unique' },
);
/** Mark only the current user's selected notifications as read. */
notificationsRouter.post('/read-selected', validate(bulkReadSchema), asyncHandler(async (req, res) => {
  const { ids } = bulkReadSchema.parse(req.body);
  const result = await prisma.notification.updateMany({
    where: { id: { in: ids }, userId: req.user!.id, read: false },
    data: { read: true },
  });
  res.json({ requested: ids.length, updated: result.count, notUpdated: ids.length - result.count });
}));
