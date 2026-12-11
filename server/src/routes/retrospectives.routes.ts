import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { HttpError } from '../utils/httpError';
import { assertProjectRole } from '../services/access';

const retrospectiveSchema = z.object({
  wentWell: z.string().max(5000).default(''),
  toImprove: z.string().max(5000).default(''),
  actionItems: z.string().max(5000).default(''),
});
export const retrospectivesRouter = Router();

retrospectivesRouter.get('/sprints/:sprintId/retrospective', requireAuth, asyncHandler(async (req, res) => {
  const sprint = await prisma.sprint.findUnique({ where: { id: req.params.sprintId } });
  if (!sprint) throw new HttpError(404, 'Sprint not found');
  await assertProjectRole(sprint.projectId, req.user!.id);
  const retrospective = await prisma.sprintRetrospective.findUnique({ where: { sprintId: sprint.id }, include: { author: { select: { id: true, name: true } } } });
  res.json({ retrospective });
}));

retrospectivesRouter.put('/sprints/:sprintId/retrospective', requireAuth, validate(retrospectiveSchema), asyncHandler(async (req, res) => {
  const sprint = await prisma.sprint.findUnique({ where: { id: req.params.sprintId } });
  if (!sprint) throw new HttpError(404, 'Sprint not found');
  await assertProjectRole(sprint.projectId, req.user!.id, 'MAINTAINER');
  const retrospective = await prisma.sprintRetrospective.upsert({
    where: { sprintId: sprint.id },
    create: { ...req.body, sprintId: sprint.id, authorId: req.user!.id },
    update: { ...req.body, authorId: req.user!.id },
    include: { author: { select: { id: true, name: true } } },
  });
  res.json({ retrospective });
}));

/** List retrospectives for a project's completed sprints. */
retrospectivesRouter.get('/projects/:projectId/retrospectives', requireAuth, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const retrospectives = await prisma.sprintRetrospective.findMany({
    where: { sprint: { projectId } },
    include: { author: { select: { id: true, name: true } },
      sprint: { select: { id: true, name: true, status: true, startDate: true, endDate: true } } },
    orderBy: [{ sprint: { endDate: 'desc' } }, { updatedAt: 'desc' }],
  });
  res.json({ total: retrospectives.length,
    withActionItems: retrospectives.filter((item) => item.actionItems.trim().length > 0).length,
    retrospectives });
}));

/** Measure retrospective coverage and identify completed sprints without learning notes. */
retrospectivesRouter.get('/projects/:projectId/retrospectives/report', requireAuth, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const [completedSprints, retrospectives] = await Promise.all([
    prisma.sprint.findMany({ where: { projectId, status: 'COMPLETED' },
      select: { id: true, name: true, endDate: true }, orderBy: { endDate: 'desc' } }),
    prisma.sprintRetrospective.findMany({ where: { sprint: { projectId } },
      select: { sprintId: true, wentWell: true, toImprove: true, actionItems: true, updatedAt: true } }),
  ]);
  const bySprint = new Map(retrospectives.map((item) => [item.sprintId, item]));
  const coverage = completedSprints.map((sprint) => {
    const retrospective = bySprint.get(sprint.id);
    const hasWentWell = !!retrospective?.wentWell.trim();
    const hasImprovements = !!retrospective?.toImprove.trim();
    const hasActions = !!retrospective?.actionItems.trim();
    return { sprint, hasRetrospective: !!retrospective, hasWentWell, hasImprovements, hasActions,
      complete: hasWentWell && hasImprovements && hasActions, updatedAt: retrospective?.updatedAt ?? null };
  });
  res.json({ summary: { completedSprints: completedSprints.length, withRetrospective: coverage.filter((item) => item.hasRetrospective).length,
    missingRetrospective: coverage.filter((item) => !item.hasRetrospective).length,
    complete: coverage.filter((item) => item.complete).length,
    missingActionItems: coverage.filter((item) => item.hasRetrospective && !item.hasActions).length },
    sprints: coverage });
}));
