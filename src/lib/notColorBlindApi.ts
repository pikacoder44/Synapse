import type { ColorHSB } from "@/games/not-color-blind/types";

import { apiFetch, ScoreRejectedError } from "./apiConfig";
const STORAGE_LOCAL_SCORES_KEY = "not_color_blind_local_scores";
const STORAGE_BEST_SCORE_KEY = "not_color_blind_best_score";

export interface NotColorBlindScorePayload {
  /** Same id on every resend of one match. */
  submissionId?: string;
  userId?: string | null;
  playerName?: string;
  score: number;
  targetHsb: ColorHSB;
  predictedHsb: ColorHSB;
  timeTakenSeconds: number;
  /** The five rounds; the server computes the score from these. */
  rounds: { targetHsb: ColorHSB; predictedHsb: ColorHSB; timeTakenSeconds: number }[];
}

export interface NotColorBlindScoreRecord {
  id: string;
  user_id: string | null;
  player_name: string;
  score: number;
  target_hsb: ColorHSB;
  predicted_hsb: ColorHSB;
  time_taken_seconds: number;
  created_at: string;
}

export interface SubmitNotColorBlindResponse {
  success: boolean;
  scoreRecord: NotColorBlindScoreRecord;
  isPersonalBest: boolean;
  offlineFallback?: boolean;
}

export interface NotColorBlindLeaderboardResponse {
  success: boolean;
  leaderboard: NotColorBlindScoreRecord[];
}

/**
 * Retrieve personal best score from localStorage.
 */
export function getNotColorBlindPersonalBest(): number {
  if (typeof window === "undefined") return 0;
  try {
    const raw = localStorage.getItem(STORAGE_BEST_SCORE_KEY);
    const num = Number(raw);
    return !isNaN(num) && num >= 0 ? num : 0;
  } catch {
    return 0;
  }
}

/**
 * Update personal best score in localStorage if the new score is higher.
 * Returns true if a new personal best was established.
 */
export function recordPersonalBest(score: number): boolean {
  if (typeof window === "undefined") return false;
  try {
    const currentBest = getNotColorBlindPersonalBest();
    if (score > currentBest) {
      localStorage.setItem(STORAGE_BEST_SCORE_KEY, String(score));
      return true;
    }
  } catch {
    // Ignore storage quota/security errors
  }
  return false;
}

/**
 * Get all cached/offline scores from localStorage.
 */
export function getLocalNotColorBlindScores(): NotColorBlindScoreRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_LOCAL_SCORES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Save a score record to local storage history.
 */
function saveLocalScoreRecord(record: NotColorBlindScoreRecord): void {
  if (typeof window === "undefined") return;
  try {
    const existing = getLocalNotColorBlindScores();
    const updated = [record, ...existing.filter((s) => s.id !== record.id)].slice(0, 100);
    localStorage.setItem(STORAGE_LOCAL_SCORES_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage errors
  }
}

/**
 * Submit a completed Not Color Blind score.
 * Sends POST /api/scores/not-color-blind.
 * Gracefully falls back to localStorage if offline or network fails.
 */
export async function submitNotColorBlindScore(
  payload: NotColorBlindScorePayload
): Promise<SubmitNotColorBlindResponse> {
  const safeScore = Math.max(0, Math.min(500, Math.round(payload.score)));
  const safeTimeTaken = Number(Math.max(0, payload.timeTakenSeconds).toFixed(2));
  const safePlayerName = payload.playerName?.trim() || "Anonymous";
  const safeUserId = payload.userId?.trim() || null;

  const sanitizedPayload: NotColorBlindScorePayload = {
    submissionId: payload.submissionId,
    userId: safeUserId,
    playerName: safePlayerName,
    score: safeScore,
    targetHsb: {
      h: Math.round(payload.targetHsb.h),
      s: Math.round(payload.targetHsb.s),
      b: Math.round(payload.targetHsb.b),
    },
    predictedHsb: {
      h: Math.round(payload.predictedHsb.h),
      s: Math.round(payload.predictedHsb.s),
      b: Math.round(payload.predictedHsb.b),
    },
    timeTakenSeconds: safeTimeTaken,
    rounds: payload.rounds,
  };

  // Check personal best before updating
  const prevBest = getNotColorBlindPersonalBest();
  const isPersonalBest = safeScore > prevBest;
  if (isPersonalBest) {
    recordPersonalBest(safeScore);
  }

  try {
    const res = await apiFetch(`/api/scores/not-color-blind`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(sanitizedPayload),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      const message = errData?.error || `Server responded with HTTP ${res.status}`;
      // Refused by the server: not an outage, so nothing is kept as if it counted
      if (res.status < 500) throw new ScoreRejectedError(message);
      throw new Error(message);
    }

    const data = await res.json();
    const scoreRecord: NotColorBlindScoreRecord = data.scoreRecord;

    // Cache locally as well
    saveLocalScoreRecord(scoreRecord);

    return {
      success: true,
      scoreRecord,
      isPersonalBest,
      offlineFallback: false,
    };
  } catch (err: unknown) {
    if (err instanceof ScoreRejectedError) throw err;
    console.warn("Not Color Blind: Network submission failed, falling back to local storage:", err);

    const fallbackRecord: NotColorBlindScoreRecord = {
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      user_id: safeUserId,
      player_name: safePlayerName,
      score: safeScore,
      target_hsb: sanitizedPayload.targetHsb,
      predicted_hsb: sanitizedPayload.predictedHsb,
      time_taken_seconds: safeTimeTaken,
      created_at: new Date().toISOString(),
    };

    saveLocalScoreRecord(fallbackRecord);

    return {
      success: true,
      scoreRecord: fallbackRecord,
      isPersonalBest,
      offlineFallback: true,
    };
  }
}

/**
 * Sort entries by Score DESC, then Time ASC.
 */
export function sortNotColorBlindEntries(
  items: NotColorBlindScoreRecord[]
): NotColorBlindScoreRecord[] {
  return [...items].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.time_taken_seconds - b.time_taken_seconds;
  });
}

