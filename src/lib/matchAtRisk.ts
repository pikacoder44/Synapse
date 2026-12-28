import { useEffect } from "react";

// Guest matches live only in this page's memory, so a reload loses them
const held = new Set<symbol>();

export function holdMatch(): () => void {
  const match = Symbol();
  held.add(match);
  return () => void held.delete(match);
}

/** Holds the match on screen for as long as `atRisk` is true. */
export function useHeldMatch(atRisk: boolean): void {
  useEffect(() => (atRisk ? holdMatch() : undefined), [atRisk]);
}

/** Reloads, asking first only if that would lose a match. */
export function reloadKeepingMatch(confirm: (question: string) => boolean, reload: () => void): void {
  if (held.size === 0 || confirm("Refreshing will lose your current match. Refresh anyway?")) reload();
}
