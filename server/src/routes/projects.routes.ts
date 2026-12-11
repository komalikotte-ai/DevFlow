import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { asyncHandler } from '../utils/asyncHandler';
import { HttpError } from '../utils/httpError';
import { validate } from '../middleware/validate';
import { requireAuth } from '../middleware/auth';
import { assertProjectRole } from '../services/access';
import { notify } from '../services/notifications';

const repoRegex = /^[\w.-]+\/[\w.-]+$/;
const createSchema = z.object({
  name: z.string().trim().min(2).max(80),
  key: z.string().trim().toUpperCase().regex(/^[A-Z]{2,6}$/, 'Key must be 2-6 letters'),
  description: z.string().max(1000).default(''),
  githubRepo: z.string().regex(repoRegex, 'Use owner/repo format').optional(),
});
const updateSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().max(1000).optional(),
  githubRepo: z.string().regex(repoRegex, 'Use owner/repo format').nullable().optional(),
  webhookSecret: z.string().min(8).max(100).nullable().optional(),
});
const memberSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  role: z.enum(['VIEWER', 'DEVELOPER', 'MAINTAINER']).default('DEVELOPER'),
});

export const projectListQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(12),
  sort: z.enum(['createdAt', 'name', 'key']).default('createdAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
  includeArchived: z.enum(['true','false']).default('false'),
});

export const buildProjectListWhere = (userId: string, query?: string) => ({
  members: { some: { userId } },
  ...(query ? {
    OR: [
      { name: { contains: query, mode: 'insensitive' as const } },
      { key: { contains: query, mode: 'insensitive' as const } },
    ],
  } : {}),
});

export const buildProjectOrderBy = (sort: 'createdAt' | 'name' | 'key', order: 'asc' | 'desc') => {
  const primary = sort === 'name'
    ? { name: order }
    : sort === 'key'
      ? { key: order }
      : { createdAt: order };
  return [primary, { id: 'asc' as const }];
};

const publicProject = <T extends { webhookSecret: string | null }>(p: T) => {
  const { webhookSecret, ...rest } = p;
  return { ...rest, webhookConfigured: !!webhookSecret };
};

export const projectsRouter = Router();
projectsRouter.use(requireAuth);

projectsRouter.get('/', validate(projectListQuerySchema, 'query'), asyncHandler(async (req, res) => {
  const { q, page, pageSize, sort, order, includeArchived } = projectListQuerySchema.parse(req.query);
  const where = { ...buildProjectListWhere(req.user!.id, q), archivedAt: includeArchived === 'true' ? undefined : null };
  const [total, projects] = await Promise.all([
    prisma.project.count({ where }),
    prisma.project.findMany({
      where,
      include: {
        _count: { select: { tasks: true, members: true } },
        members: { where: { userId: req.user!.id }, select: { role: true } },
      },
      orderBy: buildProjectOrderBy(sort, order),
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);
  const totalPages = Math.ceil(total / pageSize);
  res.json({
    projects: projects.map((p) => ({ ...publicProject(p), myRole: p.members[0]?.role, members: undefined })),
    pagination: {
      page,
      pageSize,
      total,
      totalPages,
      hasPrevious: page > 1,
      hasNext: page < totalPages,
    },
  });
}));

projectsRouter.post('/', validate(createSchema), asyncHandler(async (req, res) => {
  const project = await prisma.project.create({
    data: { ...req.body, ownerId: req.user!.id, members: { create: { userId: req.user!.id, role: 'OWNER' } } },
  });
  res.status(201).json({ project: publicProject(project) });
}));

projectsRouter.get('/:id', asyncHandler(async (req, res) => {
  const me = await assertProjectRole(req.params.id, req.user!.id);
  const project = await prisma.project.findUniqueOrThrow({
    where: { id: req.params.id },
    include: { members: { include: { user: { select: { id: true, name: true, email: true } } } }, _count: { select: { tasks: true } } },
  });
  res.json({ project: { ...publicProject(project), myRole: me.role } });
}));

projectsRouter.post('/:id/archive', asyncHandler(async (req, res) => {
  await assertProjectRole(req.params.id, req.user!.id, 'MAINTAINER');
  const project = await prisma.project.update({ where: { id: req.params.id }, data: { archivedAt: new Date() } });
  res.json({ project: publicProject(project) });
}));

projectsRouter.post('/:id/restore', asyncHandler(async (req, res) => {
  await assertProjectRole(req.params.id, req.user!.id, 'MAINTAINER');
  const project = await prisma.project.update({ where: { id: req.params.id }, data: { archivedAt: null } });
  res.json({ project: publicProject(project) });
}));

projectsRouter.patch('/:id', validate(updateSchema), asyncHandler(async (req, res) => {
  await assertProjectRole(req.params.id, req.user!.id, 'MAINTAINER');
  const project = await prisma.project.update({ where: { id: req.params.id }, data: req.body });
  res.json({ project: publicProject(project) });
}));

projectsRouter.delete('/:id', asyncHandler(async (req, res) => {
  await assertProjectRole(req.params.id, req.user!.id, 'OWNER');
  await prisma.project.delete({ where: { id: req.params.id } });
  res.status(204).end();
}));

projectsRouter.post('/:id/members', validate(memberSchema), asyncHandler(async (req, res) => {
  await assertProjectRole(req.params.id, req.user!.id, 'MAINTAINER');
  const user = await prisma.user.findUnique({ where: { email: req.body.email } });
  if (!user) throw new HttpError(404, 'No user with that email');
  const project = await prisma.project.findUniqueOrThrow({ where: { id: req.params.id } });
  const existing = await prisma.projectMember.findUnique({ where: { projectId_userId: { projectId: project.id, userId: user.id } } });
  if (existing?.role === 'OWNER') throw new HttpError(400, 'Cannot change the owner role');
  const member = await prisma.projectMember.upsert({
    where: { projectId_userId: { projectId: project.id, userId: user.id } },
    update: { role: req.body.role },
    create: { projectId: project.id, userId: user.id, role: req.body.role },
    include: { user: { select: { id: true, name: true, email: true } } },
  });
  if (!existing) await notify(user.id, 'PROJECT_INVITE', `You were added to ${project.name}`, `/projects/${project.id}`);
  res.status(201).json({ member });
}));

projectsRouter.delete('/:id/members/:userId', asyncHandler(async (req, res) => {
  await assertProjectRole(req.params.id, req.user!.id, 'MAINTAINER');
  const target = await prisma.projectMember.findUnique({ where: { projectId_userId: { projectId: req.params.id, userId: req.params.userId } } });
  if (!target) throw new HttpError(404, 'Member not found');
  if (target.role === 'OWNER') throw new HttpError(400, 'Cannot remove the project owner');
  await prisma.projectMember.delete({ where: { id: target.id } });
  res.status(204).end();
}));
