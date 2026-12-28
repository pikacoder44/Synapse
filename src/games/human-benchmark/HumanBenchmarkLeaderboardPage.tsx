import { useAuth } from "@/context/AuthContext";
import {
  fetchHumanBenchmarkLeaderboard,
  type HumanBenchmarkScoreRecord,
} from "@/lib/humanBenchmarkApi";
import { useAnswer } from "@/lib/useAnswer";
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
  const { user, isAuthenticated, isLoading } = useAuth();
  const board = useAnswer("board:human-benchmark", async () => {
    const res = await fetchHumanBenchmarkLeaderboard(50);
    if (!res.success) throw new Error("no answer");
    return res.leaderboard;
  });
  const entries = board.data ?? [];

  // By account id only: names are not identities
  const isCurrentUser = (entry: HumanBenchmarkScoreRecord) =>
    Boolean(user && entry.user_id && String(entry.user_id) === String(user.id));
  const myIndex = entries.findIndex(isCurrentUser);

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
      status={board.status === "ready" && isLoading ? "loading" : board.status}
      rows={entries.map(toRow)}
      you={
        isAuthenticated && user
          ? {
              rank: myIndex === -1 ? null : myIndex + 1,
              detail:
                myIndex === -1 ? undefined : `Best ${entries[myIndex].average_reaction_ms} ms average`,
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

export default HumanBenchmarkLeaderboardPage;
