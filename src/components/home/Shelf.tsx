import { useEffect, useRef, useState, type PointerEvent } from "react";
import { motion, useInView } from "motion/react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Tabs } from "@/components/common/Tabs";
import { Shape } from "@/components/common/Shape";
import { EASE_OUT } from "@/motion/tokens";
import { prefersReducedMotion } from "@/motion/reducedMotion";
import { SCALE_CATEGORIES, type ScaleCategoryId } from "@/data/scaleCategories";
import catalog from "@/data/catalog.json";

const TABS = [{ id: "all", label: "All" }, ...SCALE_CATEGORIES.map((c) => ({ id: c.id, label: c.shortLabel }))];

function size(m: number) {
  const units: [number, string][] = [[1000, "km"], [1, "m"], [0.01, "cm"], [0.001, "mm"], [1e-6, "µm"], [1e-9, "nm"]];
  const [scale, unit] = units.find(([s]) => m >= s) ?? units[units.length - 1];
  return `${Number((m / scale).toPrecision(3)).toLocaleString("en")} ${unit}`;
}

/** A mask fetches its file at once, so it is only set when the item scrolls into view. */
function DieCut({ id, aspect }: { id: string; aspect: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const seen = useInView(ref, { once: true });
  return (
    <span ref={ref} className="block h-full max-w-[200px]" style={{ aspectRatio: aspect }}>
      {seen && <Shape id={id} className="size-full" />}
    </span>
  );
}

/** Everything in the catalogue standing on one floor line. Drag, flick, wheel or arrows. */
export function Shelf() {
  const [topic, setTopic] = useState<"all" | ScaleCategoryId>("all");
  const scroller = useRef<HTMLUListElement>(null);
  const drag = useRef<{ x: number; v: number; t: number } | null>(null);
  const glide = useRef(0);
  // Indexes of the first and last item on screen, for the ruler under the plank
  const [span, setSpan] = useState<[number, number]>([0, 0]);
  const items = catalog.filter((c) => topic === "all" || c.topics.includes(topic)).sort((a, b) => a.metres - b.metres);

  const measure = () => {
    const list = scroller.current;
    if (!list) return;
    const box = list.getBoundingClientRect();
    const seen = [...list.children].flatMap((li, i) => {
      const r = li.getBoundingClientRect();
      return r.right > box.left && r.left < box.right ? [i] : [];
    });
    const next: [number, number] = [seen[0] ?? 0, seen[seen.length - 1] ?? 0];
    setSpan((s) => (s[0] === next[0] && s[1] === next[1] ? s : next));
  };
  const first = Math.min(span[0], items.length - 1);
  const last = Math.min(span[1], items.length - 1);

  // "All" opens on things anyone knows; the microscopic ones are a scroll back
  useEffect(() => {
    const list = scroller.current;
    const start = topic === "all" ? list?.querySelector('[data-id="coffee-mug"]') : null;
    if (!list) return;
    list.scrollLeft = start ? list.scrollLeft + start.getBoundingClientRect().left - list.getBoundingClientRect().left - 16 : 0;
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [topic]);

  const tilt = (v: number) => scroller.current?.style.setProperty("--tilt", `${prefersReducedMotion() ? 0 : Math.max(-6, Math.min(6, v * -3))}deg`);
  const onDown = (e: PointerEvent) => {
    // Touch already scrolls natively, with momentum
    if (e.pointerType !== "mouse") return;
    cancelAnimationFrame(glide.current);
    drag.current = { x: e.clientX, v: 0, t: e.timeStamp };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || !scroller.current) return;
    const dx = e.clientX - d.x;
    scroller.current.scrollLeft -= dx;
    d.v = dx / Math.max(1, e.timeStamp - d.t);
    d.x = e.clientX;
    d.t = e.timeStamp;
    tilt(d.v);
  };
  const onUp = () => {
    let v = (drag.current?.v ?? 0) * 16;
    drag.current = null;
    if (prefersReducedMotion()) return; // no momentum after the pointer lets go
    const step = () => {
      v *= 0.94;
      if (Math.abs(v) < 0.5 || !scroller.current) return tilt(0);
      scroller.current.scrollLeft -= v;
      tilt(v / 16);
      glide.current = requestAnimationFrame(step);
    };
    step();
  };
  const page = (dir: number) => scroller.current?.scrollBy({ left: dir * scroller.current.clientWidth * 0.8, behavior: prefersReducedMotion() ? "instant" : "smooth" });

  return (
    <section aria-labelledby="shelf-title" className="bg-card py-10 lg:py-14 border-b-[12px] border-well">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 flex items-end justify-between gap-4">
        <h2 id="shelf-title" className="type-hero !text-[clamp(1.75rem,1rem+3vw,3.5rem)]">
          {catalog.length} things to measure
        </h2>
        <div className="flex gap-2 shrink-0">
          <button type="button" className="btn btn-secondary btn-icon" aria-label="Scroll back" onClick={() => page(-1)}>
            <ChevronLeft />
          </button>
          <button type="button" className="btn btn-secondary btn-icon" aria-label="Scroll forward" onClick={() => page(1)}>
            <ChevronRight />
          </button>
        </div>
      </div>
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 mt-6 overflow-x-auto" data-lenis-prevent>
        <Tabs
          label="Filter objects"
          panelId="shelf"
          tabs={TABS as { id: "all" | ScaleCategoryId; label: string }[]}
          value={topic}
          onChange={setTopic}
          className="w-max min-w-full"
        />
      </div>
      <div id="shelf" role="tabpanel" aria-label="Objects">
      <ul
        ref={scroller}
        tabIndex={0}
        aria-label="Objects, smallest first"
        data-lenis-prevent
        className="mt-2 flex items-end overflow-x-auto overscroll-x-contain px-4 sm:px-6 lg:px-10 pt-8 pb-4 cursor-grab active:cursor-grabbing select-none"
        onScroll={measure}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        {items.map((c, i) => (
          <motion.li
            key={`${topic}-${c.id}`}
            data-id={c.id}
            className="shelf-item shrink-0 flex flex-col items-center min-w-24"
            // Transform only, so nothing is hidden if the observer never fires
            initial={{ y: 32 }}
            whileInView={{ y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.42, ease: EASE_OUT, delay: (i % 8) * 0.06 }}
          >
            <span className="shelf-art flex items-end justify-center h-32 sm:h-40 px-3">
              <DieCut id={c.id} aspect={c.w / c.h} />
            </span>
            <span className="block w-full border-t-[10px] border-foreground pt-2 text-center">
              <span className="type-ui block whitespace-nowrap px-3">{c.name}</span>
              <span className="type-caption value">{size(c.metres)}</span>
            </span>
          </motion.li>
        ))}
      </ul>
      </div>
      {items.length > 0 && (
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10" aria-hidden="true">
          <div className="relative h-2 bg-secondary">
            <span
              className="absolute inset-y-0 bg-tangerine min-w-2"
              style={{ left: `${(first / items.length) * 100}%`, width: `${((last - first + 1) / items.length) * 100}%` }}
            />
          </div>
          <p className="type-caption value flex justify-between mt-1">
            <span>{size(items[first].metres)}</span>
            <span>{size(items[last].metres)}</span>
          </p>
        </div>
      )}
    </section>
  );
}
