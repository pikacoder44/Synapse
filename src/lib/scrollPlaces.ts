/** Scroll position per history entry. The app restores it itself, because the page it belongs to is drawn later. */
interface Entry {
  /** Position in the session's history: tells back from forward. */
  i?: number;
  /** This entry only opened the sign-in dialog. */
  dialog?: boolean;
}

export const entry = (): Entry => (history.state as Entry | null) ?? {};
export const entryIndex = () => entry().i ?? 0;

export function pushEntry(url: string, extra?: Entry) {
  history.pushState({ ...extra, i: entryIndex() + 1 }, "", url);
}

const places = new Map<number, number>();
export const savePlace = (index: number) => places.set(index, window.scrollY);
export const placeOf = (index: number) => places.get(index) ?? 0;

/** On a reload the browser restores the position; during a visit the app does. */
export function ownScrollRestoration() {
  const own = () => requestAnimationFrame(() => (history.scrollRestoration = "manual"));
  const handBack = () => (history.scrollRestoration = "auto");
  if (document.readyState === "complete") own();
  else window.addEventListener("load", own, { once: true });
  window.addEventListener("pagehide", handBack);
  window.addEventListener("pageshow", own);
  return () => {
    window.removeEventListener("load", own);
    window.removeEventListener("pagehide", handBack);
    window.removeEventListener("pageshow", own);
  };
}

/** Goes to `y`. If the page is still too short (its data is loading), goes there once it is tall enough. */
export function goToPlace(y: number, scrollTo: (y: number) => void) {
  const reachable = () => document.documentElement.scrollHeight - window.innerHeight >= y;
  scrollTo(y);
  if (reachable()) return () => {};
  const grown = new ResizeObserver(() => {
    if (!reachable()) return;
    scrollTo(y);
    stop();
  });
  // The visitor's own scrolling wins
  const INPUT = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
  const timer = window.setTimeout(() => stop(), 2000);
  const stop = () => {
    clearTimeout(timer);
    grown.disconnect();
    INPUT.forEach((type) => window.removeEventListener(type, stop));
  };
  grown.observe(document.body);
  INPUT.forEach((type) => window.addEventListener(type, stop, { passive: true }));
  return stop;
}
