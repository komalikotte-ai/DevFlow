import { describe, expect, it } from 'vitest';
import { taskLabelsSchema, taskListQuerySchema } from '../src/routes/tasks.routes';

describe('task labels', () => {
  it('normalises case and whitespace and removes duplicates', () => {
    expect(taskLabelsSchema.parse([' Bug ', 'frontend', 'bug', 'FRONTEND'])).toEqual(['bug', 'frontend']);
  });

  it('allows an empty label collection', () => {
    expect(taskLabelsSchema.parse([])).toEqual([]);
  });

  it('rejects blank labels', () => {
    expect(taskLabelsSchema.safeParse(['   ']).success).toBe(false);
  });

  it('rejects labels longer than 30 characters', () => {
    expect(taskLabelsSchema.safeParse(['a'.repeat(31)]).success).toBe(false);
  });

  it('rejects more than ten labels', () => {
    expect(taskLabelsSchema.safeParse(Array.from({ length: 11 }, (_, i) => `label-${i}`)).success).toBe(false);
  });

  it('validates a single-label task filter', () => {
    expect(taskListQuerySchema.parse({ label: ' Bug ' }).label).toBe('Bug');
    expect(taskListQuerySchema.safeParse({ label: '' }).success).toBe(false);
  });
});
