import { useState, useEffect, useCallback, useRef, useMemo, type ReactNode } from "react";
import { X } from "lucide-react";
import { Dialog } from "@/components/common/Dialog";
import { GuestPrompt } from "@/components/game/GuestPrompt";
import { useHeldMatch } from "@/lib/matchAtRisk";
import { MatchStage } from "@/components/result/MatchStage";
import { useSequence } from "@/motion/useSequence";
import { Counter } from "@/motion/Counter";
import { RoundTicks } from "@/components/game/RoundTicks";
import type { ColorHSB, GamePhase, ScoreBreakdown, NotColorBlindRoundRecord } from "./types";
import {
  randomTargetHsb,
  randomPredictionHsb,
  hsbToCss,
  hsbToHex,
  calculateColorScore,
  isLightColor,
} from "./color";
import { VerticalSlider } from "./VerticalSlider";
import { newSubmissionId } from "@/lib/apiConfig";
import { useAuth } from "@/context/AuthContext";
import {
  submitNotColorBlindScore,
  type NotColorBlindScoreRecord,
} from "@/lib/notColorBlindApi";

const TOTAL_ROUNDS = 5;
const MEMORIZE_DURATION_MS = 5000; // 5.00 seconds precision countdown
const RECALL_DURATION_SECONDS = 60;

// One box for every phase, so nothing jumps between them
const SURFACE = 
  "h-[clamp(280px,calc(100svh-340px),460px)] sm:h-[clamp(280px,calc(100svh-340px),680px)]";

export interface ScoreSubmissionState {
  isSubmitting: boolean;
  isSubmitted: boolean;
  isPersonalBest: boolean;
  isOffline: boolean;
  error: string | null;
}

interface PendingMatchScore {
  completedRounds: NotColorBlindRoundRecord[];
  matchScore: number;
}

interface NotColorBlindGameProps {
  personalBest: number;
  onPhaseChange?: (phase: GamePhase) => void;
  onScoreSubmitted?: (record: NotColorBlindScoreRecord, isPersonalBest: boolean) => void;
  onOpenLeaderboard?: () => void;
  onBackToHome?: () => void;
}

