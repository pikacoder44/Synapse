import { useEffect, useState } from "react";
import { useReducedMotion } from "./reducedMotion";

const CONTROL = "button,a,input,select,textarea,summary,[role=button],[role=slider],dialog";

/**
 * Staged reveal. `times` are ms offsets from mount; returns how many have passed.
 * A click or key that is not on a control jumps to the end. Buttons stay live throughout.
 */
export function useSequence(times: readonly number[]) {
  const reduced = useReducedMotion();
  const [passed, setPassed] = useState(0);
  const [skipped, setSkipped] = useState(false);
  const [list] = useState(() => [...times]);
  const done = skipped || reduced;

  useEffect(() => {
    if (done) return;
    const timers = list.map((t, i) => window.setTimeout(() => setPassed(i + 1), t));
    const skip = (e: Event) => {
      if (!(e.target instanceof Element) || !e.target.closest(CONTROL)) setSkipped(true);
    };
    // Armed late, so the press that ended the round cannot skip its own reveal
    const arm = window.setTimeout(() => {
      window.addEventListener("pointerdown", skip);
      window.addEventListener("keydown", skip);
    }, 80);
    return () => {
      timers.forEach(clearTimeout);
      clearTimeout(arm);
      window.removeEventListener("pointerdown", skip);
      window.removeEventListener("keydown", skip);
    };
  }, [done, list]);

  return { stage: done ? list.length : passed, skipped: done };
}
