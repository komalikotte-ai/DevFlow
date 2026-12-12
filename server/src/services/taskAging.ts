export type AgingTask = {
  id: string;
  number: number;
  title: string;
  status: string;
  priority: string;
  createdAt: Date;
  updatedAt: Date;
  dueDate: Date | null;
  assignee: { id: string; name: string } | null;
};

export type TaskAgingOptions = { staleDays: number; now?: Date };

export function buildTaskAgingPageInfo(total: number, returned: number, limit: number) {
  return {
    total,
    returned,
    limit,
    hasMore: returned < total,
  };
}

export function buildTaskAgingReport(tasks: AgingTask[], options: TaskAgingOptions) {
  const now = options.now ?? new Date();
  const staleBefore = options.staleDays * 86_400_000;
  const items = tasks.map((task) => {
    const ageDays = Math.max(0, Math.floor((now.getTime() - task.createdAt.getTime()) / 86_400_000));
    const inactiveDays = Math.max(0, Math.floor((now.getTime() - task.updatedAt.getTime()) / 86_400_000));
    const overdue = task.dueDate !== null && task.dueDate.getTime() < now.getTime();
    return { ...task, ageDays, inactiveDays, overdue, stale: now.getTime() - task.updatedAt.getTime() >= staleBefore };
  });

  const byStatus = new Map<string, { status: string; total: number; stale: number; overdue: number }>();
  const byAssignee = new Map<string, { assignee: AgingTask['assignee']; total: number; stale: number; overdue: number }>();
  for (const task of items) {
    const status = byStatus.get(task.status) ?? { status: task.status, total: 0, stale: 0, overdue: 0 };
    status.total += 1;
    if (task.stale) status.stale += 1;
    if (task.overdue) status.overdue += 1;
    byStatus.set(task.status, status);

    const key = task.assignee?.id ?? 'unassigned';
    const assignee = byAssignee.get(key) ?? { assignee: task.assignee, total: 0, stale: 0, overdue: 0 };
    assignee.total += 1;
    if (task.stale) assignee.stale += 1;
    if (task.overdue) assignee.overdue += 1;
    byAssignee.set(key, assignee);
  }

  return {
    summary: {
      total: items.length,
      stale: items.filter((task) => task.stale).length,
      overdue: items.filter((task) => task.overdue).length,
      unassigned: items.filter((task) => task.assignee === null).length,
      staleDays: options.staleDays,
    },
    byStatus: [...byStatus.values()].sort((a, b) => a.status.localeCompare(b.status)),
    byAssignee: [...byAssignee.values()].sort((a, b) => b.stale - a.stale || b.overdue - a.overdue),
    tasks: items.sort((a, b) => Number(b.stale) - Number(a.stale) || b.inactiveDays - a.inactiveDays),
  };
}