/**
 * Fetch top entries from GET /api/scores/not-color-blind/leaderboard.
 * `success: false` means the server did not answer.
 */
export async function fetchNotColorBlindLeaderboard(
  limit = 50
): Promise<NotColorBlindLeaderboardResponse> {
  const safeLimit = Math.max(1, Math.min(100, limit));

  try {
    const res = await apiFetch(`/api/scores/not-color-blind/leaderboard?limit=${safeLimit}`);
    if (!res.ok) {
      throw new Error(`Failed to fetch leaderboard: HTTP ${res.status}`);
    }
    const data = await res.json();
    const serverEntries: NotColorBlindScoreRecord[] = Array.isArray(data.leaderboard)
      ? data.leaderboard
      : [];

    // The board shows only what the server ranked, never this device's unsaved scores
    return { success: true, leaderboard: sortNotColorBlindEntries(serverEntries) };
  } catch (err: unknown) {
    console.warn("Not Color Blind: Leaderboard fetch failed:", err);
    return { success: false, leaderboard: [] };
  }
}

export interface UserNotColorBlindStats {
  gamesPlayed: number;
  bestScore: number;
  averageAccuracy: number;
  recentScores: NotColorBlindScoreRecord[];
}

/**
 * Fetch scores for a specific user ID, combining remote records and local storage.
 */
export async function fetchUserNotColorBlindScores(
  userId?: string | null,
  limit = 50
): Promise<NotColorBlindScoreRecord[]> {
  const localScores = getLocalNotColorBlindScores();
  let serverScores: NotColorBlindScoreRecord[] = [];

  if (userId) {
    try {
      const res = await apiFetch(
        `/api/scores/not-color-blind/user/${encodeURIComponent(userId)}?limit=${limit}`
      );
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.scores)) {
          serverScores = data.scores;
        }
      }
    } catch {
      // Ignore network errors, fall back to local
    }
  }

  const seen = new Set<string>();
  const combined: NotColorBlindScoreRecord[] = [];
  for (const item of [...serverScores, ...localScores]) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      combined.push(item);
    }
  }

  return combined.sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
}

/**
 * Compute user stats for Not Color Blind (games played, high score, average recall accuracy).
 */
export async function getUserNotColorBlindStats(
  userId?: string | null
): Promise<UserNotColorBlindStats> {
  const scores = await fetchUserNotColorBlindScores(userId, 100);
  const storedBest = getNotColorBlindPersonalBest();

  const gamesPlayed = scores.length > 0 ? scores.length : storedBest > 0 ? 1 : 0;
  const bestScore = scores.reduce((max, s) => Math.max(max, s.score), storedBest);

  const averageAccuracy =
    scores.length > 0 ? Number((scores.reduce((sum, s) => sum + s.score, 0) / scores.length).toFixed(1)) : 0;

  return {
    gamesPlayed,
    bestScore,
    averageAccuracy,
    recentScores: scores.slice(0, 10),
  };
}
