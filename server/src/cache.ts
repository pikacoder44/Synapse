import { redis, redisKey, logRedisError } from './redis.js';
import { hiddenPlayers } from './privacy.js';

/**
 * Redis caching for the public leaderboards only: answers that are the same for everyone who asks.
 * Never pass anything that depends on who is asking. No HTTP or CDN cache holds them: nothing could
 * take a newly hidden player out of such a copy.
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
 * A stored board is filtered again on the way out, whatever was true while it was being loaded.
 */
export async function cachedBoard<T extends { user_id?: unknown }>(board: Board, variant: string | number, load: () => Promise<T[]>): Promise<T[]> {
  if (!redis) return load();
  const hidden = await hiddenPlayers(); // a database error fails the request, never serves unchecked rows
  let key: string;
  try {
    const generation = (await redis.get<number>(generationKey(board))) ?? 0;
    key = redisKey(`board:${board}:${generation}:${hidden.tag}:${variant}`);
    const hit = await redis.get<T[]>(key);
    if (Array.isArray(hit)) return hit.filter((row) => !hidden.ids.has(String(row.user_id)));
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
