import { useState, useEffect, useRef, useCallback, type MouseEvent, type ReactNode } from "react";
import { GuestPrompt } from "@/components/game/GuestPrompt";
import { useHeldMatch } from "@/lib/matchAtRisk";
import { MatchStage } from "@/components/result/MatchStage";
import { ArcadeButton } from "@/components/common/ArcadeButton";
import { useSequence } from "@/motion/useSequence";
import { Meter } from "@/components/game/Meter";
import { RoundTicks } from "@/components/game/RoundTicks";
import {
  type GamePhase,
  type TargetColor,
  type RoundResult,
  TARGET_COLORS,
  getReflexRating,
} from "./types";
import {
  submitHumanBenchmarkScore,
  getHumanBenchmarkPersonalBest,
} from "@/lib/humanBenchmarkApi";
import { newSubmissionId } from "@/lib/apiConfig";
import { useAuth } from "@/context/AuthContext";

const TOTAL_ROUNDS = 5;
/** End of the reaction rule in ms: 400, or the next full hundred for slower times. */
const scaleFor = (ms: number) => Math.max(400, Math.ceil(ms / 100) * 100);
const TAP_GUARD_MS = 350;

// One box for every phase, so nothing jumps between them
const FRAME =
  "h-[clamp(320px,calc(100svh-300px),520px)] sm:h-[clamp(320px,calc(100svh-300px),720px)] rounded-lg overflow-hidden select-none";
const SURFACE = `${FRAME} flex flex-col items-center justify-center p-6 text-center`;
const ACTIONS = "mt-3 min-h-12 flex flex-col sm:flex-row sm:items-center justify-between gap-3";

export interface HumanBenchmarkGameProps {
  onViewLeaderboard: () => void;
  onOpenLogin?: () => void;
}

interface PendingBenchmarkMatch {
  averageMs: number;
  rounds: number[];
}

