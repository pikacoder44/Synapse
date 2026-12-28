import type { ReactNode } from "react";
import { motion } from "motion/react";
import { Shape } from "@/components/common/Shape";
import { SPRING } from "@/motion/tokens";
import { RotateCw } from "lucide-react";
import { GameBar } from "@/components/game/GameBar";
import { GuestPrompt } from "@/components/game/GuestPrompt";
import { PlayerAvatar } from "@/components/common/PlayerAvatar";
import type { AppRoute } from "@/App";

export interface LeaderboardRow {
  key: string;
  name: string;
  handle?: string;
  avatarUrl?: string | null;
  when: string;
  value: number;
  unit: string;
  details: ReactNode;
  isYou: boolean;
  onOpen?: () => void;
}

interface LeaderboardProps {
  gameId: "scale-guess" | "not-color-blind" | "human-benchmark";
  /** How ties and ranks work, in one line. */
  rule: string;
  detailsLabel: string;
  valueLabel: string;
  status: "loading" | "ready" | "error";
  /** Already sorted. */
  rows: LeaderboardRow[];
  /** Signed-in player's standing. Set while loading too, to keep its row. */
  you?: { rank: number | null; detail?: string; onOpen?: () => void };
  refreshing: boolean;
  onRefresh: () => void;
  onNavigate: (route: AppRoute) => void;
  onBackToGame: () => void;
  /** Set for guests only. */
  onSignIn?: () => void;
}

const GAMES: { id: LeaderboardProps["gameId"]; name: string; route: AppRoute }[] = [
  { id: "scale-guess", name: "ScaleGuess", route: "scaleGuessLeaderboard" },
  { id: "not-color-blind", name: "Not Color Blind", route: "notColorBlindLeaderboard" },
  { id: "human-benchmark", name: "Human Benchmark", route: "humanBenchmarkLeaderboard" },
];

