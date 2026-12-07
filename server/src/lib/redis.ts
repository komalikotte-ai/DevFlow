import Redis from 'ioredis';
import { env } from '../config/env';

export const redis = new Redis(env.REDIS_URL, {
  lazyConnect: true,
  maxRetriesPerRequest: 1,
  enableOfflineQueue: false,
  retryStrategy: (times) => Math.min(times * 500, 5000),
});
redis.on('error', () => { /* Redis is optional: cache and rate limiting degrade gracefully */ });

export async function connectRedis() {
  try {
    await redis.connect();
    console.log('Redis connected');
  } catch {
    console.warn('Redis unavailable – using in-memory fallbacks');
  }
}

const ready = () => redis.status === 'ready';

export async function cacheGet<T>(key: string): Promise<T | null> {
  if (!ready()) return null;
  try {
    const v = await redis.get(key);
    return v ? (JSON.parse(v) as T) : null;
  } catch { return null; }
}
export async function cacheSet(key: string, value: unknown, ttlSec: number) {
  if (!ready()) return;
  try { await redis.set(key, JSON.stringify(value), 'EX', ttlSec); } catch { /* ignore */ }
}
export async function cacheDel(...keys: string[]) {
  if (!ready() || keys.length === 0) return;
  try { await redis.del(...keys); } catch { /* ignore */ }
}
