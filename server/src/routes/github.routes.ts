import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { asyncHandler } from '../utils/asyncHandler';
import { HttpError } from '../utils/httpError';
import { validate } from '../middleware/validate';
import { requireAuth } from '../middleware/auth';
import { assertProjectRole } from '../services/access';
import { linkTasks, syncRepo, upsertCommit, upsertPull, verifySignature } from '../services/github';
import { emitToProject } from '../lib/socket';
import { notify } from '../services/notifications';
import { cacheDel } from '../lib/redis';

const reviewSchema = z.object({
  status: z.enum(['APPROVED', 'CHANGES_REQUESTED', 'COMMENTED']),
  body: z.string().max(2000).default(''),
});

export const githubRouter = Router();

// ---- Public webhook endpoint (authenticated via HMAC signature) ----
githubRouter.post('/webhooks/github', asyncHandler(async (req, res) => {
  const event = req.headers['x-github-event'];
  const fullName: string | undefined = req.body?.repository?.full_name;
  if (!fullName) throw new HttpError(400, 'Missing repository');
  const project = await prisma.project.findFirst({ where: { githubRepo: { equals: fullName, mode: 'insensitive' } } });
  if (!project?.webhookSecret) throw new HttpError(404, 'No project configured for this repository');
  if (!verifySignature(project.webhookSecret, req.rawBody, req.headers['x-hub-signature-256'] as string | undefined)) {
    throw new HttpError(401, 'Invalid webhook signature');
  }

  if (event === 'ping') return res.json({ ok: true });

  if (event === 'push') {
    for (const c of req.body.commits ?? []) {
      await upsertCommit(project.id, {
        sha: c.id, message: c.message, authorName: c.author?.name ?? 'Unknown',
        authorLogin: c.author?.username ?? null, url: c.url, committedAt: new Date(c.timestamp),
      });
      await linkTasks(project, c.message, 'IN_REVIEW');
    }
  } else if (event === 'pull_request') {
    const p = req.body.pull_request;
    const merged = !!p.merged_at;
    await upsertPull(project.id, {
      number: p.number, title: p.title, state: merged ? 'merged' : p.state, authorLogin: p.user?.login ?? 'unknown',
      branch: p.head?.ref ?? null, url: p.html_url, openedAt: new Date(p.created_at), mergedAt: merged ? new Date(p.merged_at) : null,
    });
    await linkTasks(project, `${p.title} ${p.head?.ref ?? ''} ${p.body ?? ''}`, merged ? 'DONE' : 'IN_REVIEW');
  } else {
    return res.json({ ok: true, ignored: event });
  }
  emitToProject(project.id, 'github:updated', { event });
  res.json({ ok: true });
}));

// ---- Authenticated endpoints ----
githubRouter.post('/projects/:projectId/github/sync', requireAuth, asyncHandler(async (req, res) => {
  await assertProjectRole(req.params.projectId, req.user!.id, 'DEVELOPER');
  const project = await prisma.project.findUniqueOrThrow({ where: { id: req.params.projectId } });
  const result = await syncRepo(project);
  emitToProject(project.id, 'github:updated', { event: 'sync' });
  res.json({ synced: result });
}));

githubRouter.get('/projects/:projectId/github/commits', requireAuth, asyncHandler(async (req, res) => {
  await assertProjectRole(req.params.projectId, req.user!.id);
  const commits = await prisma.gitCommit.findMany({ where: { projectId: req.params.projectId }, orderBy: { committedAt: 'desc' }, take: 50 });
  res.json({ commits });
}));

githubRouter.get('/projects/:projectId/github/pulls', requireAuth, asyncHandler(async (req, res) => {
  await assertProjectRole(req.params.projectId, req.user!.id);
  const pulls = await prisma.pullRequest.findMany({
    where: { projectId: req.params.projectId },
    include: { reviews: { include: { reviewer: { select: { id: true, name: true } } }, orderBy: { createdAt: 'desc' } } },
    orderBy: { openedAt: 'desc' },
    take: 50,
  });
  res.json({ pulls });
}));

githubRouter.post('/pulls/:id/reviews', requireAuth, validate(reviewSchema), asyncHandler(async (req, res) => {
  const pr = await prisma.pullRequest.findUnique({ where: { id: req.params.id }, include: { project: true } });
  if (!pr) throw new HttpError(404, 'Pull request not found');
  await assertProjectRole(pr.projectId, req.user!.id, 'DEVELOPER');
  const review = await prisma.codeReview.create({
    data: { pullRequestId: pr.id, reviewerId: req.user!.id, ...req.body },
    include: { reviewer: { select: { id: true, name: true } } },
  });
  // notify project members whose GitHub login matches isn't tracked; notify the owner as a simple default
  if (pr.project.ownerId !== req.user!.id) {
    await notify(pr.project.ownerId, 'CODE_REVIEW', `${review.reviewer.name} reviewed PR #${pr.number}: ${req.body.status.replace('_', ' ').toLowerCase()}`, `/projects/${pr.projectId}`);
  }
  await cacheDel(`dashboard:${req.user!.id}`);
  emitToProject(pr.projectId, 'github:updated', { event: 'review' });
  res.status(201).json({ review });
}));

