import { describe, expect, it } from 'vitest';

describe('project calendar event ordering', () => {
  it('keeps event date strings sortable as chronological ISO timestamps', () => {
    const events = [{ date: '2026-12-12T00:00:00.000Z' }, { date: '2026-12-10T00:00:00.000Z' }];
    expect([...events].sort((a, b) => Date.parse(a.date) - Date.parse(b.date)).map((event) => event.date))
      .toEqual(['2026-12-10T00:00:00.000Z', '2026-12-12T00:00:00.000Z']);
  });
});
