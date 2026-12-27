import { useRef, useState, type PointerEvent } from "react";
import { motion } from "motion/react";
import { hsbToHex } from "@/lib/hsb";
import { EASE_OUT } from "@/motion/tokens";

const S = 80;
const B = 92;
const SAMPLE = hsbToHex(214, S, B);

/** Turn the wheel until your half matches the sample. No numbers: colour is judged by eye. */
export function HueToy() {
  const [hue, setHue] = useState(32);
  const dial = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const fromPointer = (e: PointerEvent) => {
    const r = dial.current!.getBoundingClientRect();
    const angle = Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2);
    setHue(Math.round((angle * 180) / Math.PI + 450) % 360);
  };
  const half = (from: string, color: string) => (
    <motion.span
      className="block"
      style={{ background: color }}
      initial={{ x: from }}
      whileInView={{ x: "0%" }}
      viewport={{ once: true }}
      transition={{ duration: 0.42, ease: EASE_OUT }}
    />
  );

  return (
    <div className="slab notch h-full flex flex-col items-center gap-5 p-5 select-none">
      <div className="w-full flex-1 min-h-0 grid grid-cols-2 overflow-hidden rounded" aria-hidden="true">
        {half("-100%", SAMPLE)}
        {half("100%", hsbToHex(hue, S, B))}
      </div>
      <div
        ref={dial}
        role="slider"
        tabIndex={0}
        aria-label="Hue dial"
        aria-valuemin={0}
        aria-valuemax={359}
        aria-valuenow={hue}
        aria-valuetext={`${hue} degrees`}
        className="relative h-[42%] max-h-[240px] aspect-square shrink-0 rounded-full touch-none cursor-grab active:cursor-grabbing"
        style={{ background: "conic-gradient(red, #ff0, lime, cyan, blue, magenta, red)" }}
        onPointerDown={(e) => {
          dragging.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          fromPointer(e);
        }}
        onPointerMove={(e) => dragging.current && fromPointer(e)}
        onPointerUp={() => (dragging.current = false)}
        onPointerCancel={() => (dragging.current = false)}
        onKeyDown={(e) => {
          const step = e.key === "ArrowUp" || e.key === "ArrowRight" ? 3 : e.key === "ArrowDown" || e.key === "ArrowLeft" ? -3 : 0;
          if (!step) return;
          e.preventDefault();
          setHue((h) => (h + step + 360) % 360);
        }}
      >
        <span className="absolute inset-[22%] rounded-full bg-card" />
        <span className="absolute inset-0 pointer-events-none" style={{ rotate: `${hue}deg` }}>
          <span className="absolute left-1/2 -top-1 -ml-4 size-8 rounded-full bg-white border-2 border-black" />
        </span>
      </div>
    </div>
  );
}
