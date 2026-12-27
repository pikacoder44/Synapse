import { useState, useCallback } from "react";
import { GameBar } from "@/components/game/GameBar";
import { NotColorBlindGame } from "./NotColorBlindGame";
import {
  getNotColorBlindPersonalBest,
  type NotColorBlindScoreRecord,
} from "@/lib/notColorBlindApi";

export interface NotColorBlindPageProps {
  onBackToHome: () => void;
  onNavigateLeaderboard?: () => void;
}

export function NotColorBlindPage({ onBackToHome, onNavigateLeaderboard }: NotColorBlindPageProps) {
  const [personalBest, setPersonalBest] = useState<number>(() => getNotColorBlindPersonalBest());

  const handleScoreSubmitted = useCallback((record: NotColorBlindScoreRecord) => {
    setPersonalBest((prev) => Math.max(prev, record.score));
  }, []);

  const handleOpenLeaderboard = useCallback(() => {
    if (onNavigateLeaderboard) {
      onNavigateLeaderboard();
    }
  }, [onNavigateLeaderboard]);

  return (
    <main
      data-game="not-color-blind"
      className="w-full max-w-[960px] mx-auto px-4 sm:px-6 lg:px-8 pt-2 pb-12"
    >
      <GameBar title={<h1>Not Color Blind</h1>} onBack={onBackToHome}>
        <button type="button" onClick={handleOpenLeaderboard} className="btn btn-ghost -mr-4">
          Leaderboard
        </button>
      </GameBar>
      <NotColorBlindGame
        personalBest={personalBest}
        onScoreSubmitted={handleScoreSubmitted}
        onOpenLeaderboard={handleOpenLeaderboard}
        onBackToHome={onBackToHome}
      />
    </main>
  );
}

export default NotColorBlindPage;
