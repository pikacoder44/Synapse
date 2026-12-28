import { Router, Request, Response } from 'express';
import {
  saveHumanBenchmarkScore,
  getHumanBenchmarkLeaderboard,
  getUserHumanBenchmarkScores,
} from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { scoreLimit } from '../middleware/rateLimit.js';
import { canViewHistory } from '../privacy.js';
import { allowCdnCache, cachedBoard, invalidateBoards } from '../cache.js';
import { MAX_REACTION_MS, MIN_REACTION_MS, parseReactionRounds, queryLimit, submissionId } from '../validate.js';

const router = Router();

/**
 * POST /api/scores/human-benchmark
 * Save a completed Human Benchmark 5-round reaction speed result. Requires authenticated user.
 */
router.post('/', requireAuth, scoreLimit, async (req: Request, res: Response): Promise<void> => {
  const rounds = parseReactionRounds(req.body?.rounds);
  if (!rounds) {
    res.status(400).json({ error: `rounds must be five reaction times from ${MIN_REACTION_MS} to ${MAX_REACTION_MS} ms.` });
    return;
  }

  try {
    const scoreRecord = await saveHumanBenchmarkScore({
      userId: String(req.user!.userId),
      playerName: req.user!.username || 'Player',
      // Always the server's own average; a submitted one is ignored
      averageReactionMs: Math.round(rounds.reduce((acc, val) => acc + val, 0) / rounds.length),
      rounds,
      submissionId: submissionId(req.body?.submissionId),
    });

    await invalidateBoards('reaction');
    res.status(201).json({
      success: true,
      scoreRecord,
    });
  } catch (err: unknown) {
    console.error('Save Human Benchmark score error:', err);
    res.status(500).json({ error: 'Failed to record Human Benchmark score.' });
  }
});

/**
 * GET /api/scores/human-benchmark/leaderboard
 * Fetch top fastest reaction time entries (ranked by lowest average_reaction_ms).
 */
router.get('/leaderboard', async (req: Request, res: Response): Promise<void> => {
  try {
    const limit = queryLimit(req.query.limit, 50);
    const leaderboard = await cachedBoard('reaction', limit, () => getHumanBenchmarkLeaderboard(limit));
    allowCdnCache(res);

    res.status(200).json({
      success: true,
      leaderboard,
    });
  } catch (err: unknown) {
    console.error('Get Human Benchmark leaderboard error:', err);
    res.status(500).json({ error: 'Failed to fetch Human Benchmark leaderboard.' });
  }
});

/**
 * GET /api/scores/human-benchmark/user/:userId
 * Fetch reaction history for a specific player.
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
    const scores = (await canViewHistory(userId, req.user?.userId)) ? await getUserHumanBenchmarkScores(userId, limit) : [];

    res.status(200).json({
      success: true,
      scores,
    });
  } catch (err: unknown) {
    console.error('Get user Human Benchmark scores error:', err);
    res.status(500).json({ error: 'Failed to fetch player reaction history.' });
  }
});

export default router;
