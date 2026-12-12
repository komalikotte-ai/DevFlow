export type TaskStatusEvent = {
  status: string;
  changedAt: Date;
  task: { id: string; number: number; title: string; createdAt: Date };
};

export function buildTaskFlowReport(events: TaskStatusEvent[], from: Date, to: Date) {
  const byStatus = new Map<string, number>();
  const byDay = new Map<string, { date: string; transitions: number; completed: number }>();
  const firstCompletion = new Map<string, TaskStatusEvent>();

  for (const event of events) {
    byStatus.set(event.status, (byStatus.get(event.status) ?? 0) + 1);
    const date = event.changedAt.toISOString().slice(0, 10);
    const daily = byDay.get(date) ?? { date, transitions: 0, completed: 0 };
    daily.transitions += 1;
    byDay.set(date, daily);

    if (event.status === 'DONE') {
      const previous = firstCompletion.get(event.task.id);
      if (!previous || event.changedAt < previous.changedAt) firstCompletion.set(event.task.id, event);
    }
  }

  // Throughput counts each task once, on its first recorded completion date.
  for (const event of firstCompletion.values()) {
    const date = event.changedAt.toISOString().slice(0, 10);
    const daily = byDay.get(date) ?? { date, transitions: 0, completed: 0 };
    daily.completed += 1;
    byDay.set(date, daily);
  }

  const cycleTimesHours = [...firstCompletion.values()]
    .map((event) => Math.max(0, (event.changedAt.getTime() - event.task.createdAt.getTime()) / 3_600_000));
  const averageCycleTimeHours = cycleTimesHours.length
    ? Math.round(cycleTimesHours.reduce((sum, value) => sum + value, 0) / cycleTimesHours.length * 10) / 10
    : null;

  return {
    window: { from: from.toISOString(), to: to.toISOString() },
    summary: {
      transitions: events.length,
      completedTasks: firstCompletion.size,
      averageCycleTimeHours,
    },
    byStatus: [...byStatus.entries()].map(([status, count]) => ({ status, count })).sort((a, b) => a.status.localeCompare(b.status)),
    byDay: [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date)),
  };
}
