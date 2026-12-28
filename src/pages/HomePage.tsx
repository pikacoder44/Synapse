import { useEffect, useState } from "react";
import { Shuffle } from "lucide-react";
import { Account } from "@/components/home/Account";
import { Collections } from "@/components/home/Collections";
import { GameCards } from "@/components/home/GameCards";
import { Hero } from "@/components/home/Hero";
import { Leaderboards } from "@/components/home/Leaderboards";
import { LAUNCHER_GAMES, type Bests } from "@/components/home/launcherData";
import type { Navigate } from "@/components/home/RouteLink";
import { useAuth } from "@/context/AuthContext";
import { getMyScores } from "@/lib/scoreApi";
import { getNotColorBlindPersonalBest } from "@/lib/notColorBlindApi";
import { getHumanBenchmarkPersonalBest } from "@/lib/humanBenchmarkApi";

interface HomePageProps {
  onNavigate: Navigate;
  searchQuery: string;
  onClearSearch: () => void;
}

export function HomePage({ onNavigate, searchQuery, onClearSearch }: HomePageProps) {
  const { token } = useAuth();
  const [atTop, setAtTop] = useState(true);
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
  const bests: Bests = {};
  if (scaleGuessBest && scaleGuessBest.token === token && scaleGuessBest.score > 0) {
    bests["scale-guess"] = `${scaleGuessBest.score} / 500`;
  }
  if (colorBest > 0) bests["not-color-blind"] = `${colorBest} / 500`;
  if (reflexBest > 0) bests["human-benchmark"] = `${reflexBest} ms`;

  const q = searchQuery.toLowerCase().trim();
  if (q) {
    const games = LAUNCHER_GAMES.filter((g) => [g.title, g.skill, g.description, ...g.tags].some((text) => text.toLowerCase().includes(q)));
    return (
      <main className="home flex-1">
        <div className="wrap py-10 lg:py-14">
          <h1 className="section-title !text-[clamp(1.75rem,1rem+2.6vw,3rem)] wrap-anywhere">
            {games.length === 0 ? "No games match" : games.length === 1 ? "1 game matches" : `${games.length} games match`} “{searchQuery.trim()}”
          </h1>
          <p role="status" className="sr-only">
            {games.length === 1 ? "1 game" : `${games.length} games`}
          </p>
          <button type="button" onClick={onClearSearch} className="btn btn-secondary mt-6">
            Clear search
          </button>
          <div className="mt-10">
            <GameCards games={games} bests={bests} onNavigate={onNavigate} />
          </div>
        </div>
      </main>
    );
  }

  const surprise = () => onNavigate(LAUNCHER_GAMES[Math.floor(Math.random() * LAUNCHER_GAMES.length)].play);

  return (
    // At the very top the header lies on the key art (styles.css)
    <main data-top={atTop || undefined} className="home">
      <Hero onNavigate={onNavigate} onTop={setAtTop} />
      <section id="games" aria-labelledby="games-title" className="scroll-mt-20 pb-16 lg:pb-24">
        <div className="wrap">
          <div className="flex items-end justify-between gap-4 pb-6">
            <h2 id="games-title" className="section-title">Three ways to test yourself</h2>
            <button type="button" onClick={surprise} className="btn btn-secondary max-sm:hidden shrink-0">
              <Shuffle className="size-4" aria-hidden="true" />
              Surprise me
            </button>
          </div>
          <GameCards games={LAUNCHER_GAMES} bests={bests} onNavigate={onNavigate} />
          <button type="button" onClick={surprise} className="btn btn-secondary sm:hidden mt-6">
            <Shuffle className="size-4" aria-hidden="true" />
            Surprise me
          </button>
        </div>
      </section>
      <Collections onNavigate={onNavigate} />
      <Leaderboards onNavigate={onNavigate} />
      <Account bests={bests} onNavigate={onNavigate} />
    </main>
  );
}

export default HomePage;
