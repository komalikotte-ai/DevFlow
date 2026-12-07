import type { RequestHandler } from 'express';
import { redis } from '../lib/redis';
import { HttpError } from '../utils/httpError';

/** Fixed-window limiter backed by Redis, with an in-memory fallback when Redis is down. */
export function rateLimit(opts: { prefix: string; windowSec: number; max: number }): RequestHandler {
  const mem = new Map<string, { n: number; reset: number }>();
  return async (req, res, next) => {
    const key = `rl:${opts.prefix}:${req.ip}`;
    let count = 0;
    try {
      if (redis.status !== 'ready') throw new Error('redis unavailable');
      count = await redis.incr(key);
      if (count === 1) await redis.expire(key, opts.windowSec);
    } catch {
      const now = Date.now();
      const entry = mem.get(key);
      if (!entry || entry.reset < now) {
        mem.set(key, { n: 1, reset: now + opts.windowSec * 1000 });
        count = 1;
      } else {
        entry.n += 1;
        count = entry.n;
      }
    }
    res.setHeader('X-RateLimit-Limit', opts.max);
    res.setHeader('X-RateLimit-Remaining', Math.max(0, opts.max - count));
    if (count > opts.max) return next(new HttpError(429, 'Too many requests, please try again later'));
    next();
  };
}

export const apiLimiter = rateLimit({ prefix: 'api', windowSec: 15 * 60, max: 600 });
export const authLimiter = rateLimit({ prefix: 'auth', windowSec: 15 * 60, max: 30 });
