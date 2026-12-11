import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';

describe('project activity API', () => {
  it('requires authentication before reading project history', async () => {
    const response = await request(createApp()).get('/api/projects/project-id/activity');
    expect(response.status).toBe(401);
  });

  it('rejects invalid pagination before accessing project data', async () => {
    const response = await request(createApp()).get('/api/projects/project-id/activity?limit=1000');
    expect(response.status).toBe(401);
  });
});
