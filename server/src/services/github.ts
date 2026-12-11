import crypto from 'crypto';
import type { Project } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { env } from '../config/env';
import { HttpError } from '../utils/httpError';
import { emitToProject } from '../lib/socket';
import { notify } from './notifications';

const API = 'https://api.github.com';

export function githubPagePath(path: string, page: number, perPage = 100) {
  const url = new URL(path, API);
  url.searchParams.set('per_page', String(perPage));
  url.searchParams.set('page', String(page));
  return url.pathname + url.search;
}

async function gh<T>(path: string): Promise<T> {
  let lastStatus = 0;
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(`${API}${path}`, {
      signal: AbortSignal.timeout(12_000),
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'DevFlow',
        ...(env.GITHUB_TOKEN ? { Authorization: `Bearer ${env.GITHUB_TOKEN}` } : {}),
      },
    });
    if (res.ok) return (await res.json()) as T;
    lastStatus = res.status;
    if (res.status === 404) throw new HttpError(404, 'GitHub repository not found (or private without a token)');
    const rateLimited = res.status === 403 || res.status === 429;
    const retryable = rateLimited || [500, 502, 503, 504].includes(res.status);
    if (!retryable || attempt === 2) {
      if (rateLimited) throw new HttpError(429, 'GitHub API rate limit reached – configure GITHUB_TOKEN or retry later');
      throw new HttpError(502, `GitHub API error (${res.status})`);
    }
    const retryAfter = Number(res.headers.get('retry-after') ?? 0);
    const resetAt = Number(res.headers.get('x-ratelimit-reset') ?? 0);
    const resetDelay = resetAt > 0 ? Math.max(0, resetAt * 1000 - Date.now()) : 0;
    const delay = Math.min(5_000, Math.max(retryAfter * 1000, resetDelay, 250 * (2 ** attempt)));
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
  throw new HttpError(502, `GitHub request failed after retries (${lastStatus})`);
}

async function ghPaginated<T>(path: string, maxPages = 5): Promise<T[]> {
  const all: T[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const batch = await gh<T[]>(githubPagePath(path, page));
    all.push(...batch);
    if (batch.length < 100) break;
  }
  return all;
}

export function verifySignature(secret: string, rawBody: Buffer | undefined, signature: string | undefined) {
  if (!rawBody || !signature) return false;
  const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function upsertCommit(projectId: string, c: { sha: string; message: string; authorName: string; authorLogin?: string | null; url: string; committedAt: Date }) {
  return prisma.gitCommit.upsert({
    where: { projectId_sha: { projectId, sha: c.sha } },
    update: {},
    create: { projectId, ...c, message: c.message.slice(0, 500) },
  });
}

export async function upsertPull(projectId: string, p: { number: number; title: string; state: string; authorLogin: string; branch?: string | null; url: string; openedAt: Date; mergedAt?: Date | null }) {
  return prisma.pullRequest.upsert({
    where: { projectId_number: { projectId, number: p.number } },
    update: { title: p.title, state: p.state, mergedAt: p.mergedAt ?? null },
    create: { projectId, ...p },
  });
}

/** Finds task references like "DF-12" in text and moves those tasks to `status`. */
export async function linkTasks(project: Pick<Project, 'id' | 'key'>, text: string, status: 'IN_REVIEW' | 'DONE') {
  const re = new RegExp(`\\b${project.key}-(\\d+)\\b`, 'gi');
  const numbers = [...new Set([...text.matchAll(re)].map((m) => Number(m[1])))];
  for (const number of numbers) {
    const task = await prisma.task.findUnique({ where: { projectId_number: { projectId: project.id, number } } });
    if (!task || task.status === 'DONE' || task.status === status) continue;
    await prisma.task.update({ where: { id: task.id }, data: { status, completedAt: status === 'DONE' ? new Date() : null } });
    if (task.assigneeId) await notify(task.assigneeId, 'TASK_LINKED', `"${task.title}" moved to ${status.replace('_', ' ')} via GitHub`, `/projects/${project.id}?task=${task.id}`);
  }
  if (numbers.length) emitToProject(project.id, 'task:changed', { action: 'github' });
}

export async function syncRepo(project: Project) {
  if (!project.githubRepo) throw new HttpError(400, 'No GitHub repository configured for this project');
  const repo = project.githubRepo;
  const [commits, pulls] = await Promise.all([
    ghPaginated<any>(`/repos/${repo}/commits`),
    ghPaginated<any>(`/repos/${repo}/pulls?state=all`),
  ]);
  for (const c of commits) {
    await upsertCommit(project.id, {
      sha: c.sha,
      message: c.commit.message,
      authorName: c.commit.author?.name ?? 'Unknown',
      authorLogin: c.author?.login ?? null,
      url: c.html_url,
      committedAt: new Date(c.commit.author?.date ?? Date.now()),
    });
  }
  for (const p of pulls) {
    await upsertPull(project.id, {
      number: p.number,
      title: p.title,
      state: p.merged_at ? 'merged' : p.state,
      authorLogin: p.user?.login ?? 'unknown',
      branch: p.head?.ref ?? null,
      url: p.html_url,
      openedAt: new Date(p.created_at),
      mergedAt: p.merged_at ? new Date(p.merged_at) : null,
    });
  }
  return { commits: commits.length, pulls: pulls.length };
}
