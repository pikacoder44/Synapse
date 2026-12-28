import { useEffect, useRef, useState } from "react";
import { useInView } from "motion/react";
import { PlayerAvatar } from "@/components/common/PlayerAvatar";
import { Tabs } from "@/components/common/Tabs";
import { getLeaderboard } from "@/lib/scoreApi";
import { fetchNotColorBlindLeaderboard } from "@/lib/notColorBlindApi";
import { fetchHumanBenchmarkLeaderboard } from "@/lib/humanBenchmarkApi";
import { LAUNCHER_GAMES, type LauncherGame } from "./launcherData";
import { RouteLink, type Navigate } from "./RouteLink";

interface Player {
  key: string;
  name: string;
  avatarUrl?: string | null;
  /** Account id or username; missing when the row has no account. */
  profile?: string | number;
  value: number;
}
type Board = Player[] | "loading" | "error";
const ROWS = 5;

const LOADERS: Record<LauncherGame["id"], () => Promise<Player[]>> = {
  "scale-guess": async () =>
    (await getLeaderboard()).leaderboard.map((e) => ({
      key: String(e.id),
      name: e.name || e.username,
      avatarUrl: e.avatar_url,
      profile: e.user_id ?? e.username,
      value: e.total_score,
    })),
  "not-color-blind": async () => {
    const { success, leaderboard } = await fetchNotColorBlindLeaderboard(ROWS);
    if (!success) throw new Error("no answer");
    return leaderboard.map((e) => ({ key: e.id, name: e.player_name, profile: e.user_id ?? undefined, value: e.score }));
  },
  "human-benchmark": async () => {
    const { success, leaderboard } = await fetchHumanBenchmarkLeaderboard(ROWS);
    if (!success) throw new Error("no answer");
    return leaderboard.map((e) => ({ key: e.id, name: e.player_name, profile: e.user_id ?? undefined, value: e.average_reaction_ms }));
  },
};

/** The top of each public leaderboard, straight from the server. */
export function Leaderboards({ onNavigate }: { onNavigate: Navigate }) {
  const [gameId, setGameId] = useState<LauncherGame["id"]>("scale-guess");
  const [boards, setBoards] = useState<Partial<Record<LauncherGame["id"], Board>>>({});
  const [attempt, setAttempt] = useState(0);
  const root = useRef<HTMLElement>(null);
  const near = useInView(root, { once: true, margin: "50% 0px" });

  useEffect(() => {
    if (!near) return;
    let ignore = false;
    for (const { id } of LAUNCHER_GAMES) {
      const settle = (board: Board) => !ignore && setBoards((b) => ({ ...b, [id]: board }));
      LOADERS[id]().then(settle, () => settle("error"));
    }
    return () => {
      ignore = true;
    };
  }, [near, attempt]);

  const game = LAUNCHER_GAMES.find((g) => g.id === gameId)!;
  const board = boards[gameId] ?? "loading";
  return (
    <section ref={root} aria-labelledby="boards-title" className="band bg-section border-y">
      <div className="wrap grid lg:grid-cols-2 gap-x-16 gap-y-8 items-center">
        <div>
          <h2 id="boards-title" className="section-title">Take the top step</h2>
          <p className="type-body mt-4 max-w-[44ch]">Every game has its own public leaderboard. Finish a match while signed in and your best result competes for a place.</p>
          <img src="/assets/home/podium.webp" alt="" width={1300} height={1100} loading="lazy" className="podium home-rise" />
        </div>
        <div className="min-w-0">
          <Tabs label="Leaderboards" panelId="home-board" tabs={LAUNCHER_GAMES.map((g) => ({ id: g.id, label: g.title }))} value={gameId} onChange={setGameId} />
          <div id="home-board" role="tabpanel" aria-label={game.title} aria-busy={board === "loading"} className="min-h-[340px]">
            {board === "loading" ? (
              <div role="status" aria-label="Loading scores">
                {Array.from({ length: ROWS }, (_, i) => (
                  <div key={i} className="h-17 border-b flex items-center gap-4">
                    <span className="skeleton w-6 h-5" />
                    <span className="skeleton size-10 !rounded-full" />
                    <span className="skeleton w-32 h-4" />
                    <span className="skeleton w-16 h-5 ml-auto" />
                  </div>
                ))}
              </div>
            ) : board === "error" ? (
              <div role="alert" className="h-[340px] flex flex-col items-start justify-center gap-5">
                <p className="type-title">This leaderboard did not load.</p>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    setBoards({});
                    setAttempt(attempt + 1);
                  }}
                >
                  Try again
                </button>
              </div>
            ) : board.length === 0 ? (
              <div className="h-[340px] flex flex-col items-start justify-center gap-5">
                <p className="type-title">No scores yet. First place is open.</p>
                <RouteLink to={game.play} onNavigate={onNavigate} className="btn btn-primary">
                  Play {game.title}
                </RouteLink>
              </div>
            ) : (
              <ol>
                {board.slice(0, ROWS).map((p, i) => (
                  <li key={p.key} className="board-row">
                    <span className="score-lg !text-2xl w-6 shrink-0">{i + 1}</span>
                    <PlayerAvatar name={p.name} src={p.avatarUrl} size={40} />
                    {p.profile === undefined ? (
                      <span className="font-semibold min-w-0 wrap-anywhere">{p.name}</span>
                    ) : (
                      <RouteLink to="publicProfile" player={p.profile} onNavigate={onNavigate} className="font-semibold min-w-0 wrap-anywhere after:absolute after:inset-0">
                        {p.name}
                      </RouteLink>
                    )}
                    <span className="score-lg !text-2xl ml-auto shrink-0">
                      {p.value}
                      <span className="unit">{game.unit}</span>
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </div>
          <RouteLink to={game.board} onNavigate={onNavigate} className="btn btn-secondary mt-6">
            Full {game.title} leaderboard
          </RouteLink>
        </div>
      </div>
    </section>
  );
}
