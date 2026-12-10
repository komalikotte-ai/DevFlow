import { describe, expect, it } from 'vitest';
import { getTaskWatcherRecipients } from '../src/services/taskWatcherRecipients';

describe('task watcher notification recipients', () => {
  it('deduplicates watchers and excludes the actor', () => {
    expect(getTaskWatcherRecipients(['u1', 'u2', 'u1'], 'u1')).toEqual(['u2']);
  });

  it('excludes existing assignee and reporter recipients', () => {
    expect(getTaskWatcherRecipients(['actor', 'assignee', 'reporter', 'watcher'], 'actor', ['assignee', 'reporter']))
      .toEqual(['watcher']);
  });

  it('returns no recipients when all watchers are already covered', () => {
    expect(getTaskWatcherRecipients(['actor', 'assignee'], 'actor', ['assignee'])).toEqual([]);
  });

  it('keeps unrelated watchers and preserves stable order', () => {
    expect(getTaskWatcherRecipients(['w2', 'w1', 'w2', 'w3'], 'actor')).toEqual(['w2', 'w1', 'w3']);
  });
});
