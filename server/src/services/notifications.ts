import { prisma } from '../lib/prisma';
import { emitToUser } from '../lib/socket';

export async function notify(userId: string, type: string, message: string, link?: string) {
  const n = await prisma.notification.create({ data: { userId, type, message, link } });
  emitToUser(userId, 'notification:new', n);
  return n;
}
