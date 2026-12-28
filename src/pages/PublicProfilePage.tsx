import { useState, useEffect } from "react";
import { Lock } from "lucide-react";
import { PlayerAvatar } from "@/components/common/PlayerAvatar";
import { GameBar } from "@/components/game/GameBar";
import { Shape } from "@/components/common/Shape";
import { HistoryRow, StatRow } from "@/components/profile/Results";
import { ApiError, getPublicPlayerProfile, type PublicPlayerProfile } from "@/lib/scoreApi";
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
  const [profile, setProfile] = useState<PublicPlayerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<"missing" | "failed" | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let ignore = false;

    getPublicPlayerProfile(identifier)
      .then((data) => {
        if (!ignore) {
          setProfile(data);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!ignore) {
          setError(err instanceof ApiError && err.status === 404 ? "missing" : "failed");
          setLoading(false);
        }
      });

    return () => {
      ignore = true;
    };
  }, [identifier, attempt]);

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

  if (loading) {
    return (
      <main className={PAGE}>
        {bar}
        <div role="status" aria-label="Loading profile" className="mt-6">
          <div className="skeleton h-48" />
          <div className="grid grid-cols-3 gap-4 mt-12">
            <div className="skeleton h-28" />
            <div className="skeleton h-28" />
            <div className="skeleton h-28" />
          </div>
          <div className="skeleton h-14 mt-12" />
          <div className="skeleton h-14 mt-2" />
        </div>
      </main>
    );
  }

  if (error || !profile) {
    return (
      <main className={PAGE}>
        {bar}
        <div role="alert" className="slab notch relative overflow-hidden mt-6 min-h-[55svh] flex flex-col items-center justify-end gap-3 p-8 text-center">
          <div className="floor opacity-70" aria-hidden="true" />
          <Shape id="trex" className="relative w-full h-40 text-muted-foreground anim-drop" />
          <h1 className="relative type-title">
            {error === "failed" ? "The profile did not load" : "Profile not found"}
          </h1>
          <p className="relative type-body mb-2">
            {error === "failed" ? "Check your connection and try again." : "No player has this profile."}
          </p>
          {error === "failed" && (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setLoading(true);
                setAttempt((n) => n + 1);
              }}
              className="relative btn btn-primary"
            >
              Try again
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

      <header className="slab notch relative overflow-hidden mt-4 mb-10 flex flex-wrap items-center gap-5 sm:gap-8 p-5 sm:p-8">
        <div className="floor opacity-40" aria-hidden="true" />
        <div className="relative anim-drop">
          <PlayerAvatar name={player.username} src={player.avatar_url} size={128} />
        </div>
        <div className="relative min-w-0">
          <h1 className="type-hero !text-[clamp(1.6rem,0.6rem+5vw,4rem)] anim-stretch break-words">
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
        <ul className="border-t">
          {recentScores.map((game, index) => (
            <HistoryRow
              key={game.id || index}
              index={index}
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
