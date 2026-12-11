import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import morgan from 'morgan';
import { env } from './config/env';
import { apiLimiter } from './middleware/rateLimit';
import { errorHandler, notFound } from './middleware/error';
import { authRouter } from './routes/auth.routes';
import { usersRouter } from './routes/users.routes';
import { projectsRouter } from './routes/projects.routes';
import { tasksRouter } from './routes/tasks.routes';
import { sprintsRouter } from './routes/sprints.routes';
import { notificationsRouter } from './routes/notifications.routes';
import { githubRouter } from './routes/github.routes';
import { dashboardRouter } from './routes/dashboard.routes';
import { taskWatchersRouter } from './routes/taskWatchers.routes';
import { activityRouter } from './routes/activity.routes';
import { notificationPreferencesRouter } from './routes/notificationPreferences.routes';
import { taskTemplatesRouter } from './routes/taskTemplates.routes';
import { searchRouter } from './routes/search.routes';
import { milestonesRouter } from './routes/milestones.routes';
import { savedTaskViewsRouter } from './routes/savedTaskViews.routes';
import { calendarRouter } from './routes/calendar.routes';
import { timeEntriesRouter } from './routes/timeEntries.routes';
import { goalsRouter } from './routes/goals.routes';
import { releasesRouter } from './routes/releases.routes';
import { retrospectivesRouter } from './routes/retrospectives.routes';
import { attachmentsRouter } from './routes/attachments.routes';
import { workloadRouter } from './routes/workload.routes';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors({ origin: env.CLIENT_URL, credentials: true }));
  // keep the raw body: GitHub webhook signatures are computed over the exact bytes
  app.use(express.json({ limit: '1mb', verify: (req, _res, buf) => { (req as any).rawBody = buf; } }));
  if (env.NODE_ENV !== 'test') app.use(morgan('dev'));

  app.get('/api/health', (_req, res) => res.json({ status: 'ok', service: 'devflow-api', time: new Date().toISOString() }));
  app.use('/api', apiLimiter);
  app.use('/api/auth', authRouter);
  app.use('/api/users', usersRouter);
  app.use('/api/projects', projectsRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api', notificationPreferencesRouter);
  app.use('/api/dashboard', dashboardRouter);
  app.use('/api', activityRouter);
  app.use('/api', taskTemplatesRouter);
  app.use('/api', searchRouter);
  app.use('/api', milestonesRouter);
  app.use('/api', savedTaskViewsRouter);
  app.use('/api', calendarRouter);
  app.use('/api', timeEntriesRouter);
  app.use('/api', goalsRouter);
  app.use('/api', releasesRouter);
  app.use('/api', retrospectivesRouter);
  app.use('/api', attachmentsRouter);
  app.use('/api', workloadRouter);
  app.use('/api', taskWatchersRouter);
  app.use('/api', tasksRouter);
  app.use('/api', sprintsRouter);
  app.use('/api', githubRouter);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
