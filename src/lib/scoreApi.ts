import { apiFetch } from "./apiConfig";


export interface GameResult {
  id: number;
  mode: string;
  date: string | null;
  total_score: number;
  average_error: number;
  elapsed_ms: number | null;
  completed_at: string;
}

export interface UserStats {
  gamesPlayed: number;
  dailyGamesCompleted: number;
  bestScore: number;
  bestAverageError?: number;
  averageScore: number;
  rank?: number | null;
}

export interface LeaderboardEntry {
  id: number;
  total_score: number;
  average_error: number;
  /** Total ms across all rounds — used for tie-breaking display. */
  elapsed_ms: number | null;
  mode: string;
  date: string | null;
  completed_at: string;
  user_id?: number | null;
  username: string;
  name: string | null;
  avatar_url: string | null;
}

export interface PublicPlayerProfile {
  user: {
    id: number;
    username: string;
    name: string | null;
    avatar_url: string | null;
    member_since?: string;
    is_history_public: boolean;
  };
  stats: {
    gamesPlayed: number | null;
    bestScore: number | null;
    averageScore: number | null;
  };
  recentScores: Array<{
    id: number;
    mode: string;
    total_score: number;
    average_error: number;
    elapsed_ms: number | null;
    completed_at: string;
  }>;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function handleResponse<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data?.error || "Request failed.", res.status);
  return data as T;
}

export interface RoundGuessPayload {
  /** Catalog id of the object guessed; the server looks up its true size. */
  targetId: string;
  /** Player's guessed measurement in metres. */
  guess: number;
  /** Time spent on this round in milliseconds. */
  elapsedMs: number;
  /** Optional metadata carried through to storage. */
  [key: string]: unknown;
}

export async function submitScore(
  payload: {
    mode?: string;
    submissionId?: string;
    /** Array of per-round guesses. Scores are recalculated server-side. */
    rounds: RoundGuessPayload[];
  }
): Promise<{ success: boolean; result: GameResult }> {
  const res = await apiFetch(`/api/scores`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function getMyScores(): Promise<{
  recentGames: GameResult[];
  stats: UserStats;
}> {
  const res = await apiFetch(`/api/scores/me`);
  return handleResponse(res);
}

export async function getLeaderboard(): Promise<{ leaderboard: LeaderboardEntry[] }> {
  const res = await apiFetch(`/api/scores/leaderboard`);
  return handleResponse(res);
}

export async function getPublicPlayerProfile(
  userIdOrUsername: number | string
): Promise<PublicPlayerProfile> {
  const res = await apiFetch(`/api/scores/user/${encodeURIComponent(userIdOrUsername)}`);
  return handleResponse<PublicPlayerProfile>(res);
}
