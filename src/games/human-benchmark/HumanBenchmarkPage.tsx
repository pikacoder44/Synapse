import { useCallback } from "react";
import { GameBar } from "@/components/game/GameBar";
import { HumanBenchmarkGame } from "./HumanBenchmarkGame";

export interface HumanBenchmarkPageProps {
  onBackToHome: () => void;
  onNavigateLeaderboard?: () => void;
  onOpenLogin?: () => void;
}

export function HumanBenchmarkPage({
  onBackToHome,
  onNavigateLeaderboard,
  onOpenLogin,
}: HumanBenchmarkPageProps) {
  const handleOpenLeaderboard = useCallback(() => {
    if (onNavigateLeaderboard) {
      onNavigateLeaderboard();
    }
  }, [onNavigateLeaderboard]);

  return (
    <main
      data-game="human-benchmark"
      className="w-full max-w-[960px] mx-auto px-4 sm:px-6 lg:px-8 pt-2 pb-12"
    >
      <GameBar title={<h1>Human Benchmark</h1>} onBack={onBackToHome}>
        <button type="button" onClick={handleOpenLeaderboard} className="btn btn-ghost -mr-4">
          Leaderboard
        </button>
      </GameBar>
      <HumanBenchmarkGame onViewLeaderboard={handleOpenLeaderboard} onOpenLogin={onOpenLogin} />
    </main>
  );
}

export default HumanBenchmarkPage;
