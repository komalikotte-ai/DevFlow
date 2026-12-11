type SlaTask = { id: string; number: number; title: string; priority: string; status: string; createdAt: Date; assignee: { id: string; name: string } | null };
type Policy = { criticalHours: number; highHours: number; mediumHours: number; lowHours: number };
const hoursFor = (priority: string, policy: Policy) => priority === 'CRITICAL' ? policy.criticalHours : priority === 'HIGH' ? policy.highHours : priority === 'LOW' ? policy.lowHours : policy.mediumHours;
export function evaluateSla(tasks: SlaTask[], policy: Policy, now = new Date()) {
  return tasks.filter(task => task.status !== 'DONE').map(task => {
    const elapsedHours = Math.max(0, (now.getTime() - task.createdAt.getTime()) / 3_600_000);
    const targetHours = hoursFor(task.priority, policy);
    return { ...task, elapsedHours: Math.round(elapsedHours * 10) / 10, targetHours, breached: elapsedHours > targetHours };
  }).sort((a,b) => Number(b.breached) - Number(a.breached) || b.elapsedHours - a.elapsedHours);
}
