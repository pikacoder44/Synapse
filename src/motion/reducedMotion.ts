import { useSyncExternalStore } from "react";

/** The one place that reads the system setting. It follows a change while the page is open. */
const query = window.matchMedia("(prefers-reduced-motion: reduce)");

export const prefersReducedMotion = () => query.matches;

const subscribe = (onChange: () => void) => {
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};

export const useReducedMotion = () => useSyncExternalStore(subscribe, prefersReducedMotion);
