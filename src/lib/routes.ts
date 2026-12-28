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

export interface RouteState {
  route: AppRoute;
  identifier?: string;
  category?: ScaleCategoryId;
}

/** The page an address stands for. Unknown addresses open the home page. */
export function readRoute({ pathname, search }: { pathname: string; search: string } = window.location): RouteState {
  const path = pathname.toLowerCase().replace(/\/+$/, "");
  const searchParams = new URLSearchParams(search);
  const cat = searchParams.get("category") as ScaleCategoryId | null;
  const category = cat || undefined;

  if (
    path === "/games/scale-guess/leaderboard" ||
    path === "/scaleguess/leaderboard" ||
    path === "/leaderboard"
  ) {
    return { route: "scaleGuessLeaderboard" };
  }
  if (path === "/games/scale-guess" || path === "/scaleguess") {
    return { route: "scaleGuess", category };
  }
  if (
    path === "/games/not-color-blind/leaderboard" ||
    path === "/notcolorblind/leaderboard"
  ) {
    return { route: "notColorBlindLeaderboard" };
  }
  if (path === "/games/not-color-blind" || path === "/notcolorblind") {
    return { route: "notColorBlind" };
  }
  if (
    path === "/games/human-benchmark/leaderboard" ||
    path === "/humanbenchmark/leaderboard"
  ) {
    return { route: "humanBenchmarkLeaderboard" };
  }
  if (path === "/games/human-benchmark" || path === "/humanbenchmark") {
    return { route: "humanBenchmark" };
  }
  if (path === "/login") return { route: "login" };
  if (path === "/register") return { route: "register" };
  if (path === "/profile") return { route: "profile" };
  if (path.startsWith("/profile/") || path.startsWith("/user/")) {
    const rawSegments = pathname.split("/").filter(Boolean);
    const id = rawSegments[1] || "";
    return { route: "publicProfile", identifier: id };
  }
  return { route: "home" };
}
