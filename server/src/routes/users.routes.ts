import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { asyncHandler } from '../utils/asyncHandler';
import { validate } from '../middleware/validate';
import { requireAuth } from '../middleware/auth';
import { assertProjectRole } from '../services/access';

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

usersRouter.get('/projects/:projectId/members/directory', validate(z.object({
  q: z.string().trim().max(80).default(''),
  role: z.enum(['VIEWER', 'DEVELOPER', 'MAINTAINER', 'OWNER']).optional(),
}), 'query'), asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const query = z.object({
    q: z.string().trim().max(80).default(''),
    role: z.enum(['VIEWER', 'DEVELOPER', 'MAINTAINER', 'OWNER']).optional(),
  }).parse(req.query);
  const members = await prisma.projectMember.findMany({
    where: {
      projectId,
      role: query.role,
      user: query.q ? { OR: [{ name: { contains: query.q, mode: 'insensitive' } }, { email: { contains: query.q, mode: 'insensitive' } }] } : undefined,
    },
    select: { id: true, role: true, joinedAt: true, user: { select: { id: true, name: true, email: true } } },
    orderBy: { user: { name: 'asc' } },
    take: 50,
  });
  res.json({ members, total: members.length });
}));
