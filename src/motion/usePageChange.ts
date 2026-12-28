import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLenis } from "lenis/react";
import { entryIndex, goToPlace, ownScrollRestoration, placeOf, pushEntry, savePlace } from "@/lib/scrollPlaces";
import { prefersReducedMotion } from "./reducedMotion";
import { DUR } from "./tokens";

/** `enter` is unset for the first page and for pages that share a frame: those do not animate. */
export type Arrival<S> = S & { enter?: "forward" | "back" };

interface Rules<S> {
  /** The page an address stands for. */
  read: () => S;
  /** Same id: the same page, so nothing remounts. */
  idOf: (page: S) => string;
  /** Same frame: the content swaps in place, without a page transition. */
  frameOf: (page: S) => string;
  /** Resolves when the page can be drawn. The old page stays on screen until then. */
  prepare: (page: S) => Promise<unknown>;
}

/** Below this a swap within one frame keeps the scroll position, so its tabs do not move under the pointer. */
const KEEP_SCROLL_PX = 120;

/**
 * One page change at a time: wait for the code, fade the old page out, then draw the new one already at its
 * scroll position. `rules` must be constant.
 */
export function usePageChange<S extends object>(rules: Rules<S>) {
  const [page, setPage] = useState<Arrival<S>>(rules.read);
  const lenis = useLenis();
  const onScreen = useRef({ page: page as S, index: entryIndex() });
  const trip = useRef(0);
  const landing = useRef<{ y: number } | null>(null);

  const change = useCallback(
    async (next: S, y: number, enter?: "forward" | "back") => {
      const id = ++trip.current;
      const root = document.getElementById("page");
      const index = entryIndex();
      const from = onScreen.current;
      const show = (arrival?: "forward" | "back") => {
        onScreen.current = { page: next, index };
        setPage({ ...next, enter: arrival });
      };

      if (rules.idOf(next) === rules.idOf(from.page)) {
        onScreen.current = { page: next, index };
        root?.removeAttribute("data-leaving");
        setPage((p) => ({ ...next, enter: p.enter }));
        return;
      }
      savePlace(from.index);
      if (!enter) {
        landing.current = { y };
        show();
        return;
      }
      await rules.prepare(next);
      if (id !== trip.current) return;
      if (rules.frameOf(next) === rules.frameOf(from.page)) {
        landing.current = window.scrollY < KEEP_SCROLL_PX ? null : { y };
        show();
        return;
      }
      if (root && !prefersReducedMotion()) {
        root.setAttribute("data-leaving", "");
        await new Promise((done) => window.setTimeout(done, DUR.press));
        if (id !== trip.current) return;
      }
      landing.current = { y };
      show(enter);
    },
    [rules],
  );

  useEffect(() => ownScrollRestoration(), []);

  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      const index = entryIndex();
      const back = index < onScreen.current.index;
      // A phone's own swipe has already animated the change
      void change(rules.read(), placeOf(index), e.hasUAVisualTransition ? undefined : back ? "back" : "forward");
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [change, rules]);

  // Before the first paint of the new page, so it is never seen at the old scroll position
  useLayoutEffect(() => {
    document.getElementById("page")?.removeAttribute("data-leaving");
    const place = landing.current;
    if (!place) return;
    landing.current = null;
    return goToPlace(place.y, (y) => {
      window.scrollTo({ top: y, behavior: "instant" });
      // Stop and start: otherwise Lenis carries the old page's momentum into the new one
      lenis?.resize();
      lenis?.stop();
      lenis?.start();
    });
    // `lenis` changes with the route; a new instance must not scroll again
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  const open = useCallback(
    (next: S, url: string, { instant = false } = {}) => {
      const moved = `${window.location.pathname}${window.location.search}` !== url;
      if (moved) pushEntry(url);
      void change(next, 0, instant ? undefined : "forward");
    },
    [change],
  );

  return { page, open };
}
