import { useEffect, useState } from "react";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { LAUNCHER_GAMES, type LauncherGame } from "@/components/home/launcherData";
import { Stage } from "@/components/home/Stage";
import { World } from "@/components/home/World";
import { Shelf } from "@/components/home/Shelf";
import { ScaleToy } from "@/components/home/toys/ScaleToy";
import { HueToy } from "@/components/home/toys/HueToy";
import { ReflexToy } from "@/components/home/toys/ReflexToy";
import { CategoryTiles } from "@/components/home/CategoryTiles";
import { Closing } from "@/components/home/Closing";
import { GameShortcuts } from "@/components/home/GameShortcuts";
import { useReducedMotion } from "@/motion/reducedMotion";
import type { ScaleCategoryId } from "@/data/scaleCategories";
import { useAuth } from "@/context/AuthContext";
import { getMyScores } from "@/lib/scoreApi";
import { getNotColorBlindPersonalBest } from "@/lib/notColorBlindApi";
import { getHumanBenchmarkPersonalBest } from "@/lib/humanBenchmarkApi";
import type { AppRoute } from "@/App";

const ROUTES: Record<string, { play: AppRoute; board: AppRoute; toy: () => React.ReactNode }> = {
  "scale-guess": { play: "scaleGuess", board: "scaleGuessLeaderboard", toy: () => <ScaleToy /> },
  "not-color-blind": { play: "notColorBlind", board: "notColorBlindLeaderboard", toy: () => <HueToy /> },
  "human-benchmark": { play: "humanBenchmark", board: "humanBenchmarkLeaderboard", toy: () => <ReflexToy /> },
};

interface HomePageProps {
  onNavigate: (route: AppRoute, param?: string | number, category?: ScaleCategoryId) => void;
  searchQuery: string;
  onClearSearch: () => void;
}

export function HomePage({ onNavigate, searchQuery, onClearSearch }: HomePageProps) {
  const { token } = useAuth();
  const [selectedGameId, setSelectedGameId] = useState<string>("scale-guess");
  const reduced = useReducedMotion();
  const [scaleGuessBest, setScaleGuessBest] = useState<{ token: string; score: number } | null>(null);

  useEffect(() => {
    if (!token) return;
    let ignore = false;
    getMyScores()
      .then((d) => {
        if (!ignore) setScaleGuessBest({ token, score: d.stats.bestScore });
      })
      .catch(() => {
        /* non-fatal: the row shows no best */
      });
    return () => {
      ignore = true;
    };
  }, [token]);

  // 0 means "no score yet" in all three sources
  const colorBest = getNotColorBlindPersonalBest();
  const reflexBest = getHumanBenchmarkPersonalBest();
  const bests: Record<string, string> = {};
  if (scaleGuessBest && scaleGuessBest.token === token && scaleGuessBest.score > 0) {
    bests["scale-guess"] = `${scaleGuessBest.score} / 500`;
  }
  if (colorBest > 0) bests["not-color-blind"] = `${colorBest} / 500`;
  if (reflexBest > 0) bests["human-benchmark"] = `${reflexBest} ms`;

  const q = searchQuery.toLowerCase().trim();
  const games = LAUNCHER_GAMES.filter((g) =>
    [g.title, g.caption, g.subtitle, g.categoryTag, ...g.tags].some((text) => text.toLowerCase().includes(q)),
  );

  const play = (g: LauncherGame) => onNavigate(ROUTES[g.id].play);
  const board = (g: LauncherGame) => onNavigate(ROUTES[g.id].board);

  return (
    <main className="w-full overflow-x-clip">
      {/* A search shows its results at once, without the stage above them */}
      {q ? (
        <h1 className="sr-only">Search results</h1>
      ) : (
        <Stage
          games={LAUNCHER_GAMES}
          activeId={selectedGameId}
          onSelect={setSelectedGameId}
          bests={bests}
          onPlay={play}
          onLeaderboard={board}
        />
      )}

      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-8 lg:py-10 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <motion.h2
          className="type-hero !text-[clamp(1.75rem,1rem+3vw,3.5rem)]"
          initial={reduced ? false : { fontStretch: "80%" }}
          whileInView={{ fontStretch: "125%" }}
          viewport={{ once: true }}
          transition={{ duration: 0.6 }}
        >
          Pick your test
        </motion.h2>
        <GameShortcuts games={games} onPlay={play} />
      </div>

      <div id="store-catalog">
        <LayoutGroup>
          <AnimatePresence initial={false}>
            {games.map((g, i) => (
              <World
                key={g.id}
                game={g}
                flip={i % 2 === 1}
                best={bests[g.id]}
                toy={ROUTES[g.id].toy()}
                onPlay={() => play(g)}
                onLeaderboard={() => board(g)}
                extra={
                  g.id === "scale-guess" && <CategoryTiles onPick={(category) => onNavigate("scaleGuess", undefined, category)} />
                }
              />
            ))}
          </AnimatePresence>
        </LayoutGroup>
        {games.length === 0 && (
          <div role="status" className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-16 flex flex-col items-start gap-4">
            <p className="type-title">No games match "{searchQuery.trim()}".</p>
            <button type="button" onClick={onClearSearch} className="btn btn-primary btn-lg">
              Clear search
            </button>
          </div>
        )}
      </div>

      <Shelf />
      <Closing onPlay={(route) => onNavigate(route)} />
    </main>
  );
}

export default HomePage;
