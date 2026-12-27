import { useEffect, useState } from "react";
import { useReducedMotion } from "./reducedMotion";
import { DUR } from "./tokens";

/**
 * Counts from 0 (or from the previous value) to `value` in tabular figures, so nothing jitters.
 * Screen readers get the final value at once.
 */
export function Counter({
  value,
  duration = DUR.count,
  delay = 0,
  skip = false,
}: {
  value: number;
  duration?: number;
  delay?: number;
  skip?: boolean;
}) {
  const reduced = useReducedMotion();
  const instant = skip || reduced;
  const [shown, setShown] = useState(0);

  useEffect(() => {
    if (instant) return;
    let raf = 0;
    let from: number | null = null;
    let start = 0;
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / duration));
      setShown((current) => {
        from ??= current;
        return Math.round(from + (value - from) * (1 - (1 - t) ** 3));
      });
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    start = performance.now() + delay;
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration, delay, instant]);

  return (
    <>
      <span aria-hidden="true" className="tabular-nums">
        {instant ? value : shown}
      </span>
      <span className="sr-only">{value}</span>
    </>
  );
}
