import type { AppRoute } from "@/App";
import type { ScaleCategoryId } from "@/data/scaleCategories";

/** Production address, for canonical links. index.html repeats it (test/brand.test.ts compares them). */
export const SITE_ORIGIN = "https://synapse-pi-beige.vercel.app";

const PATHS: Partial<Record<AppRoute, string>> = {
  home: "/",
  scaleGuess: "/games/scale-guess",
  scaleGuessLeaderboard: "/games/scale-guess/leaderboard",
  leaderboard: "/games/scale-guess/leaderboard",
  notColorBlind: "/games/not-color-blind",
  notColorBlindLeaderboard: "/games/not-color-blind/leaderboard",
  humanBenchmark: "/games/human-benchmark",
  humanBenchmarkLeaderboard: "/games/human-benchmark/leaderboard",
};

/** The address of a route, for history entries and for real links. */
export function pathFor(route: AppRoute, category?: ScaleCategoryId, player?: string | number): string {
  if (route === "publicProfile" && player !== undefined) {
    return /^\d+$/.test(String(player)) ? `/profile/${player}` : `/user/${encodeURIComponent(player)}`;
  }
  const path = PATHS[route] ?? `/${route}`;
  return route === "scaleGuess" && category ? `${path}?category=${category}` : path;
}
