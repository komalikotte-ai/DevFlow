import { prisma } from '../lib/prisma';
import { emitToUser } from '../lib/socket';

export async function notify(userId: string, type: string, message: string, link?: string) {
  const n = await prisma.notification.create({ data: { userId, type, message, link } });
  emitToUser(userId, 'notification:new', n);
  return n;
}

/**
 * Notify people explicitly following a task. Callers pass existing recipients
 * so watchers never receive duplicate copies of the same event.
 */
export async function notifyTaskWatchers(
  taskId: string,
  actorId: string,
  type: string,
  message: string,
  link: string,
  excludedUserIds: string[] = [],
) {
  const watchers = await prisma.taskWatcher.findMany({
    where: { taskId, userId: { not: actorId } },
    select: { userId: true },
  });
  const excluded = new Set([actorId, ...excludedUserIds]);
  const recipients = [...new Set(watchers.map((watcher) => watcher.userId))]
    .filter((userId) => !excluded.has(userId));
  await Promise.all(recipients.map((userId) => notify(userId, type, message, link)));
  return recipients.length;
}
