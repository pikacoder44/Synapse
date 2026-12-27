import { useEffect, useRef, useState } from "react";
import { MatchStage } from "@/components/result/MatchStage";
import { Celebration } from "@/components/result/Celebration";
import { Counter } from "@/motion/Counter";
import { useSequence } from "@/motion/useSequence";
import { GuestPrompt } from "./GuestPrompt";
import { formatMeasurement } from "@/game/scoring";
import { useAuth } from "@/context/AuthContext";
import { getMyScores, submitScore } from "@/lib/scoreApi";
import { newSubmissionId } from "@/lib/apiConfig";
import type { GameState } from "@/game/useGame";

export interface ResultPanelProps {
  state: GameState;
  onNextRound?: () => void;
  onPlayAgain?: () => void;
  onNavigateLeaderboard?: () => void;
}

function getVerdict(score: number): string {
  if (score >= 90) return "Dead on";
  if (score >= 70) return "Close";
  if (score >= 40) return "Not far";
  return "Way off";
}

function getRatingTier(score: number): string {
  if (score >= 450) return "Flawless Precision";
  if (score >= 375) return "Master Estimator";
  if (score >= 275) return "Sharp Spatial Sense";
  return "Spatial Trainee";
}

export function ResultPanel({
  state,
  onNextRound,
  onPlayAgain,
  onNavigateLeaderboard,
}: ResultPanelProps) {
  const primaryBtnRef = useRef<HTMLButtonElement>(null);
  const { token, isAuthenticated, openLogin } = useAuth();
  const submittedSessionRef = useRef<boolean>(false);
  // The panel unmounts between matches, so this is one id per match
  const submissionIdRef = useRef(newSubmissionId());
  const [saved, setSaved] = useState(false);
  const [personalBest, setPersonalBest] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitFailed, setSubmitFailed] = useState(false);

  const isFinalRound = state.phase === "FINISHED";
  const isLastRound = state.rounds.length >= state.totalRounds;
  const currentRoundScore =
    state.roundScores[state.roundScores.length - 1] ?? 0;
  const currentRoundError =
    state.roundErrors[state.roundErrors.length - 1] ?? 0;

  const guess = state.finalGuessScale ?? state.guessScale;
  const correct = state.puzzle.target.actualMeasurement;

  // Submit at the last Lock in, so leaving on the last result loses nothing. Only if authenticated.
  // If unauthenticated guest logs in afterwards, this effect auto-submits their score.
  useEffect(() => {
    if (!isLastRound || submittedSessionRef.current) return;
    if (!token || !isAuthenticated) {
      // Unauthenticated guest: skip calling submitScore API
      return;
    }

    submittedSessionRef.current = true;
    setIsSubmitting(true);
    setSubmitFailed(false);

    // Build the rounds payload that the server uses to recalculate scores
    const roundsPayload = state.rounds.map((r, i) => ({
      // Required fields for server-side score recalculation
      targetId: r.puzzle.target.id,
      guess: r.guessScale,
      elapsedMs: r.elapsedMs ?? state.roundElapsedMs?.[i] ?? 0,
      // Metadata carried through for storage / future analytics
      round: r.round,
    }));

    getMyScores()
      .then((d) => d.stats.bestScore ?? 0)
      .catch(() => null)
      .then(async (before) => {
        await submitScore({ mode: "classic", submissionId: submissionIdRef.current, rounds: roundsPayload });
        setPersonalBest(before !== null && state.totalScore > before);
      })
      .then(() => setSaved(true))
      .catch((err) => {
        submittedSessionRef.current = false;
        setSubmitFailed(true);
        console.error("Failed to submit classic game score:", err);
      })
      .finally(() => {
        setIsSubmitting(false);
      });
  }, [token, isAuthenticated, isLastRound, state.rounds, state.roundElapsedMs, state.totalScore]);

  // Focus the way on. MatchStage does its own scrolling.
  useEffect(() => {
    primaryBtnRef.current?.focus({ preventScroll: true });
  }, [isFinalRound]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    // Buttons and links act on Enter and Space themselves
    if ((e.target as HTMLElement).closest("button, a, input")) return;
    if (e.key === "Enter" || e.key === " ") {
      if (!isFinalRound && onNextRound) {
        e.preventDefault();
        onNextRound();
      } else if (isFinalRound && onPlayAgain) {
        e.preventDefault();
        onPlayAgain();
      }
    }
  };

  if (isFinalRound) {
    const overallAccuracy = Math.max(0, 100 - state.averageError);
    const status = isSubmitting
      ? { text: "Saving score" }
      : saved
        ? { text: personalBest ? "New personal best. Score saved" : "Score saved" }
        : submitFailed
          ? { text: "Score not saved. Check your connection.", isError: true }
          : null;

    return (
      <div className="mt-6" onKeyDown={handleKeyDown} tabIndex={-1}>
        <MatchStage
          title={getRatingTier(state.totalScore)}
          value={state.totalScore}
          bars={state.rounds.map((r) => ({ fill: r.score / 100, label: String(r.score) }))}
          personalBest={personalBest}
          celebrate={state.totalScore >= 450 || personalBest}
          max={500}
          unit="/ 500"
          metrics={[
            { label: "Average error", value: state.averageError.toFixed(1), unit: "%" },
            { label: "Accuracy", value: overallAccuracy.toFixed(1), unit: "%" },
          ]}
          status={status}
          guestPrompt={
            !isAuthenticated &&
            !saved && (
              <GuestPrompt
                text="Sign in to save this score to the leaderboard."
                onSignIn={openLogin}
              />
            )
          }
          playAgainRef={primaryBtnRef}
          onPlayAgain={onPlayAgain}
          onLeaderboard={onNavigateLeaderboard}
        >
          <table className="w-full text-left block sm:table">
            <thead className="hidden sm:table-header-group type-caption">
              <tr className="border-b">
                <th className="py-2 pr-4 font-[450]">Round</th>
                <th className="py-2 pr-4 font-[450]">Object</th>
                <th className="py-2 pr-4 font-[450]">Your guess</th>
                <th className="py-2 pr-4 font-[450]">Actual</th>
                <th className="py-2 pr-4 font-[450]">Off by</th>
                <th className="py-2 font-[450] text-right">Score</th>
              </tr>
            </thead>
            <tbody className="block sm:table-row-group">
              {state.rounds.map((r) => (
                <tr
                  key={r.round}
                  className="border-b flex flex-wrap items-baseline gap-x-4 gap-y-1 max-sm:pl-7 py-3 sm:table-row"
                >
                  <td className="readout text-sm text-muted-foreground max-sm:w-3 max-sm:-ml-7 sm:py-3 sm:pr-4">
                    {r.round}
                  </td>
                  <td className="type-ui order-1 sm:order-none flex-1 min-w-0 sm:pr-4">
                    {r.puzzle.target.name}
                    <span className="text-muted-foreground"> vs {r.puzzle.reference.name}</span>
                  </td>
                  {/* Below sm this break pushes the measurements to a second line */}
                  <td aria-hidden="true" className="order-3 basis-full h-0 sm:hidden" />
                  <td className="readout text-sm text-target order-4 sm:order-none sm:pr-4 whitespace-nowrap">
                    <span className="sr-only">Your guess </span>
                    {formatMeasurement(r.guessScale)}
                  </td>
                  <td className="readout text-sm text-correct order-5 sm:order-none sm:pr-4 whitespace-nowrap">
                    <span className="sr-only">Actual </span>
                    {formatMeasurement(r.actualMeasurement)}
                  </td>
                  <td className="readout text-sm text-soft order-6 sm:order-none sm:pr-4 whitespace-nowrap">
                    {`${r.errorPercent.toFixed(1)}%`}
                    <span className="sm:hidden font-sans ml-1">off</span>
                  </td>
                  <td className="readout text-base order-2 sm:order-none text-right">{r.score}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </MatchStage>
      </div>
    );
  }

  // Round result, the last round included
  const signed = correct > 0 ? (guess - correct) / correct : 0;
  return (
    <RoundResult
      key={state.rounds.length}
      score={currentRoundScore}
      verdict={getVerdict(currentRoundScore)}
      signed={signed}
      guess={formatMeasurement(guess)}
      correct={formatMeasurement(correct)}
      error={currentRoundError}
      onKeyDown={handleKeyDown}
    >
      {onNextRound && (
        <button
          ref={primaryBtnRef}
          type="button"
          className="btn btn-primary btn-lg lock-btn shrink-0"
          onClick={() => onNextRound?.()}
        >
          {isLastRound ? "See final score" : "Next round"}
        </button>
      )}
    </RoundResult>
  );
}

function RoundResult({
  score,
  verdict,
  signed,
  guess,
  correct,
  error,
  onKeyDown,
  children,
}: {
  score: number;
  verdict: string;
  signed: number;
  guess: string;
  correct: string;
  error: number;
  onKeyDown: (e: React.KeyboardEvent) => void;
  children: React.ReactNode;
}) {
  // 1: stats, 2: the number lands
  const { stage, skipped } = useSequence([800, 1400]);
  const shown = (n: number) => `reveal ${stage >= n ? "in" : ""}`;

  return (
    <section
      aria-label="Round result"
      onKeyDown={onKeyDown}
      tabIndex={-1}
      className={`slab notch mt-4 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center gap-3 lg:gap-5 anim-rise ${skipped ? "seq-skip" : ""}`}
      style={{ animationDelay: "600ms" }}
    >
      <div className="shrink-0 flex flex-wrap lg:block items-baseline justify-between gap-x-4 lg:w-52">
        <p className={`score-xl !text-[64px] lg:!text-[80px] ${stage === 2 ? "anim-land" : ""}`}>
          <Counter value={score} delay={600} skip={skipped} />
          <span className="unit text-base">/ 100</span>
        </p>
        <p className={`type-title min-h-[1.1em] whitespace-nowrap max-[379px]:!text-[22px] ${shown(2)}`}>
          <span className={stage >= 2 ? "anim-widen inline-block" : "inline-block"}>{verdict}</span>
        </p>
      </div>
      <div className={`flex-1 min-w-0 max-sm:order-last ${shown(1)}`}>
        <dl className="flex flex-wrap justify-between sm:justify-start gap-x-6 sm:gap-x-8 lg:gap-x-4 gap-y-2">
          <Stat label="Your guess" value={guess} tone="text-target" />
          <Stat label="Actual" value={correct} tone="text-correct" />
          <Stat label="Off by" value={`${error.toFixed(1)}%`} />
        </dl>
        {/* Signed bar: left of centre is too small, right is too big */}
        <div className="mt-3 relative h-2 bg-well" aria-hidden="true">
          <span
            className="absolute inset-y-0 bg-target"
            style={{
              left: signed < 0 ? undefined : "50%",
              right: signed < 0 ? "50%" : undefined,
              width: `${Math.min(1, Math.abs(signed)) * 50}%`,
            }}
          />
          <span className="absolute -inset-y-1 left-1/2 w-0.5 bg-correct" />
        </div>
        <p className="type-caption flex justify-between mt-1" aria-hidden="true">
          <span>Too small</span>
          <span>Too big</span>
        </p>
      </div>
      {children}
      {score >= 90 && stage >= 2 && !skipped && <Celebration />}
    </section>
  );
}

function Stat({ label, value, tone = "" }: { label: string; value: string; tone?: string }) {
  return (
    <div>
      <dt className="type-caption">{label}</dt>
      <dd className={`value text-base sm:text-lg lg:text-xl whitespace-nowrap ${tone}`}>{value}</dd>
    </div>
  );
}
