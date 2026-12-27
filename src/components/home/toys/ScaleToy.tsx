import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { motion } from "motion/react";
import { Shape } from "@/components/common/Shape";
import { SPRING } from "@/motion/tokens";
import catalog from "@/data/catalog.json";

const item = (id: string) => catalog.find((c) => c.id === id)!;
const HUMAN = item("human");
const GIRAFFE = item("giraffe");
const MAX_METRES = 6;
const FLOOR = 14; // % from the bottom

/** Drag the giraffe to size, let go to see the truth. Nothing is scored or stored. */
export function ScaleToy() {
  const [metres, setMetres] = useState(3);
  const [revealed, setRevealed] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const set = (value: number) => setMetres(Math.min(MAX_METRES, Math.max(1, Math.round(value * 10) / 10)));
  const fromPointer = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    set((((r.bottom - e.clientY) / r.height - FLOOR / 100) / (1 - FLOOR / 100)) * MAX_METRES);
  };
  const at = (m: number) => `${FLOOR + (m / MAX_METRES) * (100 - FLOOR)}%`;
  const figure = (art: typeof HUMAN, m: number) => ({ height: `${(m / MAX_METRES) * (100 - FLOOR)}%`, aspectRatio: `${art.w} / ${art.h}`, bottom: `${FLOOR}%` });
  const nearest = Math.round(metres);
  const off = Math.round((Math.abs(metres - GIRAFFE.metres) / GIRAFFE.metres) * 100);

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Enter") return setRevealed(true);
    const step = e.key === "ArrowUp" || e.key === "ArrowRight" ? 0.1 : e.key === "ArrowDown" || e.key === "ArrowLeft" ? -0.1 : 0;
    if (!step) return;
    e.preventDefault();
    setRevealed(false);
    set(metres + step);
  };

  return (
    <div
      ref={box}
      className="slab notch relative h-full overflow-hidden touch-none select-none cursor-ns-resize"
      onPointerDown={(e) => {
        if ((e.target as Element).closest("button")) return;
        dragging.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        setRevealed(false);
        fromPointer(e);
      }}
      onPointerMove={(e) => dragging.current && fromPointer(e)}
      onPointerUp={() => {
        if (dragging.current) setRevealed(true);
        dragging.current = false;
      }}
      onPointerCancel={() => (dragging.current = false)}
    >
      <div className="absolute inset-x-0 bottom-0 overflow-hidden pointer-events-none" style={{ height: `${FLOOR}%` }} aria-hidden="true">
        <div className="floor" style={{ height: "260%" }} />
      </div>
      {Array.from({ length: MAX_METRES - 1 }, (_, i) => (
        <div
          key={i}
          aria-hidden="true"
          className={`absolute inset-x-0 border-t pointer-events-none ${i + 1 === nearest ? "border-tangerine border-t-2" : "border-border"}`}
          style={{ bottom: at(i + 1) }}
        >
          {/* Phones: labels on the left, clear of the giraffe; 5 m would sit under the readout */}
          <span className={`type-caption absolute max-sm:left-3 sm:right-3 bottom-0 ${i + 1 === 5 ? "max-sm:hidden" : ""} ${i + 1 === nearest ? "!text-tangerine font-bold" : ""}`}>{i + 1} m</span>
        </div>
      ))}
      <div className="absolute inset-x-0 h-0.5 bg-soft" style={{ bottom: `${FLOOR}%` }} aria-hidden="true" />
      <span className="absolute left-[14%] text-reference" style={figure(HUMAN, HUMAN.metres)}>
        <Shape id="human" className="size-full" />
      </span>
      <span
        role="slider"
        tabIndex={0}
        aria-label="Giraffe height. Arrow keys resize it; press Enter to reveal."
        aria-valuemin={1}
        aria-valuemax={MAX_METRES}
        aria-valuenow={metres}
        aria-valuetext={`${metres} metres`}
        onKeyDown={onKey}
        className="absolute left-[46%] outline-1 outline-dashed outline-target/50 focus-visible:outline-2 focus-visible:outline-ring"
        style={figure(GIRAFFE, metres)}
      >
        <Shape id="giraffe" className="size-full text-target" />
        <span className="absolute -top-2 -right-2 size-4 rotate-45 bg-target" aria-hidden="true" />
      </span>
      {revealed && (
        <motion.span
          aria-hidden="true"
          className="absolute left-[46%] pointer-events-none border-2 border-dashed border-correct"
          style={{ ...figure(GIRAFFE, GIRAFFE.metres), originY: 1 }}
          initial={{ scaleY: 0 }}
          animate={{ scaleY: 1 }}
          transition={SPRING}
        />
      )}
      <div className="absolute left-4 top-4 pointer-events-none">
        <p className="type-caption">Person {HUMAN.metres} m. How tall is the giraffe?</p>
        <p className="score-lg text-target">{metres.toFixed(1)} m</p>
        <p role="status" className="type-ui text-correct">
          {revealed ? `${GIRAFFE.metres} m. You are ${off}% off.` : ""}
        </p>
        {revealed && (
          <button
            type="button"
            className="btn btn-secondary mt-2 pointer-events-auto"
            onClick={() => {
              setRevealed(false);
              setMetres(3);
            }}
          >
            Again
          </button>
        )}
      </div>
    </div>
  );
}