export function HumanBenchmarkGame({
  onViewLeaderboard,
}: HumanBenchmarkGameProps) {
  const { user, token, isAuthenticated, openLogin } = useAuth();

  const [phase, setPhase] = useState<GamePhase>("IDLE");
  const [currentRound, setCurrentRound] = useState<number>(1);
  const [targetColor, setTargetColor] = useState<TargetColor>(TARGET_COLORS[0]);
  const [roundResults, setRoundResults] = useState<RoundResult[]>([]);
  const [latestRoundResult, setLatestRoundResult] = useState<RoundResult | null>(null);
  useHeldMatch(!isAuthenticated && roundResults.length > 0);

  // High-resolution timer refs to prevent React state latency
  const readyStartTimeRef = useRef<number>(0);
  const anticipationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Final match submission state
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isScoreSaved, setIsScoreSaved] = useState<boolean>(false);
  const [saveFailed, setSaveFailed] = useState<boolean>(false);
  const [isPersonalBest, setIsPersonalBest] = useState<boolean>(false);
  const [personalBest, setPersonalBest] = useState<number>(() => getHumanBenchmarkPersonalBest());
  const [pendingMatchData, setPendingMatchData] = useState<PendingBenchmarkMatch | null>(null);

  // One id for the match on screen; Start makes the next one
  const matchIdRef = useRef(newSubmissionId());

  // Cleanup pending timer on unmount
  useEffect(() => {
    return () => {
      if (anticipationTimerRef.current) {
        clearTimeout(anticipationTimerRef.current);
      }
    };
  }, []);

  /**
   * Start a specific round (1 to 5).
   * Picks a random target color and sets a 2.0s - 5.0s random delay before flashing.
   */
  const startRound = useCallback((roundNum: number) => {
    if (anticipationTimerRef.current) {
      clearTimeout(anticipationTimerRef.current);
    }

    // Pick a random target color
    const nextColor = TARGET_COLORS[Math.floor(Math.random() * TARGET_COLORS.length)];
    setTargetColor(nextColor);
    setCurrentRound(roundNum);
    setPhase("WAITING");

    // Random delay between 2000ms and 5000ms
    const randomDelay = Math.floor(2000 + Math.random() * 3000);

    anticipationTimerRef.current = setTimeout(() => {
      readyStartTimeRef.current = performance.now();
      setPhase("READY");
    }, randomDelay);
  }, []);

  /**
   * Start the complete 5-round match from Round 1.
   */
  const handleStartGame = () => {
    matchIdRef.current = newSubmissionId();
    setRoundResults([]);
    setLatestRoundResult(null);
    setIsPersonalBest(false);
    setIsScoreSaved(false);
    setSaveFailed(false);
    setPendingMatchData(null);
    startRound(1);
  };

  /**
   * Handle user action (mouse down / touch start / key press).
   * Minimum input latency via direct pointer events.
   */
  const handleInputTrigger = useCallback(() => {
    if (phase === "WAITING") {
      // False start! Clicked before the trigger flash
      if (anticipationTimerRef.current) {
        clearTimeout(anticipationTimerRef.current);
      }
      setPhase("FALSE_START");
      return;
    }

    if (phase === "READY") {
      // Calculate reaction latency with high-resolution performance.now()
      const now = performance.now();
      const reactionMs = Math.round(now - readyStartTimeRef.current);
      // Under 100 ms is a guess, not a reaction; the server refuses it (server/src/validate.ts)
      if (reactionMs < 100) {
        setPhase("FALSE_START");
        return;
      }
      const ratingInfo = getReflexRating(reactionMs);

      const result: RoundResult = {
        roundNumber: currentRound,
        targetColor,
        reactionMs,
        rating: ratingInfo.rating,
        ratingEmoji: ratingInfo.emoji,
        ratingColor: ratingInfo.color,
        timestamp: Date.now(),
      };

      const updatedResults = [...roundResults, result];
      setRoundResults(updatedResults);
      setLatestRoundResult(result);

      // The last time is shown like the others; the summary follows from its button
      setPhase("ROUND_RESULT");

      if (currentRound >= TOTAL_ROUNDS) {
        // Match completed! Calculate average
        const averageMs = Math.round(
          updatedResults.reduce((acc, r) => acc + r.reactionMs, 0) / updatedResults.length
        );
        const roundsList = updatedResults.map((r) => r.reactionMs);

        // If user is unauthenticated / guest, skip calling POST score API and cache pending match
        if (!isAuthenticated || !token || !user) {
          setPendingMatchData({ averageMs, rounds: roundsList });
          setIsSubmitting(false);
          return;
        }

        setIsSubmitting(true);
        submitHumanBenchmarkScore(
          {
            userId: user?.id ? String(user.id) : null,
            playerName: user?.name || user?.username || "Player",
            averageReactionMs: averageMs,
            rounds: roundsList,
            submissionId: matchIdRef.current,
          }
        )
          .then((res) => {
            setIsScoreSaved(true);
            // The API client keeps the score on this device when the request fails
            setSaveFailed(Boolean(res.offlineFallback));
            setPendingMatchData(null);
            if (res.isPersonalBest) {
              setIsPersonalBest(true);
              setPersonalBest(averageMs);
            }
          })
          .catch((err) => {
            console.warn("Failed to submit score:", err);
            setSaveFailed(true);
          })
          .finally(() => {
            setIsSubmitting(false);
          });
      }
    }
  }, [phase, currentRound, targetColor, roundResults, user, token, isAuthenticated]);

  // Auto-submit pending completed match if user signs in while on MATCH_SUMMARY
  useEffect(() => {
    if (isAuthenticated && token && user && pendingMatchData && phase === "MATCH_SUMMARY") {
      setIsSubmitting(true);
      submitHumanBenchmarkScore(
        {
          userId: user?.id ? String(user.id) : null,
          playerName: user?.name || user?.username || "Player",
          averageReactionMs: pendingMatchData.averageMs,
          rounds: pendingMatchData.rounds,
          submissionId: matchIdRef.current,
        }
      )
        .then((res) => {
          setIsScoreSaved(true);
          setSaveFailed(Boolean(res.offlineFallback));
          setPendingMatchData(null);
          if (res.isPersonalBest) {
            setIsPersonalBest(true);
            setPersonalBest(pendingMatchData.averageMs);
          }
        })
        .catch((err) => {
          console.warn("Failed to auto-submit score upon login:", err);
          setSaveFailed(true);
        })
        .finally(() => {
          setIsSubmitting(false);
        });
    }
  }, [isAuthenticated, token, user, pendingMatchData, phase]);

  /**
   * Global keyboard Spacebar handler for low-latency testing.
   */
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.code === "Space") {
        if (phase === "WAITING" || phase === "READY") {
          e.preventDefault();
          handleInputTrigger();
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [phase, handleInputTrigger]);

  // Derived metrics for match summary
  const averageReactionMs =
    roundResults.length > 0
      ? Math.round(roundResults.reduce((acc, r) => acc + r.reactionMs, 0) / roundResults.length)
      : 0;

  const fastestRoundMs =
    roundResults.length > 0
      ? Math.min(...roundResults.map((r) => r.reactionMs))
      : 0;

  // One scale for the whole summary, so its bars can be compared
  const summaryScale = scaleFor(Math.max(...roundResults.map((r) => r.reactionMs)));

  const finalRating = getReflexRating(averageReactionMs);

  // Keep the keyboard in the game: each phase offers its primary action first
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    rootRef.current
      ?.querySelector<HTMLElement>(".btn-primary")
      ?.focus({ preventScroll: true });
  }, [phase]);

  const isPlaying = phase !== "IDLE" && phase !== "MATCH_SUMMARY";
  const best = isPersonalBest ? "New personal best. " : "";
  const status = isSubmitting
    ? { text: "Saving score" }
    : saveFailed
      ? {
          text: `${best}Score not saved to the leaderboard. Check your connection.`,
          isError: true,
        }
      : isScoreSaved
        ? { text: `${best}Score saved` }
        : null;

  return (
    <div
      ref={rootRef}
      // A held key must not run through the phases
      onKeyDown={(e) => {
        if (e.repeat && (e.key === "Enter" || e.key === " ")) e.preventDefault();
      }}
    >
      <div className="h-9 mb-2 flex items-center justify-between">
        {isPlaying ? (
          <RoundTicks
            current={currentRound}
            total={TOTAL_ROUNDS}
            // Faster is fuller: 150 ms fills the block, 500 ms leaves a sliver
            fills={roundResults.map((r) => (500 - r.reactionMs) / 350)}
          />
        ) : (
          <span className="type-caption">5 rounds</span>
        )}
        {personalBest > 0 && (
          <span className="type-caption">
            Best <span className="readout text-foreground">{personalBest} ms</span>
          </span>
        )}
      </div>

      {phase === "IDLE" && (
        <>
          <div className={`${SURFACE} relative bg-well gap-6 [@media(max-height:760px)]:gap-2 border-b-8 border-edge`}>
            <div className="floor opacity-70" aria-hidden="true" />
            <ArcadeButton label="Go" className="anim-drop !w-[clamp(180px,32vw,300px)] [@media(max-height:760px)]:!w-32" />
            <div className="relative">
              <h2 className="type-hero !text-[clamp(1.75rem,1rem+3vw,3.25rem)] [@media(max-height:760px)]:!text-[1.75rem] max-w-[18ch]">
                Hit the screen the instant it changes color
              </h2>
              <p className="type-body mt-4 [@media(max-height:760px)]:mt-2 mx-auto">
                Click, tap or press Space. Five rounds, ranked by your average.
              </p>
            </div>
          </div>
          <div className={`${ACTIONS} sm:justify-end`}>
            <button
              type="button"
              id="play-human-benchmark-btn"
              onClick={handleStartGame}
              className="btn btn-primary btn-lg"
            >
              Start
            </button>
          </div>
        </>
      )}

      {phase === "WAITING" && (
        <>
          <div
            onMouseDown={handleInputTrigger}
            onTouchStart={handleInputTrigger}
            className={`${SURFACE} bg-well cursor-pointer`}
          >
            <h2 className="type-title sm:text-4xl">Wait for {targetColor.name}</h2>
          </div>
          <div className={ACTIONS}>
            <p className="type-caption">Too early counts as a false start</p>
          </div>
        </>
      )}

      {/* The stimulus: solid from its first frame. Never animate this element. */}
      {phase === "READY" && (
        <>
          <div
            onMouseDown={handleInputTrigger}
            onTouchStart={handleInputTrigger}
            style={{ backgroundColor: targetColor.hex }}
            className={`${SURFACE} cursor-pointer`}
          >
            <span className="text-background font-extrabold text-[clamp(4rem,12vw,8rem)] leading-none [font-stretch:112%]">
              Now
            </span>
          </div>
          <div className={ACTIONS} />
        </>
      )}

      {phase === "FALSE_START" && (
        <TapGuard key="false-start">
          <div className={`${SURFACE} bg-card border-t-8 border-destructive`} role="alert">
            <h2 className="type-hero text-destructive anim-shake">Too early</h2>
            <p className="type-body mt-4">Wait for the color to change.</p>
          </div>
          <div className={`${ACTIONS} sm:justify-end`}>
            <button
              type="button"
              onClick={() => startRound(currentRound)}
              className="btn btn-primary btn-lg"
            >
              Try again
            </button>
          </div>
        </TapGuard>
      )}

      {phase === "ROUND_RESULT" && latestRoundResult && (
        <TapGuard key="round-result">
          <RoundReveal key={roundResults.length} results={roundResults} />
          <div className={ACTIONS}>
            <p className="type-caption">{latestRoundResult.targetColor.name}</p>
            <button
              type="button"
              onClick={() => (currentRound >= TOTAL_ROUNDS ? setPhase("MATCH_SUMMARY") : startRound(currentRound + 1))}
              className="btn btn-primary btn-lg"
            >
              {currentRound >= TOTAL_ROUNDS ? "See results" : "Next round"}
            </button>
          </div>
        </TapGuard>
      )}

      {phase === "MATCH_SUMMARY" && (
        <TapGuard key="summary">
          <MatchStage
            title={finalRating.rating}
            description={finalRating.description}
            value={averageReactionMs}
            max={summaryScale}
            unit="ms average"
            // All five start together; the fastest round finishes first
            bars={roundResults.map((r) => ({
              fill: r.reactionMs / summaryScale,
              label: String(r.reactionMs),
              best: r.reactionMs === fastestRoundMs,
            }))}
            barDurations={roundResults.map((r) => r.reactionMs * 3)}
            personalBest={isPersonalBest}
            celebrate={isPersonalBest || averageReactionMs < 190}
            metrics={[
              { label: "Fastest round", value: String(fastestRoundMs), unit: "ms" },
              ...(personalBest > 0
                ? [{ label: "Best average", value: String(personalBest), unit: "ms" }]
                : []),
            ]}
            status={status}
            guestPrompt={
              !isAuthenticated &&
              !isScoreSaved && (
                <GuestPrompt
                  text="Sign in to save this score to the leaderboard."
                  onSignIn={openLogin}
                />
              )
            }
            onPlayAgain={handleStartGame}
            onLeaderboard={onViewLeaderboard}
          >
            <ol>
              {roundResults.map((r) => {
                const isFastest = r.reactionMs === fastestRoundMs;
                return (
                  <li
                    key={r.roundNumber}
                    className={`flex items-center gap-3 sm:gap-4 min-h-14 py-2 border-b ${isFastest ? "" : "text-soft"}`}
                  >
                    <span className="readout text-sm text-muted-foreground w-3">
                      {r.roundNumber}
                    </span>
                    <span
                      className="w-3 h-3 shrink-0"
                      style={{ backgroundColor: r.targetColor.hex }}
                      aria-hidden="true"
                    />
                    <div className="flex-1 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4">
                      <span className="type-ui sm:w-32">{r.targetColor.name}</span>
                      <div className="sm:flex-1">
                        <Meter value={r.reactionMs} max={summaryScale} />
                      </div>
                    </div>
                    <span className="w-20 text-right">
                      <span className="readout text-base whitespace-nowrap">
                        {r.reactionMs}
                        <span className="unit">ms</span>
                      </span>
                      {isFastest && <span className="type-caption block">Fastest</span>}
                    </span>
                  </li>
                );
              })}
            </ol>
          </MatchStage>
        </TapGuard>
      )}
    </div>
  );
}

