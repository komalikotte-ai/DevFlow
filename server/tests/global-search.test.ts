import { describe, expect, it } from 'vitest';
import { z } from 'zod';
const querySchema = z.object({ q: z.string().trim().min(2).max(100), limit: z.coerce.number().int().min(1).max(20).default(8) });
describe('global search query validation', () => {
  it('trims query and applies bounded result limit', () => {
    expect(querySchema.parse({ q: '  task  ' })).toEqual({ q: 'task', limit: 8 });
  });
  it('rejects one-character and oversized searches', () => {
    expect(querySchema.safeParse({ q: 'x' }).success).toBe(false);
    expect(querySchema.safeParse({ q: 'a'.repeat(101) }).success).toBe(false);
  });
});
