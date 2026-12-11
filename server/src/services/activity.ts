import { prisma } from '../lib/prisma';

export type ActivityInput = {
  projectId: string;
  actorId?: string | null;
  entityType: 'TASK' | 'SPRINT' | 'PROJECT' | 'GITHUB';
  entityId: string;
  action: string;
  summary: string;
  metadata?: Record<string, unknown>;
};

export async function recordActivity(input: ActivityInput) {
  return prisma.activityEvent.create({
    data: {
      ...input,
      actorId: input.actorId ?? null,
      metadata: input.metadata as any,
    },
  });
}
