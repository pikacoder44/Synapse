import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/context/AuthContext";
import {
  fetchHumanBenchmarkLeaderboard,
  type HumanBenchmarkScoreRecord,
} from "@/lib/humanBenchmarkApi";
import { formatTimeAgo } from "@/lib/formatTimeAgo";
import { Leaderboard, type LeaderboardRow } from "@/components/leaderboard/Leaderboard";
import type { AppRoute } from "@/App";

export interface HumanBenchmarkLeaderboardPageProps {
  onNavigate: (route: AppRoute, param?: string | number) => void;
  onBackToGame: () => void;
  onOpenLogin: () => void;
}

function getSpeedRating(ms: number): string {
  if (ms < 170) return "Superhuman Reflex";
  if (ms < 200) return "Lightning Fast";
  if (ms < 240) return "Great Reflex";
  if (ms < 280) return "Rapid Impulse";
  return "Standard Speed";
}

export function HumanBenchmarkLeaderboardPage({
  onNavigate,
  onBackToGame,
  onOpenLogin,
}: HumanBenchmarkLeaderboardPageProps) {
  const { user, isAuthenticated } = useAuth();
  const [entries, setEntries] = useState<HumanBenchmarkScoreRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const res = await fetchHumanBenchmarkLeaderboard(50);
      setFailed(!res.success);
      // Keep the rows already shown when a refresh fails
      if (res.success) setEntries(res.leaderboard);
    } catch {
      setFailed(true);
    }
  }, []);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await loadData();
    } finally {
      setRefreshing(false);
    }
  }, [loadData]);

  useEffect(() => {
    let ignore = false;
    loadData().finally(() => {
      if (!ignore) setLoading(false);
    });
    return () => {
      ignore = true;
    };
  }, [loadData]);

  const myIndex = user
    ? entries.findIndex(
        (entry) =>
          (entry.user_id && user.id && String(entry.user_id) === String(user.id)) ||
          entry.player_name.toLowerCase() === user.username.toLowerCase() ||
          (user.name && entry.player_name.toLowerCase() === user.name.toLowerCase())
      )
    : -1;

  const isCurrentUser = (entry: HumanBenchmarkScoreRecord) => {
    if (!user) return false;
    return Boolean(
      (entry.user_id && user.id && String(entry.user_id) === String(user.id)) ||
      entry.player_name.toLowerCase() === user.username.toLowerCase()
    );
  };

  const toRow = (entry: HumanBenchmarkScoreRecord): LeaderboardRow => ({
    key: entry.id,
    name: entry.player_name,
    when: formatTimeAgo(entry.created_at),
    value: entry.average_reaction_ms,
    unit: "ms",
    details: (
      <>
        {getSpeedRating(entry.average_reaction_ms)}
        {entries.indexOf(entry) >= 0 && entries.indexOf(entry) < 3 && entry.rounds?.length > 0 && (
          <span className="readout block max-sm:hidden">
            {entry.rounds.slice(0, 5).join("  ")} ms
          </span>
        )}
      </>
    ),
    isYou: isCurrentUser(entry),
    onOpen: entry.user_id ? () => onNavigate("publicProfile", entry.user_id!) : undefined,
  });

  return (
    <Leaderboard
      gameId="human-benchmark"
      rule="Top 50. Lowest average over five rounds wins."
      detailsLabel="Rating and rounds"
      valueLabel="Average"
      status={loading ? "loading" : failed && entries.length === 0 ? "error" : "ready"}
      rows={entries.map(toRow)}
      you={
        isAuthenticated && user
          ? {
              rank: myIndex === -1 ? null : myIndex + 1,
              detail:
                myIndex === -1 ? undefined : `Best ${entries[myIndex].average_reaction_ms} ms average`,
            }
          : undefined
      }
      refreshing={refreshing}
      onRefresh={handleRefresh}
      onNavigate={onNavigate}
      onBackToGame={onBackToGame}
      onSignIn={isAuthenticated ? undefined : onOpenLogin}
    />
  );
}

export default HumanBenchmarkLeaderboardPage;
