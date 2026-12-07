import type { ProjectRole } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { HttpError } from '../utils/httpError';

const rank: Record<ProjectRole, number> = { VIEWER: 0, DEVELOPER: 1, MAINTAINER: 2, OWNER: 3 };

export async function assertProjectRole(projectId: string, userId: string, min: ProjectRole = 'VIEWER') {
  const member = await prisma.projectMember.findUnique({ where: { projectId_userId: { projectId, userId } } });
  if (!member) throw new HttpError(403, 'You are not a member of this project');
  if (rank[member.role] < rank[min]) throw new HttpError(403, 'Insufficient permissions');
  return member;
}
