import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';

const searchSchema = z.object({ q: z.string().trim().min(2).max(100), limit: z.coerce.number().int().min(1).max(20).default(8) });
export const searchRouter = Router();

searchRouter.get('/search', requireAuth, validate(searchSchema, 'query'), asyncHandler(async (req, res) => {
  const { q, limit } = searchSchema.parse(req.query);
  const contains = { contains: q, mode: 'insensitive' as const };
  const memberScope = { members: { some: { userId: req.user!.id } } };
  const [projects, tasks, pulls, documents, comments] = await Promise.all([
    prisma.project.findMany({ where: { ...memberScope, OR: [{ name: contains }, { key: contains }, { description: contains }] }, select: { id: true, name: true, key: true }, take: limit, orderBy: { name: 'asc' } }),
    prisma.task.findMany({ where: { project: memberScope, OR: [{ title: contains }, { description: contains }, { labels: { has: q.toLowerCase() } }] }, select: { id: true, title: true, number: true, status: true, project: { select: { id: true, key: true, name: true } } }, take: limit, orderBy: { updatedAt: 'desc' } }),
    prisma.pullRequest.findMany({ where: { project: memberScope, OR: [{ title: contains }, { authorLogin: contains }, { branch: contains }] }, select: { id: true, number: true, title: true, state: true, url: true, project: { select: { id: true, key: true, name: true } } }, take: limit, orderBy: { openedAt: 'desc' } }),
    prisma.projectDocument.findMany({ where: { project: memberScope, OR: [{ title: contains }, { content: contains }] }, select: { id: true, title: true, updatedAt: true, project: { select: { id: true, key: true, name: true } } }, take: limit, orderBy: { updatedAt: 'desc' } }),
    prisma.comment.findMany({ where: { task: { project: memberScope }, body: contains }, select: { id: true, body: true, createdAt: true, task: { select: { id: true, number: true, title: true, project: { select: { id: true, key: true, name: true } } } } }, take: limit, orderBy: { createdAt: 'desc' } }),
  ]);
  const results = {
    projects: projects.map((p) => ({ ...p, type: 'project' })),
    tasks: tasks.map((t) => ({ ...t, type: 'task' })),
    pullRequests: pulls.map((p) => ({ ...p, type: 'pullRequest' })),
    documents: documents.map((d) => ({ ...d, type: 'document' })),
    comments: comments.map((c) => ({ ...c, type: 'comment' })),
  };
  res.json({ query: q, results, total: Object.values(results).reduce((sum, group) => sum + group.length, 0) });
}));

const suggestionSchema = z.object({ q: z.string().trim().min(2).max(80), limit: z.coerce.number().int().min(1).max(10).default(5) });
/** Return small, membership-scoped suggestions for global search inputs. */
searchRouter.get('/search/suggestions', requireAuth, validate(suggestionSchema, 'query'), asyncHandler(async (req, res) => {
  const { q, limit } = suggestionSchema.parse(req.query);
  const contains = { contains: q, mode: 'insensitive' as const };
  const memberScope = { members: { some: { userId: req.user!.id } } };
  const [projects, tasks, pulls] = await Promise.all([
    prisma.project.findMany({ where: { ...memberScope, OR: [{ name: contains }, { key: contains }] },
      select: { id: true, name: true, key: true }, orderBy: { name: 'asc' }, take: limit }),
    prisma.task.findMany({ where: { project: memberScope, title: contains },
      select: { id: true, title: true, number: true, project: { select: { id: true, key: true } } },
      orderBy: { updatedAt: 'desc' }, take: limit }),
    prisma.pullRequest.findMany({ where: { project: memberScope, title: contains },
      select: { id: true, number: true, title: true, state: true, project: { select: { id: true, key: true } } },
      orderBy: { openedAt: 'desc' }, take: limit }),
  ]);
  res.json({ query: q, suggestions: [
    ...projects.map((item) => ({ type: 'PROJECT' as const, id: item.id, label: item.name, detail: item.key })),
    ...tasks.map((item) => ({ type: 'TASK' as const, id: item.id, label: item.title, detail: `${item.project.key}-${item.number}`, projectId: item.project.id })),
    ...pulls.map((item) => ({ type: 'PULL_REQUEST' as const, id: item.id, label: item.title, detail: `#${item.number} · ${item.state}`, projectId: item.project.id })),
  ] });
}));