export function Leaderboard({
  gameId,
  rule,
  detailsLabel,
  valueLabel,
  status,
  rows,
  you,
  refreshing,
  onRefresh,
  onNavigate,
  onBackToGame,
  onSignIn,
}: LeaderboardProps) {
  const game = GAMES.find((g) => g.id === gameId)!;
  const isEmpty = status === "ready" && rows.length === 0;
  const best = Math.max(1, ...rows.map((r) => r.value));

  return (
    <main
      data-game={gameId}
      className="w-full max-w-[1040px] mx-auto px-4 sm:px-6 lg:px-8 pt-2 pb-12"
    >
      <GameBar
        title={
          <h1 className="type-title max-sm:text-[20px] max-[359px]:!text-[16px] max-sm:[font-stretch:100%]">
            <span className="sr-only">{game.name} </span>Leaderboard
          </h1>
        }
        onBack={onBackToGame}
        backLabel={`Back to ${game.name}`}
      >
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing || status === "loading"}
          aria-label="Refresh"
          className={`btn btn-ghost max-sm:w-11 max-sm:p-0 ${isEmpty ? "-mr-4" : ""}`}
        >
          <RotateCw className={`w-4 h-4 ${refreshing ? "animate-spin" : ""}`} />
          <span className="max-sm:hidden">Refresh</span>
        </button>
        {!isEmpty && (
          <button type="button" onClick={onBackToGame} className="btn btn-primary">
            Play
          </button>
        )}
      </GameBar>

      <nav aria-label="Leaderboards" className="tabs mt-3 max-sm:gap-1">
        {GAMES.map((g) => (
          <button
            key={g.id}
            type="button"
            className="tab max-sm:flex-1 max-sm:min-w-0 max-sm:px-0 max-sm:text-[13px] max-sm:leading-tight max-sm:whitespace-normal"
            aria-current={g.id === gameId ? "page" : undefined}
            onClick={() => onNavigate(g.route)}
          >
            {g.name}
            {g.id === gameId && <motion.span layoutId="board-ink" className="tab-ink" transition={SPRING} />}
          </button>
        ))}
      </nav>

      <p className="type-caption py-3 border-b">{rule}</p>

      {you && status !== "error" && (
        <div className="grid grid-cols-[1fr_auto] sm:flex items-center gap-x-4 min-h-16 py-2 border-b">
          <span className="type-ui">Your rank</span>
          {status === "loading" ? (
            <span className="skeleton late w-16 h-8" />
          ) : you.rank ? (
            <span className="readout-lg content-in">#{you.rank}</span>
          ) : (
            <span className="type-heading content-in">Unranked</span>
          )}
          {status === "ready" && you.detail && <span className="type-caption col-span-2 content-in">{you.detail}</span>}
          {you.onOpen && (
            <button
              type="button"
              onClick={you.onOpen}
              className="btn btn-ghost col-span-2 justify-self-start -ml-4 sm:ml-auto sm:-mr-4"
            >
              Your public profile
            </button>
          )}
        </div>
      )}

      {status === "loading" && (
        <div aria-busy="true" aria-label="Loading scores" role="status" className="late">
          {/* The podium and table header it becomes */}
          <div className="grid sm:grid-cols-3 gap-4 sm:gap-3 pt-6 pb-2 items-end">
            <div className="skeleton h-36 sm:h-52" />
            <div className="skeleton h-36 sm:h-64" />
            <div className="skeleton h-36 sm:h-44" />
          </div>
          <div className="h-[35px] border-b" />
          {Array.from({ length: 7 }, (_, i) => (
            <div key={i} className="h-16 border-b flex items-center gap-4">
              <span className="skeleton w-6 h-4" />
              <span className="skeleton w-8 h-8 !rounded-full" />
              <span className="skeleton w-32 h-4" />
              <span className="skeleton w-16 h-4 ml-auto" />
            </div>
          ))}
        </div>
      )}

      {status === "error" && (
        <div role="alert" className="content-in slab notch mt-6 border-t-8 border-destructive p-8 flex flex-col items-start gap-4">
          <p className="type-title">The leaderboard did not load.</p>
          <button type="button" onClick={onRefresh} aria-busy={refreshing} className="btn btn-primary min-w-32">
            {refreshing ? "Loading…" : "Try again"}
          </button>
        </div>
      )}

      {isEmpty && (
        <div className="content-in slab notch relative overflow-hidden mt-6 min-h-80 flex flex-col items-center justify-end gap-4 p-8 text-center">
          <div className="floor opacity-70" aria-hidden="true" />
          <Shape id={EMPTY_ART[gameId]} className="relative w-full h-36 text-primary" />
          <p className="relative type-title">No scores yet. Be the first.</p>
          <button type="button" onClick={onBackToGame} className="relative btn btn-primary btn-lg">
            Play
          </button>
        </div>
      )}

      {status === "ready" && rows.length > 0 && (
        <ol aria-label="Top three" className="content-in grid grid-cols-[minmax(0,1fr)] sm:grid-cols-3 gap-4 sm:gap-3 pt-6 pb-2 items-end">
          {rows.slice(0, 3).map((row, i) => (
            <PodiumStep key={row.key} row={row} rank={i + 1} />
          ))}
        </ol>
      )}

      {status === "ready" && rows.length > 3 && (
        <table className="content-in w-full text-left">
          <thead className="type-caption">
            <tr className="border-b">
              <th scope="col" className="py-2 font-[450]">
                <span className="max-sm:sr-only">Rank</span>
              </th>
              <th scope="col" className="py-2 font-[450]">
                Player
              </th>
              <th scope="col" className="py-2 font-[450] hidden sm:table-cell">
                {detailsLabel}
              </th>
              <th scope="col" className="py-2 font-[450] text-right">
                {valueLabel}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(3).map((row, i) => (
              <Row key={row.key} row={row} rank={i + 4} best={best} />
            ))}
          </tbody>
        </table>
      )}

      {onSignIn && status !== "loading" && (
        <div className="content-in mt-8">
          <GuestPrompt text="Sign in to save your scores to the leaderboard." onSignIn={onSignIn} />
        </div>
      )}
    </main>
  );
}

const EMPTY_ART = { "scale-guess": "trex", "not-color-blind": "light-bulb", "human-benchmark": "rabbit" };

// Phones stack 1-2-3; wider screens stand them 2-1-3
const STEP = [
  { order: "sm:order-2", height: "sm:min-h-64", edge: "oklch(0.83 0.14 85)" },
  { order: "sm:order-1", height: "sm:min-h-52", edge: "oklch(0.84 0.015 85)" },
  { order: "sm:order-3", height: "sm:min-h-44", edge: "oklch(0.66 0.1 50)" },
];

