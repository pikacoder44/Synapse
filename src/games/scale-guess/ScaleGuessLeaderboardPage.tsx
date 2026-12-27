import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/context/AuthContext";
import { getLeaderboard, getMyScores, type LeaderboardEntry, type UserStats } from "@/lib/scoreApi";
import { formatTimeAgo } from "@/lib/formatTimeAgo";
import { Leaderboard, type LeaderboardRow } from "@/components/leaderboard/Leaderboard";
import type { AppRoute } from "@/App";

export interface ScaleGuessLeaderboardPageProps {
  onNavigate: (route: AppRoute, param?: string | number) => void;
  onBackToGame: () => void;
  onOpenLogin: () => void;
}

export function ScaleGuessLeaderboardPage({
  onNavigate,
  onBackToGame,
  onOpenLogin,
}: ScaleGuessLeaderboardPageProps) {
  const { user, token, isAuthenticated } = useAuth();
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [myStats, setMyStats] = useState<UserStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  const loadData = useCallback(async () => {
    const [leaderboardRes, statsRes] = await Promise.allSettled([
      getLeaderboard(),
      token ? getMyScores() : Promise.resolve(null),
    ]);

    if (leaderboardRes.status === "fulfilled" && leaderboardRes.value.leaderboard) {
      setEntries(leaderboardRes.value.leaderboard);
    } else {
      setEntries([]);
    }
    setLoadFailed(leaderboardRes.status === "rejected");

    if (statsRes.status === "fulfilled" && statsRes.value) {
      setMyStats(statsRes.value.stats);
    }
  }, [token]);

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

  // Numeric sorting across 3-tier precision criteria: score DESC, error ASC, time ASC
  const sortLeaderboardEntries = (items: LeaderboardEntry[]): LeaderboardEntry[] => {
    return [...items].sort((a, b) => {
      if (b.total_score !== a.total_score) {
        return Number(b.total_score) - Number(a.total_score);
      }
      if (a.average_error !== b.average_error) {
        return Number(a.average_error) - Number(b.average_error);
      }
      return Number(a.elapsed_ms || 999999) - Number(b.elapsed_ms || 999999);
    });
  };

  const sortedAllEntries = sortLeaderboardEntries(entries);

  const isCurrentUser = (entry: LeaderboardEntry) =>
    Boolean(
      user &&
        (entry.username.toLowerCase() === user.username.toLowerCase() ||
          (entry.user_id && user.id && Number(entry.user_id) === Number(user.id)))
    );

  const myIndex = sortedAllEntries.findIndex(isCurrentUser);
  const myEntry = myIndex !== -1 ? sortedAllEntries[myIndex] : null;
  const myRank = myEntry ? myIndex + 1 : (myStats?.rank ?? null);
  const myBest = myStats?.bestScore || myEntry?.total_score;
  const myError = myStats?.bestAverageError ?? myEntry?.average_error;

  const handleRowClick = (entry: LeaderboardEntry) => {
    const identifier = entry.user_id ?? entry.username;
    onNavigate("publicProfile", identifier);
  };

  const toRow = (entry: LeaderboardEntry): LeaderboardRow => ({
    key: String(entry.id || entry.username),
    name: entry.name || entry.username,
    handle: entry.username,
    avatarUrl: entry.avatar_url,
    when: formatTimeAgo(entry.completed_at),
    value: entry.total_score,
    unit: "/ 500",
    details: (
      <>
        <span className="whitespace-nowrap">
          <span className="readout">{(entry.average_error ?? 0).toFixed(1)}%</span> error
        </span>
        {entry.elapsed_ms ? (
          <>
            , <span className="readout">{Math.round(entry.elapsed_ms / 1000)}</span>{"\u00a0"}s
          </>
        ) : null}
      </>
    ),
    isYou: isCurrentUser(entry),
    onOpen: () => handleRowClick(entry),
  });

  return (
    <Leaderboard
      gameId="scale-guess"
      rule="Top 10. Highest score wins, lower error breaks ties."
      detailsLabel="Error and time"
      valueLabel="Score"
      status={loading ? "loading" : loadFailed ? "error" : "ready"}
      rows={sortedAllEntries.slice(0, 10).map(toRow)}
      you={
        isAuthenticated && user
          ? {
              rank: myRank,
              detail: [
                myBest && `Best ${myBest} / 500`,
                myBest && myError !== undefined && `${myError.toFixed(1)}% error`,
                myStats?.gamesPlayed &&
                  `${myStats.gamesPlayed} ${myStats.gamesPlayed === 1 ? "game" : "games"} played`,
              ]
                .filter(Boolean)
                .join(", "),
              onOpen: () => onNavigate("publicProfile", user.id || user.username),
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

export default ScaleGuessLeaderboardPage;
