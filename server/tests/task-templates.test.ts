import { describe, expect, it } from 'vitest';
import { z } from 'zod';

const templateSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().max(5000).default(''),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).default('MEDIUM'),
  points: z.number().int().min(0).max(100).nullable().optional(),
  labels: z.array(z.string().trim().min(1).max(30)).max(10).default([]).transform((v) => [...new Set(v.map((x) => x.toLowerCase()))]),
});

describe('task template validation contract', () => {
  it('normalizes labels and applies defaults', () => {
    expect(templateSchema.parse({ name: ' Bug triage ', labels: [' BUG ', 'bug'] })).toMatchObject({
      name: 'Bug triage', description: '', priority: 'MEDIUM', labels: ['bug'],
    });
  });
  it('rejects excessive points and labels', () => {
    expect(templateSchema.safeParse({ name: 'Planning', points: 101 }).success).toBe(false);
    expect(templateSchema.safeParse({ name: 'Planning', labels: Array(11).fill('tag') }).success).toBe(false);
  });
});
