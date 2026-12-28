import { Router, Request, Response } from 'express';
import {
  saveNotColorBlindScore,
  getNotColorBlindLeaderboard,
  getUserNotColorBlindScores,
} from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { scoreLimit } from '../middleware/rateLimit.js';
import { canViewHistory } from '../privacy.js';
import { allowCdnCache, cachedBoard, invalidateBoards } from '../cache.js';
import { parseColorRounds, queryLimit, submissionId } from '../validate.js';

const router = Router();

/**
 * POST /api/scores/not-color-blind
 * Save a completed five-round match. Requires authenticated user.
 * The score is computed here from the colours; a submitted total is ignored.
 */
router.post('/', requireAuth, scoreLimit, async (req: Request, res: Response): Promise<void> => {
  const match = parseColorRounds(req.body?.rounds);
  if (!match) {
    res.status(400).json({ error: 'rounds must be five rounds with targetHsb, predictedHsb and timeTakenSeconds.' });
    return;
  }

  try {
    const scoreRecord = await saveNotColorBlindScore({
      userId: String(req.user!.userId),
      playerName: req.user!.username || 'Player',
      ...match,
      submissionId: submissionId(req.body?.submissionId),
    });

    await invalidateBoards('color');
    res.status(201).json({
      success: true,
      scoreRecord,
    });
  } catch (err: unknown) {
    console.error('Save Not Color Blind score error:', err);
    res.status(500).json({ error: 'Failed to record Not Color Blind score.' });
  }
});

/**
 * GET /api/scores/not-color-blind/leaderboard
 * Fetch top 50 leaderboard entries.
 */
router.get('/leaderboard', async (req: Request, res: Response): Promise<void> => {
  try {
    const limit = queryLimit(req.query.limit, 50);
    const leaderboard = await cachedBoard('color', limit, () => getNotColorBlindLeaderboard(limit));
    allowCdnCache(res);

    res.status(200).json({
      success: true,
      leaderboard,
    });
  } catch (err: unknown) {
    console.error('Get Not Color Blind leaderboard error:', err);
    res.status(500).json({ error: 'Failed to fetch Not Color Blind leaderboard.' });
  }
});

/**
 * GET /api/scores/not-color-blind/user/:userId
 * Fetch score history for a specific player.
 */
router.get('/user/:userId', async (req: Request, res: Response): Promise<void> => {
  try {
    const rawUserId = req.params.userId;
    const userId = Array.isArray(rawUserId) ? rawUserId[0] : rawUserId;
    if (!userId) {
      res.status(400).json({ error: 'userId parameter is required.' });
      return;
    }
    const limit = queryLimit(req.query.limit, 10);
    const scores = (await canViewHistory(userId, req.user?.userId)) ? await getUserNotColorBlindScores(userId, limit) : [];

    res.status(200).json({
      success: true,
      scores,
    });
  } catch (err: unknown) {
    console.error('Get user Not Color Blind scores error:', err);
    res.status(500).json({ error: 'Failed to fetch player scores.' });
  }
});

export default router;