function PodiumStep({ row, rank }: { row: LeaderboardRow; rank: number }) {
  const step = STEP[rank - 1];
  const canOpen = !!row.onOpen;
  return (
    <motion.li
      layout="position"
      layoutDependency={rank}
      transition={SPRING}
      className={`slab notch relative min-w-0 grid grid-cols-[1.5rem_auto_minmax(0,1fr)] sm:flex sm:flex-col items-center sm:justify-center gap-x-3 gap-y-1 sm:gap-3 p-4 sm:text-center ${step.order} ${step.height} ${
        row.isYou ? "outline-2 outline-primary" : ""
      }`}
      style={{ borderTop: `8px solid ${step.edge}` }}
    >
      <span className="score-lg !text-2xl max-sm:row-span-2">{rank}</span>
      <span className="flex max-sm:row-span-2">
        <PlayerAvatar name={row.name} src={row.avatarUrl} size={40} />
      </span>
      <span className="min-w-0 sm:w-full">
        {canOpen ? (
          <button type="button" onClick={row.onOpen} className="type-ui !font-bold block w-full wrap-anywhere max-sm:text-left min-h-11 hover:underline">
            {row.name}
          </button>
        ) : (
          <span className="type-ui !font-bold block wrap-anywhere">{row.name}</span>
        )}
        <span className="type-caption block truncate">
          {row.isYou ? "You · " : ""}
          {row.when}
        </span>
        <span className="type-caption block">{row.details}</span>
      </span>
      <span className={`max-sm:col-start-3 whitespace-nowrap ${rank === 1 ? "score-lg !text-[40px] text-primary" : "score-lg"}`}>
        {row.value}
        <span className="unit text-sm">{row.unit}</span>
      </span>
    </motion.li>
  );
}

function Row({ row, rank, best }: { row: LeaderboardRow; rank: number; best: number }) {
  const canOpen = !!row.onOpen;

  return (
    <motion.tr
      // Re-sorting after a refresh slides rows into place
      layout="position"
      layoutDependency={rank}
      transition={SPRING}
      onClick={canOpen ? row.onOpen : undefined}
      className={`border-b h-16 transition-colors ${row.isYou ? "bg-card outline-2 -outline-offset-2 outline-primary" : ""} ${
        canOpen ? "cursor-pointer hover:bg-secondary" : ""
      }`}
    >
      <td className={`value text-sm text-soft ${row.isYou ? "pl-3" : ""}`}>
        <span className="block min-w-7 sm:min-w-10 pr-3">{rank}</span>
      </td>
      <td className="py-2 pr-4 max-w-0 w-full sm:w-2/5">
        <div className="flex items-center gap-3">
          <PlayerAvatar name={row.name} src={row.avatarUrl} size={32} />
          <div className="min-w-0">
            <div className={`type-ui font-semibold flex gap-2`}>
              {canOpen ? (
                // The click bubbles to the row, which opens the profile
                <button type="button" className="min-w-0 wrap-anywhere text-left cursor-pointer">
                  {row.name}
                </button>
              ) : (
                <span className="min-w-0 wrap-anywhere">{row.name}</span>
              )}
              {row.isYou && <span className="text-muted-foreground font-medium">You</span>}
            </div>
            <p className="type-caption truncate max-sm:hidden">
              {row.handle && `@${row.handle} · `}
              {row.when}
            </p>
            <div className="type-caption sm:hidden">{row.details}</div>
          </div>
        </div>
      </td>
      <td className="type-caption pr-4 hidden sm:table-cell">{row.details}</td>
      <td className={`relative isolate whitespace-nowrap text-right value text-lg pl-3 ${row.isYou ? "pr-3" : ""}`}>
        {/* Thin bar behind the number, relative to the largest value on the board */}
        <span
          aria-hidden="true"
          className="absolute right-0 bottom-2 -z-10 h-1 bg-primary"
          style={{ width: `${(row.value / best) * 100}%` }}
        />
        {row.value}
        <span className="unit">{row.unit}</span>
      </td>
    </motion.tr>
  );
}
