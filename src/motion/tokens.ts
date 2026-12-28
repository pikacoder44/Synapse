/**
 * Durations in ms. Mirrored by the --dur-* variables in styles.css.
 * press: feedback and leaving pages. fast: hover, closing. base: opening, arriving pages. slow: results.
 */
export const DUR = { press: 90, fast: 160, base: 240, slow: 420, count: 800, countMatch: 1200, stagger: 60, /** Longest a page change waits for code. */ hold: 400 };
export const EASE_OUT = [0.16, 1, 0.3, 1] as const;
export const EASE_IN_OUT = [0.65, 0, 0.35, 1] as const;
export const SPRING = { type: "spring", stiffness: 420, damping: 32 } as const;
export const SPRING_POP = { type: "spring", stiffness: 500, damping: 18 } as const;
