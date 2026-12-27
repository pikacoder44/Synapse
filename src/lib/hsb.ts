/** HSB to #rrggbb, for decorative colour toys outside the game. */
export function hsbToHex(h: number, s: number, b: number) {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    const v = (b / 100) * (1 - (s / 100) * Math.max(0, Math.min(k, 4 - k, 1)));
    return Math.round(v * 255).toString(16).padStart(2, "0");
  };
  return `#${f(5)}${f(3)}${f(1)}`;
}
