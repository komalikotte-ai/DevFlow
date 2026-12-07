import type { Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { env } from '../config/env';
import { prisma } from './prisma';
import { verifyToken } from '../utils/jwt';

let io: Server | null = null;

export function initSocket(server: HttpServer) {
  io = new Server(server, { cors: { origin: env.CLIENT_URL, credentials: true } });

  io.use((socket, next) => {
    try {
      const payload = verifyToken(String(socket.handshake.auth?.token ?? ''));
      socket.data.userId = payload.sub;
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', async (socket) => {
    const userId: string = socket.data.userId;
    socket.join(`user:${userId}`);
    const memberships = await prisma.projectMember.findMany({ where: { userId }, select: { projectId: true } });
    memberships.forEach((m) => socket.join(`project:${m.projectId}`));

    socket.on('project:join', async (projectId: string) => {
      const m = await prisma.projectMember.findUnique({ where: { projectId_userId: { projectId, userId } } });
      if (m) socket.join(`project:${projectId}`);
    });
  });
  return io;
}

export const emitToUser = (userId: string, event: string, data: unknown) => io?.to(`user:${userId}`).emit(event, data);
export const emitToProject = (projectId: string, event: string, data: unknown) => io?.to(`project:${projectId}`).emit(event, data);
