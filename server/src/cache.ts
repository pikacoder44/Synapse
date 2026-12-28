import type { Response } from 'express';
import { redis, redisKey, logRedisError } from './redis.js';
import { hiddenPlayersTag } from './privacy.js';

/**
 * Shared caching for the public leaderboards only: answers that are the same for everyone who asks.
 * Never pass anything that depends on who is asking.
 */
export const BOARDS = ['scale', 'color', 'reaction'] as const;
export type Board = (typeof BOARDS)[number];

/** How long a stored board can outlive a change whose invalidation never reached Redis. */
export const BOARD_TTL_SECONDS = 60;
/** Upstash rejects large requests; a board full of inline pictures is read from the database instead. */
const MAX_CACHED_CHARS = 900_000;

const generationKey = (board: Board) => redisKey(`board:${board}:generation`);

/**
 * The board's rows, from Redis when possible. `variant` must name every parameter that changes them.
 * The generation is read before the database, so rows loaded before a change are stored under the
 * old generation and never served after it. Without Redis, or when it fails, this is just `load()`.
 * The key also carries who is hidden, read from the database each time: hiding a player needs no
 * invalidation, so a Redis failure or a change made directly in the database cannot leave them listed.
 */
export async function cachedBoard<T>(board: Board, variant: string | number, load: () => Promise<T[]>): Promise<T[]> {
  if (!redis) return load();
  const hidden = await hiddenPlayersTag(); // a database error fails the request, never serves unchecked rows
  let key: string;
  try {
    const generation = (await redis.get<number>(generationKey(board))) ?? 0;
    key = redisKey(`board:${board}:${generation}:${hidden}:${variant}`);
    const hit = await redis.get<T[]>(key);
    if (Array.isArray(hit)) return hit;
  } catch (err) {
    logRedisError('cache read', err);
    return load();
  }
  const rows = await load();
  if (JSON.stringify(rows).length <= MAX_CACHED_CHARS) {
    try {
      await redis.set(key, rows, { ex: BOARD_TTL_SECONDS });
    } catch (err) {
      logRedisError('cache write', err);
    }
  }
  return rows;
}

/** Call after a change to a board's contents has been committed. Never throws. */
export async function invalidateBoards(...boards: Board[]): Promise<void> {
  if (!redis) return;
  try {
    await Promise.all(boards.map((board) => redis!.incr(generationKey(board))));
  } catch (err) {
    logRedisError('cache invalidation', err);
  }
}

/**
 * Let Vercel's CDN hold a successful public answer for a few seconds; browsers always revalidate.
 * The CDN ignores cookies when matching, so only for answers that are the same for everyone.
 * shortcut: the CDN copy is not invalidated, so a new score can take this long to appear, and a newly
 * hidden player can stay listed for as long (10 s). Drop this caching if hiding must be instant.
 */
export function allowCdnCache(res: Response): void {
  res.set({
    'Cache-Control': 'public, max-age=0, must-revalidate',
    'Vercel-CDN-Cache-Control': 'max-age=10',
  });
}
