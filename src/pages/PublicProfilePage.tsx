import { Lock } from "lucide-react";
import { PlayerAvatar } from "@/components/common/PlayerAvatar";
import { GameBar } from "@/components/game/GameBar";
import { Shape } from "@/components/common/Shape";
import { HistoryRow, HistorySkeleton, StatRow } from "@/components/profile/Results";
import { ApiError, getPublicPlayerProfile } from "@/lib/scoreApi";
import { useAnswer } from "@/lib/useAnswer";
import { useAuth } from "@/context/AuthContext";

const PAGE = "w-full max-w-[960px] mx-auto px-4 sm:px-6 lg:px-8 pt-2 pb-12";

interface PublicProfilePageProps {
  identifier: string | number;
  onBackToLeaderboard: () => void;
  onNavigateToSelfSettings?: () => void;
}

export function PublicProfilePage({
  identifier,
  onBackToLeaderboard,
  onNavigateToSelfSettings,
}: PublicProfilePageProps) {
  const { user } = useAuth();
  const { data: profile, error, status, refreshing, refresh } = useAnswer(`player:${identifier}`, () => getPublicPlayerProfile(identifier));
  const missing = error instanceof ApiError && error.status === 404;

  const isCurrentUser =
    user &&
    profile &&
    (user.id === profile.user.id ||
      user.username.toLowerCase() === profile.user.username.toLowerCase());

  const bar = (
    <GameBar title="Player profile" onBack={onBackToLeaderboard} backLabel="Back to leaderboard">
      {isCurrentUser && onNavigateToSelfSettings && (
        <button type="button" onClick={onNavigateToSelfSettings} className="btn btn-ghost -mr-4">
          Edit profile
        </button>
      )}
    </GameBar>
  );

  if (status === "loading") {
    return (
      <main className={PAGE}>
        {bar}
        <div className="skeleton late mt-4 mb-10 h-42 sm:h-48" role="status" aria-label="Loading profile" />
        <h2 className="type-heading mb-3">ScaleGuess</h2>
        <StatRow stats={["Best score", "Games played", "Average score"].map((label) => ({ label, value: null, loading: true, color: "var(--tangerine)" }))} />
        <h2 className="type-heading mt-8 mb-1">Recent games</h2>
        <HistorySkeleton />
      </main>
    );
  }

  if (!profile) {
    return (
      <main className={PAGE}>
        {bar}
        <div role="alert" className="content-in slab notch relative overflow-hidden mt-6 min-h-[55svh] flex flex-col items-center justify-end gap-3 p-8 text-center">
          <div className="floor opacity-70" aria-hidden="true" />
          <Shape id="trex" className="relative w-full h-40 text-muted-foreground" />
          <h1 className="relative type-title">
            {missing ? "Profile not found" : "The profile did not load"}
          </h1>
          <p className="relative type-body mb-2">
            {missing ? "No player has this profile." : "Check your connection and try again."}
          </p>
          {!missing && (
            <button type="button" onClick={refresh} aria-busy={refreshing} className="relative btn btn-primary min-w-32">
              {refreshing ? "Loading…" : "Try again"}
            </button>
          )}
          <button type="button" onClick={onBackToLeaderboard} className="relative btn btn-secondary">
            Back to leaderboard
          </button>
        </div>
      </main>
    );
  }

  const { user: player, stats, recentScores } = profile;
  const memberSince = player.member_since
    ? new Date(player.member_since).toLocaleDateString(undefined, {
        month: "short",
        year: "numeric",
      })
    : "recently";

  return (
    <main className={PAGE}>
      {bar}

      <header className="content-in slab notch relative overflow-hidden mt-4 mb-10 flex flex-wrap items-center gap-5 sm:gap-8 p-5 sm:p-8">
        <div className="floor opacity-40" aria-hidden="true" />
        <div className="relative">
          <PlayerAvatar name={player.username} src={player.avatar_url} size={128} />
        </div>
        <div className="relative min-w-0">
          <h1 className="type-hero !text-[clamp(1.6rem,0.6rem+5vw,4rem)] break-words">
            {player.name || player.username}
            {isCurrentUser && (
              <span className="ml-3 text-base font-medium text-muted-foreground">You</span>
            )}
          </h1>
          <p className="type-ui text-soft mt-1">@{player.username}</p>
          <p className="type-caption mt-1">
            Joined {memberSince}
          </p>
        </div>
      </header>

      <h2 className="type-heading mb-3">ScaleGuess</h2>
      <StatRow
        stats={[
          { label: "Best score", value: stats.bestScore, unit: "/ 500", color: "var(--tangerine)" },
          { label: "Games played", value: stats.gamesPlayed, color: "var(--tangerine)" },
          { label: "Average score", value: stats.averageScore, color: "var(--tangerine)" },
        ]}
      />

      <h2 className="type-heading mt-8 mb-1">Recent games</h2>
      {!player.is_history_public ? (
        <p className="type-ui text-soft py-4 flex items-center gap-2">
          <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
          This player keeps their score history private.
        </p>
      ) : recentScores.length > 0 ? (
        <ul className="content-in border-t">
          {recentScores.map((game) => (
            <HistoryRow
              key={game.id}
              score={game.total_score}
              detail={
                <>
                  {Number(game.average_error || 0).toFixed(1)}% error
                  <span className="max-sm:hidden">, {game.mode || "classic"}</span>
                </>
              }
              completedAt={game.completed_at}
            />
          ))}
        </ul>
      ) : (
        <p className="type-caption py-4">No games yet.</p>
      )}
    </main>
  );
}

export default PublicProfilePage;
