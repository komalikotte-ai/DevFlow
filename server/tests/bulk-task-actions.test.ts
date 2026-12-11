import { describe, expect, it } from 'vitest';
import { z } from 'zod';
const schema = z.object({
  taskIds: z.array(z.string().min(1).max(64)).min(1).max(50),
  status: z.enum(['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE']).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
  assigneeId: z.string().nullable().optional(),
  sprintId: z.string().nullable().optional(),
}).refine((value) => ['status', 'priority', 'assigneeId', 'sprintId'].some((key) => key in value));
describe('bulk task update contract', () => {
  it('requires one to fifty tasks and at least one update field', () => {
    expect(schema.safeParse({ taskIds: ['t1'], status: 'DONE' }).success).toBe(true);
    expect(schema.safeParse({ taskIds: [], status: 'DONE' }).success).toBe(false);
    expect(schema.safeParse({ taskIds: ['t1'] }).success).toBe(false);
    expect(schema.safeParse({ taskIds: Array(51).fill('t'), status: 'DONE' }).success).toBe(false);
  });
});
