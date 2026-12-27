/** Only facts that are true in the code. No ratings, player counts or other usage figures. */
export interface LauncherGame {
  id: string;
  title: string;
  subtitle: string;
  caption: string;
  categoryTag: string;
  /** What you train, for the home shortcuts. */
  skill: string;
  description: string;
  facts: [term: string, value: string][];
  tags: string[];
}

export const LAUNCHER_GAMES: LauncherGame[] = [
  {
    id: "scale-guess",
    title: "ScaleGuess",
    subtitle: "SPATIAL ESTIMATION",
    caption: "Judge size by eye",
    categoryTag: "MICRO TO COSMIC",
    skill: "Judge size",
    description: "Resize a silhouette until it is true to scale beside something you know.",
    facts: [["Rounds", "5"], ["Max score", "500"], ["Ranked by", "Score"]],
    tags: ["Spatial", "Silhouettes", "Meters"],
  },
  {
    id: "not-color-blind",
    title: "Not Color Blind",
    subtitle: "HSB COLOR RECALL",
    caption: "Match a color from memory",
    categoryTag: "HSB MEMORY",
    skill: "Recall colour",
    description: "See a color for five seconds, then rebuild it from hue, saturation and brightness.",
    facts: [["Rounds", "5"], ["Recall limit", "60 s"], ["Max score", "500"]],
    tags: ["Perceptual", "HSB", "Delta-E"],
  },
  {
    id: "human-benchmark",
    title: "Human Benchmark",
    subtitle: "REACTION TIME SPEED",
    caption: "Time your reactions",
    categoryTag: "VISUAL REFLEX",
    skill: "React fast",
    description: "Hit the screen the instant it changes color.",
    facts: [["Rounds", "5"], ["Measured in", "ms"], ["Ranked by", "Average"]],
    tags: ["Reflex", "Latency", "Benchmark"],
  },
];
