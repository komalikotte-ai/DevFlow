import { describe, expect, it } from 'vitest';
import { z } from 'zod';
const filters = z.object({
  status: z.enum(['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE']).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
  assigneeId: z.string().max(64).optional(),
  label: z.string().trim().min(1).max(30).optional(),
  backlog: z.boolean().optional(),
  boardFilter: z.enum(['all', 'active', 'backlog']).optional(),
});
const create = z.object({ name: z.string().trim().min(2).max(50), filters });
describe('saved task view validation', () => {
  it('accepts a named Kanban filter', () => {
    expect(create.safeParse({ name: '  Backlog  ', filters: { boardFilter: 'backlog' } }).success).toBe(true);
  });
  it('rejects empty names and invalid status filters', () => {
    expect(create.safeParse({ name: 'x', filters: { status: 'BLOCKED' } }).success).toBe(false);
  });
});
