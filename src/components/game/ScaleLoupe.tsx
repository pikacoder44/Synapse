import { useState } from "react";
import { needsLoupe, rectToScreen, type Rect } from "@/game/geometry";
import { guessRect, referenceRect, type GameState } from "@/game/useGame";
import { SilhouetteSvg, type SilhouetteVariant } from "./Silhouette";

// Height of the magnified art's box. Short on phones, so Lock in stays on the first screen.
// Under 1360px the dock keeps this height even when empty, so nothing below it jumps.
const HEIGHT = 104;
const PHONE_HEIGHT = 52;
const WIDTH = 168; // usable width inside the dock
const GAP = 4;
const OUTLINE: Partial<Record<SilhouetteVariant, string>> = {
  guess: "outline-2 outline-dashed outline-target",
  actual: "outline-2 outline-correct",
};

/**
 * Redraws objects too small to read, all by one factor on one baseline, in a dock under the board
 * (beside it from 1360px up), so it can never cover a label or a silhouette. The board is never touched.
 * Everything here comes from screen pixels, so it can tell nothing the board does not.
 */
export function ScaleLoupe({ state, actualRect }: { state: GameState; actualRect: Rect | null }) {
  const [shown, setShown] = useState<string[]>([]);
  const { camera, viewport, puzzle, phase } = state;
  const screen = (r: Rect) => rectToScreen(r, camera, viewport);

  const all = [
    { key: "reference", slot: 0, object: puzzle.reference, variant: "reference" as const, box: screen(referenceRect(state)) },
    { key: "guess", slot: 1, object: puzzle.target, variant: phase === "PLAYING" ? ("target" as const) : ("guess" as const), box: screen(guessRect(state)) },
    ...(actualRect ? [{ key: "actual", slot: 2, object: puzzle.target, variant: "actual" as const, box: screen(actualRect) }] : []),
  ];
  const small = all.filter((o) => needsLoupe(o.box, shown.includes(o.key)));
  const keys = small.map((o) => o.key);
  if (keys.join() !== shown.join()) setShown(keys);

  const slots = [0, 1, 2].map((n) => small.filter((o) => o.slot === n)).filter((s) => s.length);
  const widths = slots.map((s) => Math.max(...s.map((o) => o.box.width)));
  const tallest = Math.max(...small.map((o) => o.box.height));

  const phone = viewport.width < 500;
  const height = phone ? PHONE_HEIGHT : HEIGHT;
  const room = WIDTH - GAP * (slots.length - 1);
  // Quarter steps, so the short phone dock still serves everything small enough to need it
  const factor = small.length
    ? Math.floor(4 * Math.min(room / widths.reduce((a, b) => a + b, 0), height / tallest)) / 4
    : 0;
  const active = factor >= 1.25;

  const marks = (active ? slots : []).map((s) => ({
    x0: Math.min(...s.map((o) => o.box.left)) - 5,
    x1: Math.max(...s.map((o) => o.box.left + o.box.width)) + 5,
    y0: Math.min(...s.map((o) => o.box.top)) - 5,
    y1: Math.max(...s.map((o) => o.box.top + o.box.height)) + 2,
  }));

  return (
    <div className={`scale-loupe ${active ? "" : "min-[1360px]:hidden"}`} aria-hidden="true">
      {/* On the board: only a thin bracket around the real object */}
      <svg
        className="absolute left-px top-px z-[35] pointer-events-none overflow-hidden fill-none stroke-foreground"
        width={viewport.width}
        height={viewport.height}
        strokeWidth={1}
      >
        {marks.map((m, i) => {
          const x = (m.x0 + m.x1) / 2;
          return (
            <g key={i}>
              <path d={`M${m.x0 + 4} ${m.y0}H${m.x0}V${m.y1}H${m.x0 + 4}M${m.x1 - 4} ${m.y0}H${m.x1}V${m.y1}H${m.x1 - 4}`} strokeDasharray="3 2" />
              <path d={`M${x - 4} ${m.y0 - 6}l4 5l4 -5`} />
            </g>
          );
        })}
      </svg>
      <div className={`loupe-dock sil-in flex items-stretch gap-3 rounded-md border border-input bg-card ${phone ? "mt-2 px-1" : "mt-4 p-2"} min-[1360px]:absolute min-[1360px]:top-0 min-[1360px]:right-full min-[1360px]:mt-0 min-[1360px]:mr-2 min-[1360px]:w-46 min-[1360px]:flex-col min-[1360px]:gap-1`}>
        {active ? (
          <>
            <div className="flex-1 min-w-0 flex items-end justify-center min-[1360px]:flex-none" style={{ height, gap: GAP }}>
              {slots.map((s, i) => (
                <div key={s[0].slot} className="relative h-full" style={{ width: widths[i] * factor }}>
                  {s.map((o) => (
                    <div
                      key={o.key}
                      data-loupe={o.key}
                      className={`absolute bottom-0 left-1/2 -translate-x-1/2 ${OUTLINE[o.variant] ?? ""}`}
                      style={{ width: o.box.width * factor, height: o.box.height * factor }}
                    >
                      <SilhouetteSvg object={o.object} variant={o.variant} />
                    </div>
                  ))}
                </div>
              ))}
            </div>
            <p className="type-caption self-center text-center w-28 shrink-0 min-[1360px]:w-full">
              <span className="block !text-foreground">Magnified x{factor}</span>
              Board is to scale
            </p>
          </>
        ) : (
          <p className="type-caption self-center text-center w-full" style={{ height }}>
            <span className="flex h-full flex-col justify-center">
              <span>Board is to scale</span>
              <span>Small shapes show here</span>
            </span>
          </p>
        )}
      </div>
    </div>
  );
}
