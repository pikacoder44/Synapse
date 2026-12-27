import { Shuffle } from "lucide-react";
import type { LauncherGame } from "./launcherData";

/** Ways in by what you want to train, or by chance. */
export function GameShortcuts({ games, onPlay }: { games: LauncherGame[]; onPlay: (game: LauncherGame) => void }) {
  if (!games.length) return null;
  const jump = (id: string) => {
    // Instant: no forced smooth scrolling. Focus follows, for keyboard and screen readers.
    document.getElementById(`game-${id}`)?.scrollIntoView({ block: "start" });
    document.getElementById(`world-${id}`)?.focus({ preventScroll: true });
  };
  return (
    <nav aria-label="Jump to a game" className="flex flex-wrap gap-2 sm:gap-3">
      {games.map((g) => (
        <button key={g.id} type="button" data-game={g.id} onClick={() => jump(g.id)} className="tile min-h-11 px-4 border-t-4 border-primary text-sm font-semibold">
          {g.skill}
        </button>
      ))}
      <button type="button" onClick={() => onPlay(games[Math.floor(Math.random() * games.length)])} className="btn btn-secondary">
        <Shuffle className="size-4" aria-hidden="true" />
        Surprise me
      </button>
    </nav>
  );
}
