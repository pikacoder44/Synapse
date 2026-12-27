import { useState } from "react";
import { ReactLenis } from "lenis/react";
import { useReducedMotion } from "@/motion/reducedMotion";

/**
 * Lenis smoothing for the browsing routes only. It scrolls the real window, so fixed
 * elements and useScroll keep working. Off for touch and reduced motion; dialogs and
 * nested scrollers carry data-lenis-prevent.
 */
export function SmoothScroll({ enabled }: { enabled: boolean }) {
  const reduced = useReducedMotion();
  const [fine] = useState(() => window.matchMedia("(pointer: fine)").matches);
  if (!enabled || !fine || reduced) return null;
  return <ReactLenis root options={{ autoRaf: true, lerp: 0.1, wheelMultiplier: 1, syncTouch: false, anchors: true }} />;
}
