import { describe, expect, it } from 'vitest';
import { buildWorkload } from '../src/services/workload';

describe('buildWorkload', () => {
  it('separates unassigned tasks and counts overdue open work only', () => {
    const now = new Date('2026-12-11T00:00:00.000Z');
    const members = [{ userId: 'u1', user: { id: 'u1', name: 'Ada' } }];
    const tasks = [
      { assigneeId: 'u1', status: 'TODO', points: 5, dueDate: new Date('2026-12-10T00:00:00.000Z') },
      { assigneeId: 'u1', status: 'DONE', points: 3, dueDate: new Date('2026-12-09T00:00:00.000Z') },
      { assigneeId: null, status: 'TODO', points: 2, dueDate: null },
    ];
    const result = buildWorkload(members, tasks, now);
    expect(result.members[0]).toMatchObject({ totalTasks: 2, openTasks: 1, completedTasks: 1, openPoints: 5, overdueTasks: 1 });
    expect(result.unassigned).toEqual({ totalTasks: 1, openTasks: 1 });
    expect(result.totals).toMatchObject({ tasks: 3, openTasks: 2, overdueTasks: 1 });
  });
});
