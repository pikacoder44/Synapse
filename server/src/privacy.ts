import pool from './db.js';

/** A player who hides their history is readable only by themselves. */
export async function canViewHistory(userId: string, requesterId?: number): Promise<boolean> {
  if (!/^\d{1,9}$/.test(userId)) return true;
  if (Number(userId) === requesterId) return true;
  const { rows } = await pool.query<{ is_history_public: boolean | null }>('SELECT * FROM users WHERE id = $1', [Number(userId)]);
  return rows[0]?.is_history_public !== false;
}
