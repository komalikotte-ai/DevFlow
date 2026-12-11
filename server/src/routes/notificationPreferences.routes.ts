import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';

const preferenceSchema = z.object({
  taskUpdates: z.boolean().optional(),
  comments: z.boolean().optional(),
  assignments: z.boolean().optional(),
  codeReviews: z.boolean().optional(),
  githubActivity: z.boolean().optional(),
}).refine((value) => Object.keys(value).length > 0, 'At least one preference is required');

export const notificationPreferencesRouter = Router();

notificationPreferencesRouter.get('/notifications/preferences', requireAuth, asyncHandler(async (req, res) => {
  const preferences = await prisma.notificationPreference.upsert({
    where: { userId: req.user!.id },
    create: { userId: req.user!.id },
    update: {},
  });
  res.json({ preferences });
}));

notificationPreferencesRouter.patch('/notifications/preferences', requireAuth, validate(preferenceSchema), asyncHandler(async (req, res) => {
  const preferences = await prisma.notificationPreference.upsert({
    where: { userId: req.user!.id },
    create: { userId: req.user!.id, ...req.body },
    update: req.body,
  });
  res.json({ preferences });
}));