export function NotColorBlindGame({
  personalBest,
  onPhaseChange,
  onScoreSubmitted,
  onOpenLeaderboard,
  onBackToHome,
}: NotColorBlindGameProps) {
  // Auth context for identity, authentication state, and modal trigger
  const { user, token, isAuthenticated, openLogin } = useAuth();
  const [pendingMatchScore, setPendingMatchScore] = useState<PendingMatchScore | null>(null);

  // Multi-Round Match State
  const [currentRound, setCurrentRound] = useState<number>(1);
  const [roundScores, setRoundScores] = useState<number[]>([]);
  const [rounds, setRounds] = useState<NotColorBlindRoundRecord[]>([]);
  useHeldMatch(!isAuthenticated && rounds.length > 0);
  const [totalScore, setTotalScore] = useState<number>(0);

  // Active round state
  const [phase, setPhase] = useState<GamePhase>("IDLE");
  const [targetColor, setTargetColor] = useState<ColorHSB | null>(null);
  const activeTargetColorRef = useRef<ColorHSB | null>(null);
  const [prediction, setPrediction] = useState<ColorHSB>(() => randomPredictionHsb());
  const [memorizeRemainingMs, setMemorizeRemainingMs] = useState(MEMORIZE_DURATION_MS);
  const [recallSeconds, setRecallSeconds] = useState(RECALL_DURATION_SECONDS);
  const [roundResult, setRoundResult] = useState<ScoreBreakdown | null>(null);

  // Time tracking
  const recallStartTimeRef = useRef<number>(0);
  const [timeTakenSeconds, setTimeTakenSeconds] = useState<number>(0);

  // Submission state for final match
  const [submissionState, setSubmissionState] = useState<ScoreSubmissionState>({
    isSubmitting: false,
    isSubmitted: false,
    isPersonalBest: false,
    isOffline: false,
    error: null,
  });

  // Notify parent of phase change
  useEffect(() => {
    onPhaseChange?.(phase);
  }, [phase, onPhaseChange]);

  // Start Game: Closes instruction modal, generates first target, begins Phase 1 (MEMORIZE)
  const handleStartGame = useCallback(() => {
    const firstTarget = Object.freeze(randomTargetHsb());
    activeTargetColorRef.current = firstTarget;
    setTargetColor(firstTarget);
    setPrediction(randomPredictionHsb());
    setMemorizeRemainingMs(MEMORIZE_DURATION_MS);
    setRecallSeconds(RECALL_DURATION_SECONDS);
    setRoundResult(null);
    setTimeTakenSeconds(0);
    setPhase("MEMORIZE");
  }, []);

  // Transition to RECALL phase
  const startRecallPhase = useCallback(() => {
    setPrediction(randomPredictionHsb());
    setRecallSeconds(RECALL_DURATION_SECONDS);
    recallStartTimeRef.current = performance.now();
    setPhase("RECALL");
  }, []);

  // Memorization Stage 5.00-to-0.00 Precision Countdown
  useEffect(() => {
    if (phase !== "MEMORIZE" || !targetColor) return;

    let animId: number;
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const remaining = Math.max(0, MEMORIZE_DURATION_MS - elapsed);
      setMemorizeRemainingMs(remaining);

      if (remaining <= 0) {
        startRecallPhase();
      } else {
        animId = requestAnimationFrame(tick);
      }
    };

    animId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animId);
  }, [phase, targetColor, startRecallPhase]);

  // One id for the match on screen; Play again makes the next one
  const matchIdRef = useRef(newSubmissionId());

  // Submit final cumulative match score to API
  const submitFinalMatchScore = useCallback(
    async (completedRounds: NotColorBlindRoundRecord[], matchScore: number) => {
      if (completedRounds.length === 0) return;

      // If user is unauthenticated / guest, skip calling POST score API and cache pending match
      if (!isAuthenticated || !token || !user) {
        setPendingMatchScore({ completedRounds, matchScore });
        setSubmissionState({
          isSubmitting: false,
          isSubmitted: false,
          isPersonalBest: false,
          isOffline: false,
          error: null,
        });
        return;
      }

      setSubmissionState({
        isSubmitting: true,
        isSubmitted: false,
        isPersonalBest: false,
        isOffline: false,
        error: null,
      });

      const totalTime = completedRounds.reduce((acc, r) => acc + r.timeTakenSeconds, 0);
      const avgRecallTime = Number((totalTime / completedRounds.length).toFixed(2));
      const lastRound = completedRounds[completedRounds.length - 1];

      try {
        const playerName = user?.name || user?.username || "Player";
        const userId = user?.id ? String(user.id) : null;

        const res = await submitNotColorBlindScore(
          {
            submissionId: matchIdRef.current,
            rounds: completedRounds.map(({ targetHsb, predictedHsb, timeTakenSeconds }) => ({ targetHsb, predictedHsb, timeTakenSeconds })),
            userId,
            playerName,
            score: matchScore,
            targetHsb: lastRound.targetHsb,
            predictedHsb: lastRound.predictedHsb,
            timeTakenSeconds: avgRecallTime,
          }
        );

        setSubmissionState({
          isSubmitting: false,
          isSubmitted: true,
          isPersonalBest: Boolean(res.isPersonalBest),
          isOffline: Boolean(res.offlineFallback),
          error: null,
        });
        setPendingMatchScore(null);

        onScoreSubmitted?.(res.scoreRecord, Boolean(res.isPersonalBest));
      } catch (err: unknown) {
        // Refused: do not send it again
        setPendingMatchScore(null);
        setSubmissionState({
          isSubmitting: false,
          isSubmitted: false,
          isPersonalBest: false,
          isOffline: false,
          error: err instanceof Error ? err.message : "Failed to record match score",
        });
      }
    },
    [user, token, isAuthenticated, onScoreSubmitted]
  );

  // Auto-submit pending completed match if user logs in on MATCH_SUMMARY screen
  useEffect(() => {
    if (isAuthenticated && token && user && pendingMatchScore && phase === "MATCH_SUMMARY") {
      submitFinalMatchScore(pendingMatchScore.completedRounds, pendingMatchScore.matchScore);
    }
  }, [isAuthenticated, token, user, pendingMatchScore, phase, submitFinalMatchScore]);

  // Lock in guess and transition to ROUND_RESULT phase
  const handleLockIn = useCallback(() => {
    const activeTarget = activeTargetColorRef.current ?? targetColor;
    if (phase !== "RECALL" || !activeTarget) return;

    // Calculate final timeTakenSeconds used during the recall phase
    const elapsedSec =
      recallStartTimeRef.current > 0
        ? (performance.now() - recallStartTimeRef.current) / 1000
        : Math.max(0.1, RECALL_DURATION_SECONDS - recallSeconds);
    // A hidden tab can suspend the countdown, so the wall clock may exceed the recall minute
    const finalTime = Math.min(RECALL_DURATION_SECONDS, Math.max(0.1, Number(elapsedSec.toFixed(2))));
    setTimeTakenSeconds(finalTime);

    const scoreBreakdown = calculateColorScore(activeTarget, prediction);
    setRoundResult(scoreBreakdown);

    const newRoundRecord: NotColorBlindRoundRecord = {
      round: currentRound,
      targetHsb: activeTarget,
      predictedHsb: prediction,
      score: scoreBreakdown.score,
      scoreBreakdown,
      timeTakenSeconds: finalTime,
    };

    const nextRounds = [...rounds, newRoundRecord];
    const nextScores = [...roundScores, scoreBreakdown.score];
    const nextTotal = totalScore + scoreBreakdown.score;

    setRounds(nextRounds);
    setRoundScores(nextScores);
    setTotalScore(nextTotal);

    setPhase("ROUND_RESULT");
  }, [
    phase,
    recallSeconds,
    targetColor,
    prediction,
    currentRound,
    rounds,
    roundScores,
    totalScore,
  ]);

  // Advance to next round (Rounds 1 -> 4)
  const handleNextRound = useCallback(() => {
    if (currentRound >= TOTAL_ROUNDS) return;

    const nextTarget = Object.freeze(randomTargetHsb());
    activeTargetColorRef.current = nextTarget;
    setCurrentRound((prev) => prev + 1);
    setTargetColor(nextTarget);
    setPrediction(randomPredictionHsb());
    setMemorizeRemainingMs(MEMORIZE_DURATION_MS);
    setRecallSeconds(RECALL_DURATION_SECONDS);
    setRoundResult(null);
    setTimeTakenSeconds(0);
    setPhase("MEMORIZE");
  }, [currentRound]);

  // Transition from Round 5 result to MATCH_SUMMARY & auto-submit
  const handleViewFinalResults = useCallback(() => {
    setPhase("MATCH_SUMMARY");
    submitFinalMatchScore(rounds, totalScore);
  }, [rounds, totalScore, submitFinalMatchScore]);

  // Reset to a brand new 5-round game match
  const handlePlayAgain = useCallback(() => {
    matchIdRef.current = newSubmissionId();
    setCurrentRound(1);
    setRoundScores([]);
    setRounds([]);
    setTotalScore(0);
    const newTarget = Object.freeze(randomTargetHsb());
    activeTargetColorRef.current = newTarget;
    setTargetColor(newTarget);
    setPrediction(randomPredictionHsb());
    setMemorizeRemainingMs(MEMORIZE_DURATION_MS);
    setRecallSeconds(RECALL_DURATION_SECONDS);
    setRoundResult(null);
    setTimeTakenSeconds(0);
    setPendingMatchScore(null);
    setSubmissionState({
      isSubmitting: false,
      isSubmitted: false,
      isPersonalBest: false,
      isOffline: false,
      error: null,
    });
    setPhase("MEMORIZE");
  }, []);

  const handleLockInRef = useRef(handleLockIn);
  useEffect(() => {
    handleLockInRef.current = handleLockIn;
  });

  // 1-Minute Recall Timer (auto-locks in when expired)
  useEffect(() => {
    if (phase !== "RECALL") return;

    const timer = setInterval(() => {
      setRecallSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          handleLockInRef.current();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [phase]);

  // Keyboard shortcuts (Enter to Start / Lock In / Advance / Play Again, Escape to Back)
  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      // Controls and dialogs act on Enter themselves
      if ((e.target as Element).closest?.("button, a, input, dialog")) return;
      if (e.key === "Enter" && !e.repeat) {
        if (phase === "IDLE") {
          e.preventDefault();
          handleStartGame();
        } else if (phase === "RECALL") {
          e.preventDefault();
          handleLockIn();
        } else if (phase === "ROUND_RESULT" || phase === "RESULT") {
          e.preventDefault();
          if (currentRound < TOTAL_ROUNDS) {
            handleNextRound();
          } else {
            handleViewFinalResults();
          }
        } else if (phase === "MATCH_SUMMARY") {
          e.preventDefault();
          handlePlayAgain();
        }
      } else if (e.key === "Escape" && phase === "IDLE" && onBackToHome) {
        e.preventDefault();
        onBackToHome();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    phase,
    currentRound,
    handleStartGame,
    handleLockIn,
    handleNextRound,
    handleViewFinalResults,
    handlePlayAgain,
    onBackToHome,
  ]);

  // Dynamic gradients for the 3 sliders
  const hueGradient =
    "linear-gradient(to top, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)";
  const satGradient = `linear-gradient(to top, ${hsbToCss({
    h: prediction.h,
    s: 0,
    b: prediction.b,
  })}, ${hsbToCss({ h: prediction.h, s: 100, b: prediction.b })})`;
  const briGradient = `linear-gradient(to top, #000000, ${hsbToCss({
    h: prediction.h,
    s: prediction.s,
    b: 100,
  })})`;

  // Precision 5.00s countdown format (seconds + 2-digit milliseconds)
  const totalHundredths = Math.max(0, Math.floor(memorizeRemainingMs / 10));
  const sec = Math.floor(totalHundredths / 100);
  const msStr = (totalHundredths % 100).toString().padStart(2, "0");

  // Cumulative metrics calculation
  const averageRecallTime = useMemo(() => {
    if (rounds.length === 0) return 0;
    const total = rounds.reduce((acc, r) => acc + r.timeTakenSeconds, 0);
    return Number((total / rounds.length).toFixed(2));
  }, [rounds]);

  const averageRoundAccuracy = useMemo(() => {
    if (rounds.length === 0) return 0;
    return Number((totalScore / rounds.length).toFixed(1));
  }, [rounds, totalScore]);

  // Keep the keyboard in the game: each phase starts on its first control
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    rootRef.current
      ?.querySelector<HTMLElement>("[role=slider], .btn-primary")
      ?.focus({ preventScroll: true });
  }, [phase]);

  const isPlaying = phase !== "IDLE" && phase !== "MATCH_SUMMARY";
  const { isSubmitting, isSubmitted, isPersonalBest, isOffline, error } = submissionState;
  const status = isSubmitting
    ? { text: "Saving score" }
    : error
      ? { text: "Score not saved. Check your connection.", isError: true }
      : isSubmitted
        ? {
            text: [
              isPersonalBest && "New personal best.",
              isOffline
                ? "Saved on this device. It is not on the leaderboard."
                : "Score saved",
            ]
              .filter(Boolean)
              .join(" "),
          }
        : null;

  return (
    <div
      ref={rootRef}
      // A held Enter must not run through the phases
      onKeyDown={(e) => {
        if (e.repeat && e.key === "Enter") e.preventDefault();
      }}
    >
      <div className="h-9 mb-2 flex items-center justify-between">
        {isPlaying ? (
          <RoundTicks current={currentRound} total={TOTAL_ROUNDS} fills={roundScores.map((n) => n / 100)} />
        ) : (
          <span className="type-caption">5 rounds</span>
        )}

        {!isPlaying && personalBest > 0 && (
          <span className="type-caption">
            Best <span className="readout text-foreground">{personalBest}</span>
          </span>
        )}
        {isPlaying && (
          <div className="flex items-baseline gap-6">
            <span className={`readout text-base ${phase === "RECALL" ? "hidden sm:inline" : ""}`}>
              <span className="sr-only">Score </span>
              <Counter value={totalScore} /> <span className="text-muted-foreground">/ 500</span>
            </span>
            {phase === "RECALL" && (
              <span
                role="timer"
                className={`readout-lg ${recallSeconds <= 10 ? "text-destructive" : ""}`}
              >
                {/* One tick per second in the last ten */}
                <span key={recallSeconds} className={recallSeconds <= 10 ? "anim-tick" : ""}>
                  {recallSeconds}
                </span>
                <span className="unit">s</span>
              </span>
            )}
          </div>
        )}
        <span role="status" className="sr-only">
          {phase === "RECALL" && recallSeconds <= 10 ? "10 seconds left" : ""}
        </span>
      </div>

      {phase === "IDLE" && <div className={`${SURFACE} rounded-lg bg-well`} />}

      <Dialog
        open={phase === "IDLE"}
        onClose={() => onBackToHome?.()}
        labelledBy="not-color-blind-modal-title"
        // The colour to memorise shows at once
        instantExit
        className="w-[min(100vw-32px,420px)]"
      >
        {/* Two near-matching halves slide together: the whole game in one picture */}
        <div className="h-32 shrink-0 grid grid-cols-2 overflow-hidden" aria-hidden="true">
          <div className="anim-slide-l" style={{ background: hsbToCss({ h: 214, s: 78, b: 92 }), animationDelay: "120ms" }} />
          <div className="anim-slide-r" style={{ background: hsbToCss({ h: 222, s: 66, b: 86 }), animationDelay: "120ms" }} />
        </div>
        <div className="p-6">
          <div className="flex items-start justify-between gap-4">
            <h2 id="not-color-blind-modal-title" className="type-title">
              Not Color Blind
            </h2>
            {onBackToHome && (
              <button
                type="button"
                onClick={onBackToHome}
                aria-label="Back to all games"
                className="btn btn-ghost btn-icon -mt-2 -mr-2"
              >
                <X />
              </button>
            )}
          </div>
          <p className="type-body mt-3 mb-6">
            Memorize a color in 5 seconds, then rebuild it with three sliders.
          </p>
          <button
            type="button"
            onClick={handleStartGame}
            data-autofocus
            className="btn btn-primary btn-lg w-full"
          >
            Play
          </button>
        </div>
      </Dialog>

      {phase === "MEMORIZE" && targetColor && (
        <div
          className={`${SURFACE} relative rounded-lg p-4 sm:p-6 flex flex-col justify-between select-none ${inkOn(targetColor)}`}
          style={{ backgroundColor: hsbToCss(targetColor) }}
        >
          <div className="text-right">
            <p className="score-xl tabular-nums" role="timer">
              {sec}.{msStr}
            </p>
            <p className="type-ui mt-1">seconds left</p>
          </div>
          {/* Drains with the countdown; nothing else touches the swatch */}
          <span
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 h-2 bg-current origin-left"
            style={{ transform: `scaleX(${memorizeRemainingMs / MEMORIZE_DURATION_MS})` }}
          />
        </div>
      )}

      {phase === "RECALL" && (
        <>
          <div className={`${SURFACE} flex gap-4 sm:gap-8`}>
            <div className="flex gap-2 shrink-0">
              <SliderColumn letter="H">
                <VerticalSlider
                  value={prediction.h}
                  min={0}
                  max={360}
                  gradient={hueGradient}
                  onChange={(h) => setPrediction((prev) => ({ ...prev, h }))}
                  ariaLabel="Hue"
                  ariaValueText={`${prediction.h} degrees`}
                />
              </SliderColumn>
              <SliderColumn letter="S">
                <VerticalSlider
                  value={prediction.s}
                  min={0}
                  max={100}
                  gradient={satGradient}
                  onChange={(s) => setPrediction((prev) => ({ ...prev, s }))}
                  ariaLabel="Saturation"
                  ariaValueText={`${prediction.s} percent`}
                />
              </SliderColumn>
              <SliderColumn letter="B">
                <VerticalSlider
                  value={prediction.b}
                  min={0}
                  max={100}
                  gradient={briGradient}
                  onChange={(b) => setPrediction((prev) => ({ ...prev, b }))}
                  ariaLabel="Brightness"
                  ariaValueText={`${prediction.b} percent`}
                />
              </SliderColumn>
            </div>
            {/* No numbers before Lock in: they could be memorised and dialled back */}
            <div className="flex-1 min-w-0 rounded-lg" style={{ backgroundColor: hsbToCss(prediction) }} />
          </div>
          <div className="mt-3 flex flex-col sm:items-end">
            <button type="button" onClick={handleLockIn} className="btn btn-primary btn-lg">
              Lock in
            </button>
          </div>
        </>
      )}

      {(phase === "ROUND_RESULT" || phase === "RESULT") && roundResult && targetColor && (
        <RoundReveal
          key={rounds.length}
          yours={prediction}
          original={targetColor}
          score={roundResult.score}
          seconds={timeTakenSeconds}
          last={currentRound >= TOTAL_ROUNDS}
          onNext={currentRound < TOTAL_ROUNDS ? handleNextRound : handleViewFinalResults}
        />
      )}

      {phase === "MATCH_SUMMARY" && (
        <MatchStage
          title={totalScore >= 450 ? "Perfect eye" : totalScore >= 350 ? "Sharp memory" : totalScore >= 250 ? "Good recall" : "Keep looking"}
          description="Total score"
          bars={rounds.map((r) => ({ fill: r.score / 100, label: String(r.score) }))}
          personalBest={isPersonalBest}
          celebrate={totalScore >= 450 || isPersonalBest}
          value={totalScore}
          max={500}
          unit="/ 500"
          metrics={[
            { label: "Average accuracy", value: String(averageRoundAccuracy), unit: "%" },
            { label: "Average recall time", value: String(averageRecallTime), unit: "s" },
          ]}
          status={status}
          guestPrompt={
            !isAuthenticated &&
            !isSubmitted && (
              <GuestPrompt
                text="Sign in to save this score to the leaderboard."
                onSignIn={openLogin}
              />
            )
          }
          onPlayAgain={handlePlayAgain}
          onLeaderboard={onOpenLeaderboard}
        >
          <ol>
            {rounds.map((r) => (
              <li key={r.round} className="flex items-center gap-4 min-h-14 py-2 border-b">
                <span className="readout text-sm text-muted-foreground w-3">{r.round}</span>
                <span className="w-12 h-8 rounded-sm overflow-hidden flex shrink-0" aria-hidden="true">
                  <span className="flex-1" style={{ backgroundColor: hsbToCss(r.predictedHsb) }} />
                  <span className="flex-1" style={{ backgroundColor: hsbToCss(r.targetHsb) }} />
                </span>
                <span className="readout text-sm flex flex-wrap gap-x-2">
                  <span>
                    <span className="sr-only">Yours </span>
                    {hsbToHex(r.predictedHsb)}
                  </span>
                  <span className="text-muted-foreground">
                    <span className="font-sans">vs</span> {hsbToHex(r.targetHsb)}
                  </span>
                </span>
                <span className="readout text-sm text-soft ml-auto">
                  {r.timeTakenSeconds.toFixed(2)}
                  <span className="unit">s</span>
                </span>
                <span className="readout text-base w-10 text-right">{r.score}</span>
              </li>
            ))}
          </ol>
        </MatchStage>
      )}
    </div>
  );
}

