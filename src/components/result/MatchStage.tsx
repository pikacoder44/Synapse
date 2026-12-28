import { useLayoutEffect, useRef, type ReactNode, type Ref } from "react";
import { useSequence } from "@/motion/useSequence";
import { Counter } from "@/motion/Counter";
import { DUR } from "@/motion/tokens";
import { Celebration } from "./Celebration";
import { RoundBars, type Bar } from "./RoundBars";

export interface MatchStageProps {
  /** Rating word for the whole match. */
  title: string;
  description?: string;
  value: number;
  max: number;
  unit: string;
  bars: Bar[];
  barDurations?: number[];
  personalBest?: boolean;
  celebrate?: boolean;
  metrics: { label: string; value: string; unit?: string }[];
  status?: { text: string; isError?: boolean } | null;
  guestPrompt?: ReactNode;
  playAgainRef?: Ref<HTMLButtonElement>;
  onPlayAgain?: () => void;
  onLeaderboard?: () => void;
  children: ReactNode;
}

/** End of a match: the stage, the total, then the detail. Buttons are live from the first frame. */
export function MatchStage({
  title,
  description,
  value,
  max,
  unit,
  bars,
  barDurations,
  personalBest = false,
  celebrate = false,
  metrics,
  status,
  guestPrompt,
  playAgainRef,
  onPlayAgain,
  onLeaderboard,
  children,
}: MatchStageProps) {
  // 1: number lands, 2: personal best, 3: detail, 4: celebration
  const { stage, skipped } = useSequence([1950, 2100, 2200, 2300]);
  const shown = (n: number) => `reveal ${stage >= n ? "in" : ""}`;

  // Start the reveal in view: the top of the summary sits just under the header
  const top = useRef<HTMLElement>(null);
  // Braces matter: newer Chrome returns a promise from scrollIntoView, which React would call as cleanup
  useLayoutEffect(() => {
    top.current?.scrollIntoView({ block: "start" });
  }, []);

  return (
    <section ref={top} aria-label="Final result" className={`scroll-mt-16 ${skipped ? "seq-skip" : ""}`}>
      <div className="slab notch relative overflow-hidden anim-rise border-b-8 border-edge">
        <div className="floor opacity-60" aria-hidden="true" />
        <div className="relative grid lg:grid-cols-[1fr_minmax(0,340px)] gap-x-12 gap-y-6 p-5 sm:p-8 [@media(max-height:760px)]:sm:p-5 [@media(max-height:760px)]:gap-y-3 items-end">
          <div className="min-w-0">
            <h2 className={`type-hero !text-[clamp(1.75rem,1rem+3vw,3.25rem)] [@media(max-height:760px)]:!text-[2rem] min-h-[1em] ${shown(1)}`}>
              <span className={stage >= 1 ? "anim-widen inline-block" : "inline-block"}>{title}</span>
            </h2>
            {description && <p className={`type-caption mt-1 ${shown(1)}`}>{description}</p>}
            <p className={`score-xl [@media(max-height:760px)]:!text-[5rem] mt-3 [@media(max-height:760px)]:mt-1 whitespace-nowrap ${stage === 1 ? "anim-land" : ""}`}>
              <Counter value={value} delay={750} duration={DUR.countMatch} skip={skipped} />
              <span className="unit text-[max(13px,0.22em)]">{unit}</span>
            </p>
            <div className="mt-3 h-3 bg-well rounded-sm overflow-hidden" aria-hidden="true">
              <div
                className="meter-fill h-full bg-primary origin-left"
                style={{ width: `${Math.min(100, (value / max) * 100)}%` }}
              />
            </div>
            <p className="h-10 mt-3 [@media(max-height:760px)]:mt-1">
              {personalBest && stage >= 2 && (
                <span className="stamp inline-block px-3 py-1 bg-primary text-primary-foreground type-ui uppercase font-bold">
                  Personal best
                </span>
              )}
            </p>
          </div>
          <RoundBars bars={bars} durations={barDurations} />
        </div>
      </div>

      <div className="mt-5 [@media(max-height:760px)]:mt-3 flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-8">
        <div className="flex flex-col sm:flex-row gap-2 sm:gap-3">
          {onPlayAgain && (
            <button ref={playAgainRef} type="button" onClick={onPlayAgain} className="btn btn-primary btn-lg scroll-mb-4">
              Play again
            </button>
          )}
          {onLeaderboard && (
            <button type="button" onClick={onLeaderboard} className="btn btn-secondary btn-lg">
              Leaderboard
            </button>
          )}
        </div>
        <dl className={`flex gap-8 sm:ml-auto ${shown(3)}`}>
          {metrics.map((m) => (
            <div key={m.label}>
              <dt className="type-caption">{m.label}</dt>
              <dd className="score-lg">
                {m.value}
                {m.unit && <span className="unit">{m.unit}</span>}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <p role="status" className={`type-ui mt-4 empty:hidden ${status?.isError ? "text-destructive" : "text-soft"}`}>
        {status?.text}
      </p>
      {guestPrompt && <div className={`mt-6 ${shown(3)}`}>{guestPrompt}</div>}

      <div className={shown(3)}>
        <h3 className="type-heading mt-8 mb-2">Round by round</h3>
        {children}
      </div>
      {celebrate && stage >= 4 && !skipped && <Celebration />}
    </section>
  );
}
