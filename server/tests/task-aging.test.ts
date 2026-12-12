import { describe, expect, it } from 'vitest';
import { buildTaskAgingPageInfo, buildTaskAgingReport } from '../src/services/taskAging';

describe('buildTaskAgingPageInfo', () => {
  it('reports when the bounded result set omits matching tasks', () => {
    expect(buildTaskAgingPageInfo(240, 100, 100)).toEqual({
      total: 240, returned: 100, limit: 100, hasMore: true,
    });
  });

  it('marks a complete result set when all matching tasks are returned', () => {
    expect(buildTaskAgingPageInfo(2, 2, 100)).toEqual({
      total: 2, returned: 2, limit: 100, hasMore: false,
    });
  });
});

describe('buildTaskAgingReport', () => {
  const now = new Date('2026-12-11T12:00:00.000Z');
  it('flags stale, overdue and unassigned work while grouping by status and assignee', () => {
    const result = buildTaskAgingReport([
      { id: '1', number: 1, title: 'Old task', status: 'TODO', priority: 'HIGH',
        createdAt: new Date('2026-12-01T12:00:00Z'), updatedAt: new Date('2026-12-01T12:00:00Z'),
        dueDate: new Date('2026-12-10T12:00:00Z'), assignee: { id: 'u1', name: 'Ada' } },
      { id: '2', number: 2, title: 'Fresh task', status: 'IN_PROGRESS', priority: 'LOW',
        createdAt: new Date('2026-12-10T12:00:00Z'), updatedAt: new Date('2026-12-11T10:00:00Z'),
        dueDate: null, assignee: null },
    ], { staleDays: 7, now });
    expect(result.summary).toEqual({ total: 2, stale: 1, overdue: 1, unassigned: 1, staleDays: 7 });
    expect(result.byStatus).toEqual([
      { status: 'IN_PROGRESS', total: 1, stale: 0, overdue: 0 },
      { status: 'TODO', total: 1, stale: 1, overdue: 1 },
    ]);
    expect(result.byAssignee[0]).toMatchObject({ assignee: { id: 'u1' }, total: 1, stale: 1, overdue: 1 });
    expect(result.tasks[0]).toMatchObject({ id: '1', ageDays: 10, inactiveDays: 10, stale: true, overdue: true });
  });

  it('treats a task exactly on the stale threshold as stale and clamps future dates to zero', () => {
    const result = buildTaskAgingReport([{
      id: '3', number: 3, title: 'Boundary', status: 'TODO', priority: 'MEDIUM',
      createdAt: new Date('2026-12-12T12:00:00Z'), updatedAt: new Date('2026-12-04T12:00:00Z'),
      dueDate: null, assignee: null,
    }], { staleDays: 7, now });
    expect(result.tasks[0]).toMatchObject({ ageDays: 0, inactiveDays: 7, stale: true, overdue: false });
  });
});
