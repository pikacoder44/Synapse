/** Input limits shared by the routes. Kept free of I/O so they can be unit tested. */
import scaleTruth from './data/scaleTruth.json';

export const ROUNDS_PER_MATCH = 5;
/** Faster than this is anticipation, not reaction. */
export const MIN_REACTION_MS = 100;
/** A ceiling on what is stored, not a rule: a slow round still counts. */
export const MAX_REACTION_MS = 3_600_000;

const truth: Record<string, number> = scaleTruth;

const isNum = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

export function submissionId(value: unknown): string | null {
  return typeof value === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(value) ? value : null;
}

export function queryLimit(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? Math.min(n, 100) : fallback;
}

export interface ScaleRound {
  targetId: string;
  guess: number;
  correct: number;
  elapsedMs: number;
  score: number;
  errorPercent: number;
}

/** Logarithmic ratio scoring, the same as src/games/scale-guess/utils/scoring.ts. */
export function scaleScore(guess: number, correct: number): number {
  if (guess <= 0 || correct <= 0) return 0;
  const ratioError = Math.abs(Math.log(guess / correct));
  return Math.round(100 * Math.max(0, 1 - ratioError / Math.LN2));
}

/** The true size comes from the server's own table, never from the request. */
export function parseScaleRounds(input: unknown): ScaleRound[] | null {
  if (!Array.isArray(input) || input.length !== ROUNDS_PER_MATCH) return null;
  const rounds: ScaleRound[] = [];
  for (const r of input) {
    const targetId = typeof r?.targetId === 'string' ? r.targetId : '';
    if (!Object.prototype.hasOwnProperty.call(truth, targetId) || !isNum(r.guess, 0, 1e30)) return null;
    // A match never asks about the same object twice
    if (rounds.some((other) => other.targetId === targetId)) return null;
    const correct = truth[targetId];
    rounds.push({
      targetId,
      guess: r.guess,
      correct,
      elapsedMs: Math.round(isNum(r.elapsedMs, 0, Infinity) ? Math.min(r.elapsedMs, 3_600_000) : 0),
      score: scaleScore(r.guess, correct),
      errorPercent: Number((Math.abs((r.guess - correct) / correct) * 100).toFixed(2)),
    });
  }
  return rounds;
}

export function parseReactionRounds(input: unknown): number[] | null {
  if (!Array.isArray(input) || input.length !== ROUNDS_PER_MATCH) return null;
  return input.every((r) => isNum(r, MIN_REACTION_MS, Infinity))
    ? input.map((r: number) => Math.round(Math.min(r, MAX_REACTION_MS)))
    : null;
}

export interface Hsb {
  h: number;
  s: number;
  b: number;
}

/** The same curve as calculateColorScore in src/games/not-color-blind/color.ts. */
export function colorScore(a: Hsb, b: Hsb): number {
  const rgb = ({ h, s, b: v }: Hsb) => {
    const f = (n: number) => {
      const k = (n + (((h % 360) + 360) % 360) / 60) % 6;
      return Math.round((v / 100) * (1 - (s / 100) * Math.max(0, Math.min(k, 4 - k, 1))) * 255);
    };
    return [f(5), f(3), f(1)];
  };
  const [r1, g1, b1] = rgb(a);
  const [r2, g2, b2] = rgb(b);
  const mean = (r1 + r2) / 2;
  const distance = Math.sqrt(
    (2 + mean / 256) * (r1 - r2) ** 2 + 4 * (g1 - g2) ** 2 + (2 + (255 - mean) / 256) * (b1 - b2) ** 2,
  );
  return Math.max(0, Math.min(100, Math.round(100 * Math.pow(1 - distance / 765, 2.5))));
}

function parseHsb(v: unknown): Hsb | null {
  const c = v as Partial<Hsb> | null;
  return c && isNum(c.h, 0, 360) && isNum(c.s, 0, 100) && isNum(c.b, 0, 100) ? { h: c.h, s: c.s, b: c.b } : null;
}

/** Total score, average recall time and last round's colours, all derived from the five rounds. */
export function parseColorRounds(input: unknown) {
  if (!Array.isArray(input) || input.length !== ROUNDS_PER_MATCH) return null;
  let score = 0;
  let seconds = 0;
  let last: { targetHsb: Hsb; predictedHsb: Hsb } | null = null;
  for (const r of input) {
    const targetHsb = parseHsb(r?.targetHsb);
    const predictedHsb = parseHsb(r?.predictedHsb);
    if (!targetHsb || !predictedHsb || !isNum(r.timeTakenSeconds, 0.1, Infinity)) return null;
    score += colorScore(targetHsb, predictedHsb);
    // A throttled tab can report longer than the recall minute; it is a tie-breaker, not grounds to reject
    seconds += Math.min(r.timeTakenSeconds, 60);
    last = { targetHsb, predictedHsb };
  }
  return { score, timeTakenSeconds: Number((seconds / ROUNDS_PER_MATCH).toFixed(2)), ...last! };
}