/** Full black or full white: one of the two always clears 4.5:1 on a swatch. */
const inkOn = (hsb: ColorHSB) => (isLightColor(hsb) ? "text-black" : "text-white");

function ColorValues({ hsb }: { hsb: ColorHSB }) {
  return (
    <p className="readout text-base flex flex-wrap gap-x-4">
      <span className="basis-full sm:basis-auto">{hsbToHex(hsb)}</span>
      <span>H {hsb.h}°</span>
      <span>S {hsb.s}%</span>
      <span>B {hsb.b}%</span>
    </p>
  );
}

function ResultSwatch({ label, hsb }: { label: string; hsb: ColorHSB }) {
  return (
    <div
      className={`flex-1 min-w-0 p-4 sm:p-6 flex flex-col justify-between select-none ${inkOn(hsb)}`}
      style={{ backgroundColor: hsbToCss(hsb) }}
    >
      <p className="type-heading">{label}</p>
      <ColorValues hsb={hsb} />
    </div>
  );
}

const CHANNELS = [
  { key: "h", label: "Hue", max: 360, unit: "°" },
  { key: "s", label: "Saturation", max: 100, unit: "%" },
  { key: "b", label: "Brightness", max: 100, unit: "%" },
] as const;

function RoundReveal({
  yours,
  original,
  score,
  seconds,
  last,
  onNext,
}: {
  yours: ColorHSB;
  original: ColorHSB;
  score: number;
  seconds: number;
  last: boolean;
  onNext: () => void;
}) {
  // 1: score and time, 2: channel rows, 3: the true markers travel, 4: verdict
  const { stage, skipped } = useSequence([420, 620, 900, 1400]);
  const shown = (n: number) => `reveal ${stage >= n ? "in" : ""}`;
  const verdict = score >= 90 ? "Dead on" : score >= 70 ? "Close" : score >= 40 ? "Not far" : "Way off";
  const nextRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    nextRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div className={skipped ? "seq-skip" : ""}>
      {/* The two colours slide in and meet on a hard seam, where the eye compares best */}
      <div className="h-[clamp(160px,32svh,380px)] rounded-lg overflow-hidden grid grid-cols-2">
        <div className="anim-slide-l flex">
          <ResultSwatch label="Yours" hsb={yours} />
        </div>
        <div className="anim-slide-r flex">
          <ResultSwatch label="Original" hsb={original} />
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[auto_1fr] lg:gap-10">
        <div className={shown(1)}>
          <p className={`score-xl !text-[64px] lg:!text-[88px] ${stage === 4 ? "anim-land" : ""}`}>
            {stage >= 1 ? <Counter value={score} skip={skipped} /> : <span aria-hidden="true">0</span>}
            <span className="unit text-base">/ 100</span>
          </p>
          <p className={`type-title min-h-[1.1em] ${shown(4)}`}>{verdict}</p>
          <p className="type-caption mt-1">
            Recall time <span className="value text-foreground">{seconds} s</span>
          </p>
        </div>
        <dl className="flex flex-col gap-3 self-center">
          {CHANNELS.map((c, i) => (
            <div
              key={c.key}
              className={`grid grid-cols-[5.5rem_1fr_5.5rem] items-center gap-3 ${shown(2)}`}
              style={{ transitionDelay: skipped ? "0ms" : `${i * 90}ms` }}
            >
              <dt className="type-caption">{c.label}</dt>
              <dd className="@container relative h-3 bg-secondary rounded-sm" aria-hidden="true">
                <span
                  className="absolute -inset-y-1 w-1 -ml-0.5 border border-dashed border-foreground"
                  style={{ left: `${(yours[c.key] / c.max) * 100}%` }}
                />
                <span
                  className="absolute -inset-y-1.5 left-0 w-1.5 -ml-[3px] bg-foreground transition-transform duration-(--dur-slow) ease-(--ease-out)"
                  style={{ transform: `translateX(${((stage >= 3 ? original : yours)[c.key] / c.max) * 100}cqw)` }}
                />
              </dd>
              <dd className="value text-sm whitespace-nowrap text-right">
                <span className="sr-only">yours </span>
                <span className="text-muted-foreground">{yours[c.key]}</span>
                <span className="sr-only">, original </span> {original[c.key]}
                {c.unit}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="mt-4 flex flex-col sm:items-end">
        <button ref={nextRef} type="button" onClick={onNext} className="btn btn-primary btn-lg">
          {last ? "See results" : "Next round"}
        </button>
      </div>
    </div>
  );
}

function SliderColumn({ letter, children }: { letter: string; children: ReactNode }) {
  return (
    <div className="h-full flex flex-col gap-1">
      <div className="flex-1 min-h-0">{children}</div>
      <span className="type-caption text-center" aria-hidden="true">
        {letter}
      </span>
    </div>
  );
}
