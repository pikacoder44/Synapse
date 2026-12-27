export interface Bar {
  /** 0 to 1 */
  fill: number;
  label: string;
  best?: boolean;
}

/** Solid blocks, one per round, rising one after another. */
export function RoundBars({
  bars,
  delay = 150,
  step = 110,
  durations,
}: {
  bars: Bar[];
  delay?: number;
  step?: number;
  /** Per-bar rise time, for races. */
  durations?: number[];
}) {
  return (
    <ol className="grid grid-cols-5 gap-2 sm:gap-3" aria-label="Rounds">
      {bars.map((bar, i) => (
        <li key={i} className="flex flex-col items-center gap-2">
          <span className="relative block w-full h-24 sm:h-36 [@media(max-height:760px)]:!h-24 bg-well rounded-sm">
            <span
              className={`bar-rise absolute inset-x-0 bottom-0 rounded-sm bg-primary ${bar.best ? "outline-2 outline-foreground" : ""}`}
              style={{
                height: `${Math.max(4, Math.min(1, bar.fill) * 100)}%`,
                boxShadow: "inset -6px 0 0 var(--edge)",
                animationDelay: `${delay + i * step}ms`,
                animationDuration: durations ? `${durations[i]}ms` : undefined,
              }}
            />
          </span>
          <span className="value text-sm">
            <span className="sr-only">Round {i + 1}: </span>
            {bar.label}
          </span>
        </li>
      ))}
    </ol>
  );
}
