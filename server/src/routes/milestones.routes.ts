import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { HttpError } from '../utils/httpError';
import { assertProjectRole } from '../services/access';
import { emitToProject } from '../lib/socket';

const createSchema = z.object({ name: z.string().trim().min(2).max(100), description: z.string().max(1000).default(''), targetDate: z.union([z.coerce.date(), z.null()]).optional() });
const updateSchema = z.object({ name: z.string().trim().min(2).max(100).optional(), description: z.string().max(1000).optional(), targetDate: z.coerce.date().nullable().optional(), status: z.enum(['PLANNED', 'IN_PROGRESS', 'COMPLETED']).optional() });
export const milestonesRouter = Router();

milestonesRouter.get('/projects/:projectId/milestones', requireAuth, asyncHandler(async (req, res) => {
  await assertProjectRole(req.params.projectId, req.user!.id);
  const milestones = await prisma.projectMilestone.findMany({ where: { projectId: req.params.projectId }, orderBy: [{ targetDate: 'asc' }, { createdAt: 'asc' }] });
  res.json({ milestones });
}));

milestonesRouter.post('/projects/:projectId/milestones', requireAuth, validate(createSchema), asyncHandler(async (req, res) => {
  await assertProjectRole(req.params.projectId, req.user!.id, 'MAINTAINER');
  const milestone = await prisma.projectMilestone.create({ data: { ...req.body, projectId: req.params.projectId } });
  emitToProject(req.params.projectId, 'project:milestone', { action: 'created', milestoneId: milestone.id });
  res.status(201).json({ milestone });
}));

milestonesRouter.patch('/milestones/:id', requireAuth, validate(updateSchema), asyncHandler(async (req, res) => {
  const current = await prisma.projectMilestone.findUnique({ where: { id: req.params.id } });
  if (!current) throw new HttpError(404, 'Milestone not found');
  await assertProjectRole(current.projectId, req.user!.id, 'MAINTAINER');
  const milestone = await prisma.projectMilestone.update({ where: { id: current.id }, data: req.body });
  emitToProject(current.projectId, 'project:milestone', { action: 'updated', milestoneId: milestone.id });
  res.json({ milestone });
}));

milestonesRouter.delete('/milestones/:id', requireAuth, asyncHandler(async (req, res) => {
  const current = await prisma.projectMilestone.findUnique({ where: { id: req.params.id } });
  if (!current) throw new HttpError(404, 'Milestone not found');
  await assertProjectRole(current.projectId, req.user!.id, 'MAINTAINER');
  await prisma.projectMilestone.delete({ where: { id: current.id } });
  res.status(204).end();
}));

/** Delivery report separates completed, overdue and upcoming milestones. */
milestonesRouter.get('/projects/:projectId/milestones/report', requireAuth, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const now = new Date();
  const milestones = await prisma.projectMilestone.findMany({
    where: { projectId },
    select: { id: true, name: true, targetDate: true, status: true, createdAt: true, updatedAt: true },
    orderBy: [{ targetDate: 'asc' }, { name: 'asc' }],
  });
  const completed = milestones.filter((item) => item.status === 'COMPLETED');
  const overdue = milestones.filter((item) => item.status !== 'COMPLETED' && item.targetDate && item.targetDate < now);
  const upcoming = milestones.filter((item) => item.status !== 'COMPLETED' && item.targetDate && item.targetDate >= now);
  const undated = milestones.filter((item) => !item.targetDate);
  const daysToTarget = (date: Date) => Math.ceil((date.getTime() - now.getTime()) / 864e5);
  res.json({
    summary: {
      total: milestones.length,
      completed: completed.length,
      overdue: overdue.length,
      upcoming: upcoming.length,
      undated: undated.length,
      completionPercent: milestones.length ? Math.round(completed.length / milestones.length * 100) : 0,
    },
    overdue: overdue.map((item) => ({ ...item, daysOverdue: Math.abs(daysToTarget(item.targetDate!)) })),
    upcoming: upcoming.map((item) => ({ ...item, daysRemaining: daysToTarget(item.targetDate!) })),
    undated,
  });
}));

/** Forecast milestone deadlines into actionable planning windows. */
milestonesRouter.get('/projects/:projectId/milestones/forecast', requireAuth, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const now = new Date();
  const week = new Date(now.getTime() + 7 * 864e5);
  const month = new Date(now.getTime() + 30 * 864e5);
  const milestones = await prisma.projectMilestone.findMany({
    where: { projectId }, select: { id: true, name: true, status: true, targetDate: true },
    orderBy: [{ targetDate: 'asc' }, { name: 'asc' }],
  });
  const active = milestones.filter((item) => item.status !== 'COMPLETED');
  const overdue = active.filter((item) => item.targetDate && item.targetDate < now);
  const dueThisWeek = active.filter((item) => item.targetDate && item.targetDate >= now && item.targetDate <= week);
  const dueThisMonth = active.filter((item) => item.targetDate && item.targetDate > week && item.targetDate <= month);
  const later = active.filter((item) => item.targetDate && item.targetDate > month);
  const undated = active.filter((item) => !item.targetDate);
  res.json({ summary: { total: milestones.length, completed: milestones.length - active.length,
    overdue: overdue.length, dueThisWeek: dueThisWeek.length, dueThisMonth: dueThisMonth.length,
    later: later.length, undated: undated.length },
    overdue, dueThisWeek, dueThisMonth, later, undated });
}));
