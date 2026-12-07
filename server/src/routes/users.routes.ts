import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { asyncHandler } from '../utils/asyncHandler';
import { validate } from '../middleware/validate';
import { requireAuth } from '../middleware/auth';

export const usersRouter = Router();
usersRouter.use(requireAuth);

usersRouter.get('/', validate(z.object({ q: z.string().max(80).default('') }), 'query'), asyncHandler(async (req, res) => {
  const q = String(req.query.q ?? '');
  const users = await prisma.user.findMany({
    where: q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { email: { contains: q, mode: 'insensitive' } }] } : {},
    select: { id: true, name: true, email: true },
    take: 20,
    orderBy: { name: 'asc' },
  });
  res.json({ users });
}));
