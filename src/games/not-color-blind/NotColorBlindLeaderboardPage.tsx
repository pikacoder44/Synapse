import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/context/AuthContext";
import {
  fetchNotColorBlindLeaderboard,
  type NotColorBlindScoreRecord,
} from "@/lib/notColorBlindApi";
import { hsbToCss, hsbToHex } from "./color";
import { formatTimeAgo } from "@/lib/formatTimeAgo";
import { Leaderboard, type LeaderboardRow } from "@/components/leaderboard/Leaderboard";
import type { AppRoute } from "@/App";

export interface NotColorBlindLeaderboardPageProps {
  onNavigate: (route: AppRoute, param?: string | number) => void;
  onBackToGame: () => void;
  onOpenLogin: () => void;
}

export function NotColorBlindLeaderboardPage({
  onNavigate,
  onBackToGame,
  onOpenLogin,
}: NotColorBlindLeaderboardPageProps) {
  const { user, isAuthenticated } = useAuth();
  const [entries, setEntries] = useState<NotColorBlindScoreRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const res = await fetchNotColorBlindLeaderboard(50);
      setFailed(!res.success);
      // Keep the rows already shown when a refresh fails
      if (!res.success) return;
      setEntries(res.leaderboard);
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

  // Display names are not unique: match by account id, by username only for rows without one
  const isCurrentUser = (entry: NotColorBlindScoreRecord) =>
    Boolean(
      user &&
        (entry.user_id
          ? String(entry.user_id) === String(user.id)
          : entry.player_name.toLowerCase() === user.username.toLowerCase())
    );
  const myIndex = entries.findIndex(isCurrentUser);

  const toRow = (entry: NotColorBlindScoreRecord): LeaderboardRow => ({
    key: entry.id,
    name: entry.player_name,
    when: formatTimeAgo(entry.created_at),
    value: entry.score,
    unit: "/ 500",
    details: (
      <span className="flex items-center gap-3">
        <span
          className="w-8 h-4 sm:w-9 sm:h-6 rounded-sm overflow-hidden flex shrink-0"
          title={`Predicted ${hsbToHex(entry.predicted_hsb)}, target ${hsbToHex(entry.target_hsb)}`}
        >
          <span className="flex-1" style={{ backgroundColor: hsbToCss(entry.predicted_hsb) }} />
          <span className="flex-1" style={{ backgroundColor: hsbToCss(entry.target_hsb) }} />
        </span>
        <span className="max-sm:whitespace-nowrap">
          <span className="max-md:hidden">
            Hue <span className="readout">{entry.predicted_hsb.h}°</span> vs{" "}
            <span className="readout">{entry.target_hsb.h}°</span>,{" "}
          </span>
          <span className="readout">{entry.time_taken_seconds.toFixed(2)}</span> s recall
        </span>
      </span>
    ),
    isYou: isCurrentUser(entry),
    onOpen: entry.user_id ? () => onNavigate("publicProfile", entry.user_id!) : undefined,
  });

  return (
    <Leaderboard
      gameId="not-color-blind"
      rule="Top 50. Highest score wins, faster recall breaks ties."
      detailsLabel="Last color and recall time"
      valueLabel="Score"
      status={loading ? "loading" : failed && entries.length === 0 ? "error" : "ready"}
      rows={entries.map(toRow)}
      you={
        isAuthenticated && user
          ? {
              rank: myIndex === -1 ? null : myIndex + 1,
              detail:
                myIndex === -1
                  ? undefined
                  : `Best ${entries[myIndex].score} / 500, ${entries[myIndex].time_taken_seconds.toFixed(2)} s recall`,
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

export default NotColorBlindLeaderboardPage;
