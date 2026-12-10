export function getTaskWatcherRecipients(watcherIds: string[], actorId: string, excludedUserIds: string[] = []) {
  const excluded = new Set([actorId, ...excludedUserIds]);
  return [...new Set(watcherIds)].filter((userId) => !excluded.has(userId));
}
