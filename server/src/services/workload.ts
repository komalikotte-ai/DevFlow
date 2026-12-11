type TaskLike = { assigneeId: string | null; status: string; points: number | null; dueDate: Date | null };
type MemberLike = { userId: string; user: { id: string; name: string } };

export function buildWorkload(members: MemberLike[], tasks: TaskLike[], now = new Date()) {
  const rows = members.map((member) => {
    const assigned = tasks.filter((task) => task.assigneeId === member.userId);
    const open = assigned.filter((task) => task.status !== 'DONE');
    return {
      user: member.user,
      totalTasks: assigned.length,
      openTasks: open.length,
      completedTasks: assigned.length - open.length,
      openPoints: open.reduce((sum, task) => sum + (task.points ?? 0), 0),
      overdueTasks: open.filter((task) => task.dueDate && task.dueDate < now).length,
    };
  });
  const unassigned = tasks.filter((task) => !task.assigneeId);
  rows.sort((a, b) => b.openPoints - a.openPoints || b.openTasks - a.openTasks || a.user.name.localeCompare(b.user.name));
  return {
    members: rows,
    unassigned: { totalTasks: unassigned.length, openTasks: unassigned.filter((task) => task.status !== 'DONE').length },
    totals: { tasks: tasks.length, openTasks: tasks.filter((task) => task.status !== 'DONE').length, overdueTasks: tasks.filter((task) => task.status !== 'DONE' && task.dueDate && task.dueDate < now).length },
  };
}
