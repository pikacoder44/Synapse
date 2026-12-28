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
 * Changes whenever the set of hidden players does. It is part of every cached board's key, so a board
 * stored before a change is not served after it, however the change was made.
 */
export async function hiddenPlayersTag(): Promise<string> {
  const { rows } = await pool.query<{ id: number }>('SELECT id FROM users WHERE is_history_public = FALSE ORDER BY id');
  return createHash('sha256').update(rows.map((r) => r.id).join()).digest('base64url').slice(0, 16);
}
