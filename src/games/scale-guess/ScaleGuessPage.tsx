import { useState, useCallback, useEffect, type ReactNode } from "react";
import { Counter } from "@/motion/Counter";
import { loadSilhouette, useSilhouette } from "@/lib/silhouettes";
import { useGame } from "@/game/useGame";
import { useAuth } from "@/context/AuthContext";
import { useHeldMatch } from "@/lib/matchAtRisk";
import { ScaleGuessCanvas } from "./ScaleGuessCanvas";
import { ResultPanel } from "@/components/game/ResultPanel";
import { CategoryModal } from "./components/CategoryModal";
import { GameBar } from "@/components/game/GameBar";
import { RoundTicks } from "@/components/game/RoundTicks";
import { formatUnit } from "./utils/formatUnit";
import { SCALE_CATEGORIES, type ScaleCategoryId } from "@/data/scaleCategories";
import { generateSmartSession } from "./data/items";

interface ScaleGuessPageProps {
  onBackToHome: () => void;
  onNavigateLeaderboard?: () => void;
  initialCategory?: ScaleCategoryId;
}

export function ScaleGuessPage({
  onBackToHome,
  onNavigateLeaderboard,
  initialCategory,
}: ScaleGuessPageProps) {
  const [selectedCategory, setSelectedCategory] = useState<ScaleCategoryId | undefined>(initialCategory);
  // Ask for a category on entry, unless the link already chose one
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(() => initialCategory === undefined);
  const game = useGame();
  const { state } = game;
  const playing = state?.phase === "PLAYING";
  const { isAuthenticated } = useAuth();
  useHeldMatch(!isAuthenticated && !!state?.rounds.length);

  const refArt = useSilhouette(state?.puzzle.reference.svgUrl);
  const targetArt = useSilhouette(state?.puzzle.target.svgUrl);
  const ready = !!refArt.data && !!targetArt.data;

  // Fetch the whole match's files up front so later rounds appear at once
  const session = state?.sessionPuzzles;
  useEffect(() => {
    session?.forEach((p) => {
      for (const url of [p.reference.svgUrl, p.target.svgUrl]) {
        if (url) loadSilhouette(url).catch(() => {});
      }
    });
  }, [session]);

  const handleSelectCategory = useCallback(
    (catId: ScaleCategoryId | undefined) => {
      setSelectedCategory(catId);
      setIsCategoryModalOpen(false);
      game.restartGame(generateSmartSession({ category: catId }));
    },
    [game],
  );

  const handleOpenCategoryModal = useCallback(() => {
    setIsCategoryModalOpen(true);
  }, []);

  return (
    <main
      data-game="scale-guess"
      // A held key must not run through results
      onKeyDownCapture={(e) => {
        if (e.repeat && (e.key === "Enter" || e.key === " ")) e.preventDefault();
      }}
      className="w-full max-w-[960px] mx-auto px-4 sm:px-6 lg:px-8 pt-2 pb-12"
    >
      <GameBar title={<h1>ScaleGuess</h1>} onBack={onBackToHome}>
        <button
          type="button"
          id="game-leaderboard-cta"
          onClick={onNavigateLeaderboard}
          className="btn btn-ghost hidden sm:inline-flex"
        >
          Leaderboard
        </button>
        <button
          type="button"
          id="scaleguess-change-category-btn"
          onClick={handleOpenCategoryModal}
          title="Change category"
          className="btn btn-ghost min-w-11 px-2 sm:px-4 text-sm max-[359px]:px-1 max-[359px]:text-[13px] sm:text-[15px]"
        >
          {SCALE_CATEGORIES.find((c) => c.id === selectedCategory)?.shortLabel ?? (
            <span>
              All<span className="max-sm:sr-only"> categories</span>
            </span>
          )}
        </button>
        <button
          type="button"
          id="scaleguess-start-new-game-btn"
          onClick={handleOpenCategoryModal}
          className="btn btn-secondary px-2 sm:px-4 text-sm max-[359px]:px-1 max-[359px]:text-[13px] sm:text-[15px]"
        >
          New game
        </button>
      </GameBar>

      {/* The summary replaces the HUD and board; they stay mounted for the next match */}
      <div className={state?.phase === "FINISHED" ? "hidden" : ""}>
      <div className="h-9 mb-2 flex items-center justify-between">
        <RoundTicks
          current={state?.currentRound ?? 1}
          total={state?.totalRounds ?? 5}
          fills={state?.roundScores.map((n) => n / 100)}
        />
        <span className="score-lg !text-2xl max-[359px]:!text-[17px]">
          <span className="sr-only">Score </span>
          <Counter value={state?.totalScore ?? 0} /> <span className="text-muted-foreground">/ 500</span>
        </span>
      </div>

      {/* The Primary Game Board Canvas */}
      <ScaleGuessCanvas
        game={game}
        category={selectedCategory}
        isPickerOpen={isCategoryModalOpen}
        onOpenCategoryPicker={handleOpenCategoryModal}
      />
      </div>

      {playing ? (
        <div className="mt-1.5 sm:mt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <dl className="grid grid-cols-2 sm:flex gap-4 sm:gap-10 min-w-0">
            <SceneLabel term="Reference" swatch="bg-reference">
              {state.puzzle.reference.name}{" "}
              <span className="readout whitespace-nowrap">
                {formatUnit(state.puzzle.reference.actualMeasurement)}
              </span>
            </SceneLabel>
            <SceneLabel term="Target" swatch="bg-target">
              {state.puzzle.target.name}
              {state.puzzle.target.axis && (
                <span className="text-soft">, {state.puzzle.target.axis}</span>
              )}
            </SceneLabel>
          </dl>
          <button
            type="button"
            className="btn btn-primary btn-lg lock-btn shrink-0"
            disabled={!ready}
            onClick={(e) => {
              e.preventDefault();
              game.lockIn();
            }}
          >
            Lock in
          </button>
        </div>
      ) : (
        state && (
          <ResultPanel
            state={state}
            onNextRound={() => game.nextRound()}
            onPlayAgain={handleOpenCategoryModal}
            onNavigateLeaderboard={onNavigateLeaderboard}
          />
        )
      )}

      <CategoryModal
        isOpen={isCategoryModalOpen}
        selectedCategory={selectedCategory}
        onSelectCategory={handleSelectCategory}
        onClose={() => setIsCategoryModalOpen(false)}
        // After a finished match there is no round to go back to, so deal a new one
        onStart={() =>
          state?.phase === "FINISHED"
            ? handleSelectCategory(selectedCategory)
            : setIsCategoryModalOpen(false)
        }
      />
    </main>
  );
}

function SceneLabel({
  term,
  swatch,
  children,
}: {
  term: string;
  swatch: string;
  children: ReactNode;
}) {
  return (
    <div className="relative pl-3">
      <span className={`absolute left-0 inset-y-1 w-[3px] ${swatch}`} aria-hidden="true" />
      <dt className="type-caption">{term}</dt>
      <dd className="font-semibold leading-snug">{children}</dd>
    </div>
  );
}

export default ScaleGuessPage;
