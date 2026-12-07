import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { signToken, verifyToken } from '../src/utils/jwt';
import { registerSchema, loginSchema } from '../src/routes/auth.routes';
import { verifySignature } from '../src/services/github';
import crypto from 'crypto';

const app = createApp();

describe('health & routing', () => {
  it('GET /api/health returns ok', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });
  it('sets security headers via helmet', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });
  it('returns 404 JSON for unknown routes', async () => {
    const res = await request(app).get('/api/nope');
    expect(res.status).toBe(404);
  });
});

describe('authentication guard', () => {
  it('rejects unauthenticated access to projects', async () => {
    const res = await request(app).get('/api/projects');
    expect(res.status).toBe(401);
  });
  it('rejects an invalid token', async () => {
    const res = await request(app).get('/api/dashboard').set('Authorization', 'Bearer not-a-token');
    expect(res.status).toBe(401);
  });
});

describe('request validation', () => {
  it('rejects registration with a weak password before touching the database', async () => {
    const res = await request(app).post('/api/auth/register').send({ name: 'Test', email: 'a@b.com', password: 'short' });
    expect(res.status).toBe(400);
    expect(res.body.details.password).toBeDefined();
  });
  it('rejects malformed login payloads', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'nope' });
    expect(res.status).toBe(400);
  });
  it('zod schemas normalise email', () => {
    expect(registerSchema.parse({ name: 'Ann', email: ' ANN@Example.com ', password: 'longenough1' }).email).toBe('ann@example.com');
    expect(loginSchema.safeParse({ email: 'x@y.com', password: '' }).success).toBe(false);
  });
});

describe('jwt utils', () => {
  it('round-trips a payload', () => {
    const token = signToken({ sub: 'user-1', role: 'USER' });
    expect(verifyToken(token)).toMatchObject({ sub: 'user-1', role: 'USER' });
  });
});

describe('github webhook signature', () => {
  const body = Buffer.from('{"hello":"world"}');
  const sig = 'sha256=' + crypto.createHmac('sha256', 's3cret').update(body).digest('hex');
  it('accepts a valid signature', () => expect(verifySignature('s3cret', body, sig)).toBe(true));
  it('rejects a tampered signature', () => expect(verifySignature('other', body, sig)).toBe(false));
  it('rejects missing signature', () => expect(verifySignature('s3cret', body, undefined)).toBe(false));
});
