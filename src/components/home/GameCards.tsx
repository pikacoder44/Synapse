import { Play } from "lucide-react";
import type { Bests, LauncherGame } from "./launcherData";
import { RouteLink, type Navigate } from "./RouteLink";

/** The games as covers. The whole cover plays; the leaderboard link sits above it. */
export function GameCards({ games, bests, onNavigate }: { games: LauncherGame[]; bests: Bests; onNavigate: Navigate }) {
  return (
    <ul className="covers">
      {games.map((g) => (
        <li key={g.id} data-tone={g.tone} className="cover home-rise">
          <picture className="contents">
            {g.id === "scale-guess" && <source media="(max-width: 639px)" srcSet="/assets/home/scale-m.webp" />}
            <img src={`/assets/home/${g.cover}.webp`} alt="" className="cover-art" />
          </picture>
          <div className="relative">
            <p className="type-ui">{g.skill}</p>
            <h3 className="cover-title">{g.title}</h3>
            <p className="mt-3 text-[17px] leading-snug font-medium max-w-[32ch]">{g.description}</p>
            <p className="type-ui mt-3">{bests[g.id] ? `Your best: ${bests[g.id]}` : g.scoring}</p>
          </div>
          <div className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1">
            <RouteLink to={g.play} onNavigate={onNavigate} className="cover-link" aria-label={`Play ${g.title}`}>
              <span className="btn btn-primary btn-lg">
                <Play className="size-4 fill-current" aria-hidden="true" />
                Play
              </span>
            </RouteLink>
            <RouteLink to={g.board} onNavigate={onNavigate} className="btn btn-ghost" aria-label={`Leaderboard for ${g.title}`}>
              Leaderboard
            </RouteLink>
          </div>
        </li>
      ))}
    </ul>
  );
}
