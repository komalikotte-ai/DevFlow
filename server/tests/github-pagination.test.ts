import { describe, expect, it } from 'vitest';
import { githubPagePath } from '../src/services/github';

describe('GitHub pagination URL builder', () => {
  it('adds page and per_page to a path without a query', () => {
    expect(githubPagePath('/repos/acme/app/commits', 2)).toBe('/repos/acme/app/commits?per_page=100&page=2');
  });
  it('preserves existing filters while replacing pagination values', () => {
    expect(githubPagePath('/repos/acme/app/pulls?state=all&per_page=30', 3, 50))
      .toBe('/repos/acme/app/pulls?state=all&per_page=50&page=3');
  });
});
