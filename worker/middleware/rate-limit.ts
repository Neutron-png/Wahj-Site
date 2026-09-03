import type { Context, Next } from 'hono';
import type { AppEnv } from '../env';
import { Errors } from '../lib/errors';

type Bucket = { count: number; resetAt: number };

// Per-isolate in-memory sliding window. For a ~10 person internal tool this is
// effective; it is also belt-and-braces with Cloudflare's edge-level protections.
// Documented limitation: counters are not shared across isolates/PoPs.
const buckets = new Map<string, Bucket>();

export function rateLimit(opts: { windowMs: number; max: number; key: (c: Context<AppEnv>) => string }) {
  return async (c: Context<AppEnv>, next: Next) => {
    if (buckets.size > 10_000) {
      // crude memory guard
      const now = Date.now();
      for (const [k, v] of buckets) if (v.resetAt < now) buckets.delete(k);
    }
    const key = `${opts.key(c)}`;
    const now = Date.now();
    const bucket = buckets.get(key);
    if (!bucket || bucket.resetAt < now) {
      buckets.set(key, { count: 1, resetAt: now + opts.windowMs });
      return next();
    }
    bucket.count += 1;
    if (bucket.count > opts.max) throw Errors.tooMany();
    await next();
  };
}

export const ipKey = (c: Context<AppEnv>) => c.req.header('CF-Connecting-IP') ?? 'local';
export const authKey = (c: Context<AppEnv>) => c.get('auth')?.userId ?? ipKey(c);
export const strictLimit = rateLimit({ windowMs: 60_000, max: 20, key: ipKey });
export const writeLimit = rateLimit({ windowMs: 60_000, max: 120, key: authKey });
