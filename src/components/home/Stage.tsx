import { Component, lazy, Suspense, useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { motion } from "motion/react";
import { Play } from "lucide-react";
import { StageFallback } from "@/scene/StageFallback";
import { useCanRender3D } from "@/scene/useCanRender3D";
import type { Picked } from "@/scene/StageCanvas";
import { SPRING } from "@/motion/tokens";
import { prefersReducedMotion } from "@/motion/reducedMotion";
import type { LauncherGame } from "./launcherData";

const StageCanvas = lazy(() => import("@/scene/StageCanvas"));

const SHORT: Record<string, string> = { "scale-guess": "Scale", "not-color-blind": "Color", "human-benchmark": "Reflex" };

/** A failed 3D chunk or a driver crash leaves the DOM stage in place. */
class Keep extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

interface StageProps {
  games: LauncherGame[];
  activeId: string;
  onSelect: (id: string) => void;
  bests: Record<string, string>;
  onPlay: (game: LauncherGame) => void;
  onLeaderboard: (game: LauncherGame) => void;
}

export function Stage({ games, activeId, onSelect, bests, onPlay, onLeaderboard }: StageProps) {
  const active = games.find((g) => g.id === activeId) ?? games[0];
  const can3D = useCanRender3D();
  const [painted, setPainted] = useState(false);
  const [lost, setLost] = useState(false);
  const [visible, setVisible] = useState(true);
  const [wide, setWide] = useState(() => window.matchMedia("(min-width: 1024px)").matches);
  const [picked, setPicked] = useState<Picked | null>(null);
  const root = useRef<HTMLElement>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const show3D = can3D && !lost;

  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const update = () => setWide(query.matches);
    query.addEventListener("change", update);
    const io = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    io.observe(root.current!);
    return () => {
      query.removeEventListener("change", update);
      io.disconnect();
    };
  }, []);

  const select = (id: string) => {
    setPicked(null);
    onSelect(id);
  };
  const step = (dir: number) => {
    const i = games.findIndex((g) => g.id === active.id);
    select(games[(i + dir + games.length) % games.length].id);
  };

  const parallax = (e: PointerEvent<HTMLElement>) => {
    if (e.pointerType === "touch" || prefersReducedMotion()) return;
    e.currentTarget.style.setProperty("--px", String((e.clientX / window.innerWidth) * 2 - 1));
    e.currentTarget.style.setProperty("--py", String((e.clientY / window.innerHeight) * 2 - 1));
  };

  return (
    <section
      ref={root}
      data-game={active.id}
      aria-label="Featured game"
      onPointerMove={parallax}
      className="relative flex flex-col overflow-hidden bg-background min-h-[560px] h-[calc(100svh-56px)] max-h-[920px]"
    >
      {/* The wordmark stands behind the figures */}
      <p aria-hidden="true" className="type-mega absolute inset-x-0 top-3 lg:top-6 text-center text-secondary select-none leading-[0.82]">
        <span className="anim-stretch inline-block max-sm:text-[13.6vw]">Synapse</span>
      </p>

        <div
          className="relative flex-1 min-h-0 lg:absolute lg:inset-0 lg:bottom-[76px]"
          style={{ touchAction: "pan-y" }}
          onPointerDown={(e) => (swipe.current = { x: e.clientX, y: e.clientY })}
          onPointerUp={(e) => {
            const from = swipe.current;
            swipe.current = null;
            if (!from || e.pointerType !== "touch") return;
            const dx = e.clientX - from.x;
            if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(e.clientY - from.y) * 1.5) step(dx < 0 ? 1 : -1);
          }}
        >
          {!(show3D && painted) && (
            <div className="absolute inset-0 lg:left-[40%]">
              <StageFallback active={active.id} />
            </div>
          )}
          {show3D && (
            <div className={`absolute inset-0 transition-opacity duration-500 ${painted ? "opacity-100" : "opacity-0"}`}>
              <Keep>
                <Suspense fallback={null}>
                  <StageCanvas
                    active={active.id}
                    shift={wide ? 0.44 : 0}
                    paused={!visible}
                    onReady={() => setTimeout(() => setPainted(true), 250)}
                    onLost={() => setLost(true)}
                    onPick={setPicked}
                  />
                </Suspense>
              </Keep>
            </div>
          )}
          {picked && (
            <motion.p
              key={`${picked.name}${picked.x}`}
              role="status"
              className="absolute z-10 slab px-3 py-2 pointer-events-none whitespace-nowrap -translate-x-1/2"
              style={{ left: picked.x, top: picked.y - 70, originY: 1 }}
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={SPRING}
            >
              <span className="type-ui block">{picked.name}</span>
              <span className="value text-primary">{picked.size}</span>
            </motion.p>
          )}
        </div>

      <div className="relative mt-auto w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 pointer-events-none">
        <div className="pointer-events-auto w-full lg:w-fit pb-4 lg:pb-6">
          <h1 className="type-hero max-w-[13ch] !text-[clamp(2rem,1rem+3.6vw,4.75rem)] [@media(max-height:700px)]:lg:!text-[52px] anim-rise">
            How sharp are your senses?
          </h1>
          <p className="type-body mt-2 lg:mt-3 anim-rise" style={{ animationDelay: "60ms" }}>
            Three games. Five rounds each.
          </p>
          <div className="flex flex-wrap gap-2 sm:gap-3 mt-4 lg:mt-6 anim-rise" style={{ animationDelay: "120ms" }}>
            <Magnet>
              <button type="button" onClick={() => onPlay(active)} className="btn btn-primary btn-lg w-full max-sm:!px-3">
                <Play className="size-4 fill-current" />
                Play<span className="max-sm:hidden">{active.title === "Human Benchmark" ? "Reflex" : active.title}</span>
              </button>
            </Magnet>
            <button type="button" onClick={() => onLeaderboard(active)} className="btn btn-secondary btn-lg max-sm:!px-3 max-sm:[font-stretch:100%]">
              Leaderboard
            </button>
          </div>
        </div>
      </div>

      <div role="group" aria-label="Choose a game" className="relative grid grid-cols-3 border-t-2 border-border bg-well">
        {games.map((g) => (
          <button
            key={g.id}
            type="button"
            data-game={g.id}
            aria-pressed={g.id === active.id}
            onClick={() => select(g.id)}
            className="relative min-h-16 lg:min-h-[76px] px-3 lg:px-10 text-left transition-colors hover:bg-card aria-pressed:bg-card focus-visible:-outline-offset-2"
          >
            <span aria-hidden="true" className="absolute inset-x-0 -top-0.5 h-1 bg-primary" />
            {g.id === active.id && <motion.span layoutId="stage-ink" className="absolute inset-x-0 -top-0.5 h-1.5 bg-primary" transition={SPRING} />}
            <span className="type-heading block truncate">
              <span className="md:hidden">{SHORT[g.id]}</span>
              <span className="max-md:hidden">{g.title}</span>
            </span>
            <span className="type-caption block leading-tight">{bests[g.id] ? <>Best <span className="whitespace-nowrap">{bests[g.id]}</span></> : <span className="max-md:hidden">{g.caption}</span>}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

/** The one magnetic control: the hero Play key leans up to 6px toward a fine pointer. */
function Magnet({ children }: { children: ReactNode }) {
  return (
    <span
      className="inline-block max-sm:flex-1 transition-transform duration-150"
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse" || prefersReducedMotion()) return;
        const r = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.transform = `translate(${((e.clientX - r.left) / r.width - 0.5) * 12}px, ${((e.clientY - r.top) / r.height - 0.5) * 12}px)`;
      }}
      onPointerLeave={(e) => (e.currentTarget.style.transform = "")}
    >
      {children}
    </span>
  );
}
