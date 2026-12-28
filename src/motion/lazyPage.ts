import { createElement, lazy, useState, type ComponentType } from "react";

/**
 * A page in its own chunk that can be fetched ahead. Once fetched it draws at once: plain `lazy` would still
 * show the fallback first, and React keeps a shown fallback for 300 ms.
 */
export function lazyPage<P extends object>(load: () => Promise<ComponentType<P>>) {
  let ready: ComponentType<P> | undefined;
  const Late = lazy(() => load().then((page) => ({ default: page }))) as unknown as ComponentType<P>;
  function Page(props: P) {
    // Chosen once per mount: a switch while mounted would lose the page's state
    const [Shown] = useState<ComponentType<P>>(() => ready ?? Late);
    return createElement(Shown, props);
  }
  const preload = () =>
    load().then(
      (page) => {
        ready = page;
      },
      () => {
        /* The page itself reports a failed download (LoadError) */
      },
    );
  return Object.assign(Page, { preload });
}
