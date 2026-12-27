import crypto from 'node:crypto';
import { Request, Response, NextFunction, RequestHandler } from 'express';
import pool, { isUsingMemoryStore } from '../db.js';
import { isProduction } from '../config.js';

const memoryHits = new Map<string, { count: number; expires: number }>();

/** Counts live in the database, so the limit holds across instances. */
async function hit(key: string, windowStart: number, expires: number): Promise<number> {
  if (isUsingMemoryStore) {
    if (memoryHits.size > 10_000) memoryHits.clear();
    const id = `${key}:${windowStart}`;
    const entry = memoryHits.get(id) ?? { count: 0, expires };
    entry.count += 1;
    memoryHits.set(id, entry);
    return entry.count;
  }
  const { rows } = await pool.query<{ count: number }>(
    `INSERT INTO rate_limits (key, window_start, count, expires_at) VALUES ($1, $2, 1, to_timestamp($3))
     ON CONFLICT (key, window_start) DO UPDATE SET count = rate_limits.count + 1
     RETURNING count`,
    [key, windowStart, expires],
  );
  if (Math.random() < 0.01) {
    pool.query('DELETE FROM rate_limits WHERE expires_at < NOW()').catch(() => {});
  }
  return Number(rows[0].count);
}

export function rateLimit(options: {
  name: string;
  max: number;
  windowSeconds: number;
  /** Defaults to the client address. */
  key?: (req: Request) => string;
}): RequestHandler {
  const { name, max, windowSeconds, key = (req) => req.ip ?? 'unknown' } = options;
  return async (req: Request, res: Response, next: NextFunction) => {
    if (!isProduction && process.env.RATE_LIMITS === 'off') return next();
    const now = Math.floor(Date.now() / 1000);
    const windowStart = now - (now % windowSeconds);
    // Hashed: addresses and usernames are not stored as they are
    const hashed = crypto.createHash('sha256').update(`${name}:${key(req)}`).digest('hex');
    try {
      const count = await hit(hashed, windowStart, windowStart + windowSeconds);
      if (count > max) {
        res.set('Retry-After', String(windowStart + windowSeconds - now));
        res.status(429).json({ error: 'Too many requests. Wait a few minutes and try again.' });
        return;
      }
    } catch (err) {
      // Fail open: a limiter fault must not take the game down
      console.error('Rate limit error:', (err as Error).message);
    }
    next();
  };
}

export const scoreLimit = rateLimit({
  name: 'score',
  max: 30,
  windowSeconds: 600,
  key: (req) => String(req.user?.userId ?? req.ip),
});
