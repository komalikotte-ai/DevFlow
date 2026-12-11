import { describe, expect, it } from 'vitest';
import { evaluateSla } from '../src/services/sla';

describe('evaluateSla', () => {
  it('applies priority-specific response targets and excludes completed tasks', () => {
    const now = new Date('2026-12-11T12:00:00.000Z');
    const policy = { criticalHours: 2, highHours: 8, mediumHours: 24, lowHours: 48 };
    const tasks = [
      { id: 'a', number: 1, title: 'Critical', priority: 'CRITICAL', status: 'TODO', createdAt: new Date('2026-12-11T08:00:00.000Z'), assignee: null },
      { id: 'b', number: 2, title: 'Done', priority: 'HIGH', status: 'DONE', createdAt: new Date('2026-12-10T00:00:00.000Z'), assignee: null },
    ];
    const result = evaluateSla(tasks, policy, now);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ targetHours: 2, breached: true, elapsedHours: 4 });
  });
});
