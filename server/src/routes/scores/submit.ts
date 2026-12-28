import { Router, Request, Response } from 'express';
import pool from '../../db.js';
import { requireAuth } from '../../middleware/auth.js';
import { GameResultRow } from './types.js';
import { scoreLimit } from '../../middleware/rateLimit.js';
import { parseScaleRounds, submissionId } from '../../validate.js';
import { invalidateBoards } from '../../cache.js';

const router = Router();

/**
 * POST /api/scores and POST /api/scores/scale-guess
 * Record a completed five-round game. Requires authenticated user.
 * Takes each round's object and guess; true sizes, scores and errors come from the server.
 */
router.post(['/', '/scale-guess'], requireAuth, scoreLimit, async (req: Request, res: Response): Promise<void> => {
  const { mode = 'practice', date } = req.body ?? {};
  const rounds = parseScaleRounds(req.body?.rounds);
  if (!rounds) {
    res.status(400).json({ error: 'rounds must be five known objects, each with a guess.' });
    return;
  }

  const totalScore = rounds.reduce((sum, r) => sum + r.score, 0);
  const averageError = rounds.reduce((sum, r) => sum + r.errorPercent, 0) / rounds.length;
  const totalElapsedMs = rounds.reduce((sum, r) => sum + r.elapsedMs, 0);
  const cleanMode = ['daily', 'classic', 'practice'].includes(mode) ? mode : 'practice';
  const cleanDate = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
  const userId = req.user!.userId;
  const dedupe = submissionId(req.body?.submissionId);
  const columns = 'id, user_id, mode, date, total_score, average_error, elapsed_ms, completed_at';

  try {
    // A repeat of the same match (double click, retry) returns the row already stored
    const findSaved = () =>
      pool.query<GameResultRow>(`SELECT ${columns} FROM game_results WHERE submission_id = $2 AND user_id = $1`, [userId, dedupe]);
    let saved = dedupe ? (await findSaved()).rows[0] : undefined;
    if (!saved) {
      const { rows } = await pool.query<GameResultRow>(
        `INSERT INTO game_results
           (user_id, mode, date, total_score, average_error, elapsed_ms, rounds, submission_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT DO NOTHING
         RETURNING ${columns}`,
        [userId, cleanMode, cleanDate, totalScore, Number(averageError.toFixed(4)), totalElapsedMs, JSON.stringify(rounds), dedupe],
      );
      saved = rows[0] ?? (await findSaved()).rows[0];
    }

    await invalidateBoards('scale');
    res.status(201).json({ success: true, result: saved });
  } catch (err: unknown) {
    console.error('Save score error:', err);
    res.status(500).json({ error: 'Failed to record game score.' });
  }
});

export default router;
