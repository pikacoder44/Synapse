import { createHash } from 'node:crypto';
import pool from './db.js';

/** A player who hides their history is readable only by themselves. An id with no account is nobody's. */
export async function canViewHistory(userId: string, requesterId?: number): Promise<boolean> {
  if (!/^\d{1,9}$/.test(userId)) return false;
  if (Number(userId) === requesterId) return true;
  const { rows } = await pool.query<{ is_history_public: boolean | null }>('SELECT * FROM users WHERE id = $1', [Number(userId)]);
  return !!rows[0] && rows[0].is_history_public !== false;
}

/**
 * Who is hidden, read on each call. `tag` changes whenever the set does: it is part of every cached
 * board's key, so a board stored before a change is not served after it, however the change was made.
 */
export async function hiddenPlayers(): Promise<{ ids: Set<string>; tag: string }> {
  const { rows } = await pool.query<{ id: number }>('SELECT id FROM users WHERE is_history_public = FALSE ORDER BY id');
  const ids = rows.map((r) => String(r.id));
  return { ids: new Set(ids), tag: createHash('sha256').update(ids.join()).digest('base64url').slice(0, 16) };
}
