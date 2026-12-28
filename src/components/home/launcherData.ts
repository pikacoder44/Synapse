import type { AppRoute } from "@/App";

/** Only facts that are true in the code. No ratings, player counts or other usage figures. */
export interface LauncherGame {
  id: "scale-guess" | "not-color-blind" | "human-benchmark";
  title: string;
  /** What it tests. */
  skill: string;
  description: string;
  /** How a match is decided. */
  scoring: string;
  /** Cover artwork: public/assets/home/<cover>.webp, painted on the field colour of `tone`. */
  cover: string;
  tone: "tangerine" | "light" | "lime";
  unit: string;
  play: AppRoute;
  board: AppRoute;
  /** Words the header search matches besides the texts above. */
  tags: string[];
}

export const LAUNCHER_GAMES: LauncherGame[] = [
  {
    id: "scale-guess",
    title: "ScaleGuess",
    skill: "Spatial estimation",
    description: "How big is it really? Size real things by eye, from molecules to stars.",
    scoring: "5 rounds, scored out of 500",
    cover: "scale",
    tone: "tangerine",
    unit: "/ 500",
    play: "scaleGuess",
    board: "scaleGuessLeaderboard",
    tags: ["Size", "Silhouettes", "Meters", "Micro to cosmic", "Judge size by eye"],
  },
  {
    id: "not-color-blind",
    title: "Not Color Blind",
    skill: "Color memory",
    description: "See a color for five seconds. Rebuild it from memory.",
    scoring: "5 rounds, scored out of 500",
    cover: "color",
    tone: "light",
    unit: "/ 500",
    play: "notColorBlind",
    board: "notColorBlindLeaderboard",
    tags: ["HSB color recall", "Colour", "Hue, saturation and brightness", "Perceptual", "Delta-E", "Match a color from memory"],
  },
  {
    id: "human-benchmark",
    title: "Human Benchmark",
    skill: "Reaction speed",
    description: "The screen changes. Hit it before you have time to think.",
    scoring: "5 rounds, fastest average wins",
    cover: "reflex",
    tone: "lime",
    unit: "ms",
    play: "humanBenchmark",
    board: "humanBenchmarkLeaderboard",
    tags: ["Reaction time speed", "Visual reflex", "Latency", "Time your reactions"],
  },
];

/** Your best per game, already formatted; a game you have not finished is missing. */
export type Bests = Partial<Record<LauncherGame["id"], string>>;