githubRouter.get('/projects/:projectId/github/metrics', requireAuth, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const [pulls, reviews] = await Promise.all([
    prisma.pullRequest.findMany({
      where: { projectId },
      select: { state: true, openedAt: true, mergedAt: true },
    }),
    prisma.codeReview.findMany({
      where: { pullRequest: { projectId } },
      select: { status: true },
    }),
  ]);
  const byState = { open: 0, closed: 0, merged: 0 };
  let mergedDurationMs = 0;
  let mergedCount = 0;
  for (const pull of pulls) {
    if (pull.state === 'open') byState.open += 1;
    else if (pull.state === 'merged') {
      byState.merged += 1;
      if (pull.mergedAt) {
        mergedDurationMs += pull.mergedAt.getTime() - pull.openedAt.getTime();
        mergedCount += 1;
      }
    } else byState.closed += 1;
  }
  const reviewCounts = { APPROVED: 0, CHANGES_REQUESTED: 0, COMMENTED: 0 };
  for (const review of reviews) reviewCounts[review.status] += 1;
  res.json({
    pullRequests: { total: pulls.length, ...byState },
    reviews: { total: reviews.length, ...reviewCounts },
    averageMergeTimeHours: mergedCount ? Math.round(mergedDurationMs / mergedCount / 36e5 * 10) / 10 : null,
  });
}));

/** Show commit volume and latest contribution by GitHub author. */
githubRouter.get('/projects/:projectId/github/contributors', requireAuth, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const rawDays = Number.parseInt(String(req.query.days ?? '30'), 10);
  const days = Number.isFinite(rawDays) ? Math.min(180, Math.max(1, rawDays)) : 30;
  const since = new Date(Date.now() - days * 864e5);
  const commits = await prisma.gitCommit.findMany({
    where: { projectId, committedAt: { gte: since } },
    select: { sha: true, message: true, authorName: true, authorLogin: true, committedAt: true, url: true },
    orderBy: { committedAt: 'desc' },
  });
  const authors = new Map<string, { author: string; login: string | null; commits: number; latestCommitAt: Date; latestMessage: string }>();
  for (const commit of commits) {
    const key = commit.authorLogin?.toLowerCase() || commit.authorName.toLowerCase();
    const value = authors.get(key) ?? { author: commit.authorName, login: commit.authorLogin, commits: 0, latestCommitAt: commit.committedAt, latestMessage: commit.message };
    value.commits += 1;
    if (commit.committedAt > value.latestCommitAt) { value.latestCommitAt = commit.committedAt; value.latestMessage = commit.message; }
    authors.set(key, value);
  }
  res.json({ windowDays: days, since, totalCommits: commits.length,
    contributors: [...authors.values()].sort((a, b) => b.commits - a.commits), commits });
}));

/** Help maintainers chase open pull requests that have not received a useful review. */
githubRouter.get('/projects/:projectId/github/review-queue', requireAuth, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const pulls = await prisma.pullRequest.findMany({
    where: { projectId, state: 'open' },
    include: { reviews: { include: { reviewer: { select: { id: true, name: true } } }, orderBy: { createdAt: 'desc' } } },
    orderBy: { openedAt: 'asc' },
    take: 100,
  });
  const now = new Date();
  const queue = pulls.map((pull) => {
    const latestReview = pull.reviews[0] ?? null;
    const changesRequested = pull.reviews.some((review) => review.status === 'CHANGES_REQUESTED');
    const approved = pull.reviews.some((review) => review.status === 'APPROVED');
    const ageHours = Math.max(0, Math.round((now.getTime() - pull.openedAt.getTime()) / 36e5));
    return { id: pull.id, number: pull.number, title: pull.title, authorLogin: pull.authorLogin,
      branch: pull.branch, url: pull.url, openedAt: pull.openedAt, ageHours,
      reviewCount: pull.reviews.length, latestReview, changesRequested, approved,
      needsReview: pull.reviews.length === 0, needsAuthorUpdate: changesRequested && !approved };
  }).filter((pull) => pull.needsReview || pull.needsAuthorUpdate || !pull.approved);
  res.json({ totalOpenPullRequests: pulls.length, requiringAttention: queue.length,
    unreviewed: queue.filter((pull) => pull.needsReview).length,
    changesRequested: queue.filter((pull) => pull.changesRequested).length, queue });
}));
