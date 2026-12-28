import type { AppRoute } from "@/App";
import { lazyPage } from "@/motion/lazyPage";

export const AuthPage = lazyPage(() => import("@/components/auth/AuthPage").then((m) => m.AuthPage));
export const ScaleGuessPage = lazyPage(() => import("@/games/scale-guess/ScaleGuessPage").then((m) => m.ScaleGuessPage));
export const NotColorBlindPage = lazyPage(() => import("@/games/not-color-blind/NotColorBlindPage").then((m) => m.NotColorBlindPage));
export const HumanBenchmarkPage = lazyPage(() => import("@/games/human-benchmark/HumanBenchmarkPage").then((m) => m.HumanBenchmarkPage));
export const ScaleGuessLeaderboardPage = lazyPage(() => import("@/games/scale-guess/ScaleGuessLeaderboardPage").then((m) => m.ScaleGuessLeaderboardPage));
export const NotColorBlindLeaderboardPage = lazyPage(() => import("@/games/not-color-blind/NotColorBlindLeaderboardPage").then((m) => m.NotColorBlindLeaderboardPage));
export const HumanBenchmarkLeaderboardPage = lazyPage(() => import("@/games/human-benchmark/HumanBenchmarkLeaderboardPage").then((m) => m.HumanBenchmarkLeaderboardPage));
export const ProfilePage = lazyPage(() => import("@/pages/ProfilePage").then((m) => m.ProfilePage));
export const PublicProfilePage = lazyPage(() => import("@/pages/PublicProfilePage").then((m) => m.PublicProfilePage));

const BY_ROUTE: Partial<Record<AppRoute, { preload: () => Promise<void> }>> = {
  scaleGuess: ScaleGuessPage,
  scaleGuessLeaderboard: ScaleGuessLeaderboardPage,
  notColorBlind: NotColorBlindPage,
  notColorBlindLeaderboard: NotColorBlindLeaderboardPage,
  humanBenchmark: HumanBenchmarkPage,
  humanBenchmarkLeaderboard: HumanBenchmarkLeaderboardPage,
  login: AuthPage,
  register: AuthPage,
  profile: ProfilePage,
  publicProfile: PublicProfilePage,
};

/** Fetches the code of a page. Resolves after `limit` ms at the latest, and also when the download fails. */
export const preloadRoute = (route: AppRoute, limit: number) =>
  Promise.race([BY_ROUTE[route]?.preload(), new Promise<void>((done) => window.setTimeout(done, limit))]);

/** Fetches every page while the browser is idle, so the first visit to each one opens at once. */
export function preloadWhenIdle() {
  const start = () => Object.values(BY_ROUTE).forEach((page) => void page.preload());
  if (!("requestIdleCallback" in window)) {
    const timer = setTimeout(start, 1500);
    return () => clearTimeout(timer);
  }
  const idle = requestIdleCallback(start, { timeout: 4000 });
  return () => cancelIdleCallback(idle);
}
