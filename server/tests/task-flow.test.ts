import { describe, expect, it } from 'vitest';
import { buildTaskFlowReport } from '../src/services/taskFlow';

describe('buildTaskFlowReport', () => {
  it('counts a task once on its first completion day while retaining every transition', () => {
    const from = new Date('2026-12-01T00:00:00.000Z');
    const to = new Date('2026-12-31T23:59:59.999Z');
    const createdAt = new Date('2026-12-01T00:00:00.000Z');
    const events = [
      { status: 'TODO', changedAt: new Date('2026-12-02T00:00:00Z'), task: { id: 'a', number: 1, title: 'A', createdAt } },
      { status: 'IN_PROGRESS', changedAt: new Date('2026-12-03T00:00:00Z'), task: { id: 'a', number: 1, title: 'A', createdAt } },
      { status: 'DONE', changedAt: new Date('2026-12-05T00:00:00Z'), task: { id: 'a', number: 1, title: 'A', createdAt } },
      { status: 'DONE', changedAt: new Date('2026-12-06T00:00:00Z'), task: { id: 'a', number: 1, title: 'A', createdAt } },
      { status: 'DONE', changedAt: new Date('2026-12-07T12:00:00Z'), task: { id: 'b', number: 2, title: 'B', createdAt: new Date('2026-12-05T12:00:00Z') } },
    ];
    const result = buildTaskFlowReport(events, from, to);
    expect(result.summary).toEqual({ transitions: 5, completedTasks: 2, averageCycleTimeHours: 72 });
    expect(result.byStatus).toEqual([
      { status: 'DONE', count: 3 },
      { status: 'IN_PROGRESS', count: 1 },
      { status: 'TODO', count: 1 },
    ]);
    expect(result.byDay).toHaveLength(5);
    expect(result.byDay.find((day) => day.date === '2026-12-05')).toMatchObject({ transitions: 1, completed: 1 });
    expect(result.byDay.find((day) => day.date === '2026-12-06')).toMatchObject({ transitions: 1, completed: 0 });
    expect(result.byDay.find((day) => day.date === '2026-12-07')).toMatchObject({ transitions: 1, completed: 1 });
  });

  it('uses the earliest completion event even when input events are unordered', () => {
    const createdAt = new Date('2026-12-01T00:00:00Z');
    const from = new Date('2026-12-01T00:00:00Z');
    const to = new Date('2026-12-10T23:59:59Z');
    const result = buildTaskFlowReport([
      { status: 'DONE', changedAt: new Date('2026-12-08T00:00:00Z'), task: { id: 'a', number: 1, title: 'A', createdAt } },
      { status: 'DONE', changedAt: new Date('2026-12-04T00:00:00Z'), task: { id: 'a', number: 1, title: 'A', createdAt } },
    ], from, to);
    expect(result.summary.completedTasks).toBe(1);
    expect(result.byDay.find((day) => day.date === '2026-12-04')?.completed).toBe(1);
    expect(result.byDay.find((day) => day.date === '2026-12-08')?.completed).toBe(0);
  });

  it('returns a null average when no task reached DONE', () => {
    const from = new Date('2026-12-01T00:00:00Z');
    const to = new Date('2026-12-02T00:00:00Z');
    const result = buildTaskFlowReport([
      { status: 'TODO', changedAt: from, task: { id: 'a', number: 1, title: 'A', createdAt: from } },
    ], from, to);
    expect(result.summary).toMatchObject({ transitions: 1, completedTasks: 0, averageCycleTimeHours: null });
  });
});
