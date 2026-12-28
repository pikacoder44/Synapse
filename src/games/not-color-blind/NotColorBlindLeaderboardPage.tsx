import { useAuth } from "@/context/AuthContext";
import {
  fetchNotColorBlindLeaderboard,
  type NotColorBlindScoreRecord,
} from "@/lib/notColorBlindApi";
import { hsbToCss, hsbToHex } from "./color";
import { useAnswer } from "@/lib/useAnswer";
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
  const { user, isAuthenticated, isLoading } = useAuth();
  const board = useAnswer("board:not-color-blind", async () => {
    const res = await fetchNotColorBlindLeaderboard(50);
    if (!res.success) throw new Error("no answer");
    return res.leaderboard;
  });
  const entries = board.data ?? [];

  // By account id only: names are not identities
  const isCurrentUser = (entry: NotColorBlindScoreRecord) =>
    Boolean(user && entry.user_id && String(entry.user_id) === String(user.id));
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
      status={board.status === "ready" && isLoading ? "loading" : board.status}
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
          : isLoading
            ? { rank: null }
            : undefined
      }
      refreshing={board.refreshing}
      onRefresh={board.refresh}
      onNavigate={onNavigate}
      onBackToGame={onBackToGame}
      onSignIn={isAuthenticated || isLoading ? undefined : onOpenLogin}
    />
  );
}

export default NotColorBlindLeaderboardPage;
