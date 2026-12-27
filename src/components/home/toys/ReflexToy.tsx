import { useEffect, useRef, useState } from "react";
import { ArcadeButton } from "@/components/common/ArcadeButton";

type State = { phase: "idle" | "waiting" | "go" } | { phase: "done"; ms: number } | { phase: "early" };

/** A taste of the reflex test. Its own tiny timer; nothing is saved or ranked. */
export function ReflexToy() {
  const [state, setState] = useState<State>({ phase: "idle" });
  const startedAt = useRef(0);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);

  const press = () => {
    if (state.phase === "waiting") {
      clearTimeout(timer.current);
      setState({ phase: "early" });
    } else if (state.phase === "go") {
      setState({ phase: "done", ms: Math.max(1, Math.round(performance.now() - startedAt.current)) });
    } else {
      setState({ phase: "waiting" });
      timer.current = window.setTimeout(() => {
        startedAt.current = performance.now();
        setState({ phase: "go" });
      }, 1200 + Math.random() * 2000);
    }
  };

  const label = { idle: "Try it", waiting: "Wait", go: "Now", done: "Again", early: "Again" }[state.phase];
  const message =
    state.phase === "done" ? `${state.ms} ms` : state.phase === "early" ? "Too early" : state.phase === "waiting" ? "Wait for it" : "";

  return (
    // Lime at rest; dark while waiting, so the go signal is an unmistakable change
    <div className="slab notch relative overflow-hidden h-full flex flex-col items-center justify-center gap-3 p-5 select-none">
      <div className="floor floor-edge" aria-hidden="true" />
      <p role="status" className="score-lg min-h-[1.4em] relative">
        {state.phase === "done" ? <span className="stamp inline-block px-3 bg-primary text-primary-foreground">{message}</span> : message}
      </p>
      <ArcadeButton
        label={label}
        onPress={press}
        lit={false}
        className={`!w-[min(100%,380px)] ${state.phase === "waiting" ? "[--primary:var(--secondary)] [--primary-foreground:var(--foreground)] [--edge:var(--well)]" : ""}`}
      />
      <p className="type-caption relative">Practice, not saved</p>
    </div>
  );
}
