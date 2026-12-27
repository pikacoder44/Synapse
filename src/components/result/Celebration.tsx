import { useEffect, useRef } from "react";
import { useReducedMotion } from "@/motion/reducedMotion";

/** A 1.4 s burst of extruded shards in the game colour. Decorative and click-through. */
export function Celebration() {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || reduced) return;
    const w = (canvas.width = window.innerWidth);
    const h = (canvas.height = window.innerHeight);
    const style = getComputedStyle(canvas);
    const face = style.getPropertyValue("--primary");
    const side = style.getPropertyValue("--edge");
    const shards = Array.from({ length: 44 }, (_, i) => ({
      x: w / 2 + (Math.random() - 0.5) * w * 0.2,
      y: h * 0.5,
      vx: (Math.random() - 0.5) * w * 0.9,
      vy: -h * (0.35 + Math.random() * 0.75),
      size: 8 + Math.random() * 16,
      spin: (Math.random() - 0.5) * 14,
      sides: 3 + (i % 3),
    }));
    // Shards never cover the score
    const score = document.querySelector(".score-xl > span")?.getBoundingClientRect();
    let raf = 0;
    const start = performance.now();
    const draw = (now: number) => {
      const t = Math.max(0, now - start) / 1000;
      ctx.clearRect(0, 0, w, h);
      if (t > 1.4) return;
      ctx.globalAlpha = Math.min(1, (1.4 - t) * 3);
      for (const s of shards) {
        ctx.save();
        ctx.translate(s.x + s.vx * t, s.y + s.vy * t + h * 0.9 * t * t);
        ctx.rotate(s.spin * t);
        for (const [dy, color] of [[5, side], [0, face]] as const) {
          ctx.beginPath();
          for (let i = 0; i < s.sides; i++) {
            const a = (i / s.sides) * Math.PI * 2;
            ctx.lineTo(Math.cos(a) * s.size, Math.sin(a) * s.size + dy);
          }
          ctx.fillStyle = color;
          ctx.fill();
        }
        ctx.restore();
      }
      if (score) ctx.clearRect(score.x - 12, score.y - 8, score.width + 24, score.height + 16);
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [reduced]);

  if (reduced) return null;
  return <canvas ref={ref} aria-hidden="true" className="fixed inset-0 z-50 size-full pointer-events-none" />;
}
