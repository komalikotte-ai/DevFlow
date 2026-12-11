import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { assertProjectRole } from '../services/access';
import { toCsv } from '../services/csv';

const querySchema = z.object({ dataset: z.enum(['tasks','time-entries','milestones','releases','risks','documents','activity']) });
export const exportsRouter = Router();

exportsRouter.get('/projects/:projectId/exports.csv', requireAuth, validate(querySchema, 'query'), asyncHandler(async (req,res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const { dataset } = querySchema.parse(req.query);
  let csv = '';
  const project = await prisma.project.findUniqueOrThrow({ where: { id: projectId }, select: { key: true } });
  if (dataset === 'tasks') {
    const rows = await prisma.task.findMany({ where: { projectId }, include: { assignee: { select: { name: true } }, reporter: { select: { name: true } }, sprint: { select: { name: true } } }, orderBy: { number: 'asc' } });
    csv = toCsv(['key','title','status','priority','labels','points','assignee','reporter','sprint','dueDate','createdAt','updatedAt'], rows.map(t => [`${project.key}-${t.number}`,t.title,t.status,t.priority,t.labels.join('|'),t.points,t.assignee?.name,t.reporter.name,t.sprint?.name,t.dueDate,t.createdAt,t.updatedAt]));
  } else if (dataset === 'time-entries') {
    const rows = await prisma.timeEntry.findMany({ where: { task: { projectId } }, include: { task: { select: { number: true, title: true } }, user: { select: { name: true } } }, orderBy: { startedAt: 'asc' } });
    csv = toCsv(['taskNumber','taskTitle','user','durationMinutes','description','startedAt'], rows.map(t => [t.task.number,t.task.title,t.user.name,t.durationMinutes,t.description,t.startedAt]));
  } else if (dataset === 'milestones') {
    const rows = await prisma.projectMilestone.findMany({ where: { projectId }, orderBy: { targetDate: 'asc' } });
    csv = toCsv(['name','description','status','targetDate','createdAt','updatedAt'], rows.map(m => [m.name,m.description,m.status,m.targetDate,m.createdAt,m.updatedAt]));
  } else if (dataset === 'releases') {
    const rows = await prisma.projectRelease.findMany({ where: { projectId }, orderBy: { targetDate: 'asc' } });
    csv = toCsv(['name','version','description','status','targetDate','releasedAt'], rows.map(r => [r.name,r.version,r.description,r.status,r.targetDate,r.releasedAt]));
  } else if (dataset === 'documents') {
    const rows = await prisma.projectDocument.findMany({ where: { projectId }, include: { author: { select: { name: true } } }, orderBy: { updatedAt: 'asc' } });
    csv = toCsv(['title','content','author','createdAt','updatedAt'], rows.map(d => [d.title,d.content,d.author.name,d.createdAt,d.updatedAt]));
  } else if (dataset === 'activity') {
    const rows = await prisma.activityEvent.findMany({ where: { projectId }, include: { actor: { select: { name: true } } }, orderBy: { createdAt: 'asc' } });
    csv = toCsv(['entityType','entityId','action','summary','actor','createdAt'], rows.map(e => [e.entityType,e.entityId,e.action,e.summary,e.actor?.name ?? 'System',e.createdAt]));
  } else {
    const rows = await prisma.projectRisk.findMany({ where: { projectId }, include: { reporter: { select: { name: true } } }, orderBy: { createdAt: 'asc' } });
    csv = toCsv(['title','description','mitigation','likelihood','impact','status','reviewDate','reporter'], rows.map(r => [r.title,r.description,r.mitigation,r.likelihood,r.impact,r.status,r.reviewDate,r.reporter.name]));
  }
  const safeProject = projectId.replace(/[^a-zA-Z0-9_-]/g, '');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="devflow-${safeProject}-${dataset}.csv"`);
  res.send('\uFEFF' + csv);
}));

/** Let clients show export availability and data volume before starting a download. */
exportsRouter.get('/projects/:projectId/exports/catalog', requireAuth, asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  await assertProjectRole(projectId, req.user!.id);
  const [tasks, timeEntries, milestones, releases, risks, documents, activity] = await Promise.all([
    prisma.task.count({ where: { projectId } }),
    prisma.timeEntry.count({ where: { task: { projectId } } }),
    prisma.projectMilestone.count({ where: { projectId } }),
    prisma.projectRelease.count({ where: { projectId } }),
    prisma.projectRisk.count({ where: { projectId } }),
    prisma.projectDocument.count({ where: { projectId } }),
    prisma.activityEvent.count({ where: { projectId } }),
  ]);
  const datasets = [
    { key: 'tasks', rows: tasks }, { key: 'time-entries', rows: timeEntries },
    { key: 'milestones', rows: milestones }, { key: 'releases', rows: releases },
    { key: 'risks', rows: risks }, { key: 'documents', rows: documents }, { key: 'activity', rows: activity },
  ];
  res.json({ datasets, totalRows: datasets.reduce((sum, item) => sum + item.rows, 0),
    emptyDatasets: datasets.filter((item) => item.rows === 0).map((item) => item.key) });
}));