function RoundReveal({ results }: { results: RoundResult[] }) {
  const latest = results[results.length - 1];
  const scale = scaleFor(latest.reactionMs);
  const barScale = scaleFor(Math.max(...results.map((r) => r.reactionMs)));
  const fastest = Math.min(...results.map((r) => r.reactionMs));
  // 1: marker travels, 2: rating, 3: previous rounds
  const { stage, skipped } = useSequence([150, 350, 500]);
  const shown = (n: number) => `reveal ${stage >= n ? "in" : ""}`;

  return (
    <div className={`${SURFACE} bg-card ${skipped ? "seq-skip" : ""}`}>
      {/* A measurement, so it is printed at once rather than counted */}
      <p className="score-xl anim-land !origin-center">
        {latest.reactionMs}
        <span className="unit text-[max(13px,0.25em)]">ms</span>
      </p>
      <h2 className={`type-title mt-2 ${shown(2)}`}>{latest.rating}</h2>
      <div className="w-full max-w-[480px] mt-6" aria-hidden="true">
        <div className="@container relative h-4 bg-well rounded-sm">
          <span
            className="absolute -inset-y-1.5 left-0 w-2 -ml-1 bg-primary transition-transform duration-(--dur-slow) ease-(--ease-out)"
            style={{ transform: `translateX(${stage >= 1 ? (latest.reactionMs / scale) * 100 : 0}cqw)` }}
          />
        </div>
        <div className="flex justify-between mt-2 value text-[13px] text-muted-foreground">
          <span>0</span>
          <span>{scale} ms</span>
        </div>
      </div>
      <ol className={`mt-4 flex items-end gap-3 h-20 ${shown(3)}`} aria-label="Rounds so far">
        {results.map((r, i) => (
          <li key={r.roundNumber} className="flex flex-col items-center justify-end h-full gap-1">
            <span
              className={`w-8 rounded-sm ${r.reactionMs === fastest ? "bg-primary" : "bg-input"} ${i === results.length - 1 && stage >= 3 ? "bar-rise" : ""}`}
              style={{ height: `${(r.reactionMs / barScale) * 44}px` }}
            />
            <span className="value text-[13px]">{r.reactionMs}</span>
          </li>
        ))}
      </ol>
      <p className={`type-caption ${shown(3)}`}>Fastest so far: {fastest} ms</p>
    </div>
  );
}

/**
 * The surface reacts on touchstart, so the browser's own click lands on whatever
 * replaced it. Drop clicks that arrive too soon after this content appeared.
 */
function TapGuard({ children }: { children: ReactNode }) {
  const shownAt = useRef(0);
  useEffect(() => {
    shownAt.current = performance.now();
  }, []);

  const dropEarlyClick = (e: MouseEvent) => {
    if (performance.now() - shownAt.current < TAP_GUARD_MS) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  return <div onClickCapture={dropEarlyClick}>{children}</div>;
}

export default HumanBenchmarkGame;
