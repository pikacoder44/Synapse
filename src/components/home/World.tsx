import type { ReactNode } from "react";
import { motion } from "motion/react";
import { Play } from "lucide-react";
import { EASE_OUT } from "@/motion/tokens";
import { useReducedMotion } from "@/motion/reducedMotion";
import type { LauncherGame } from "./launcherData";

interface WorldProps {
  game: LauncherGame;
  flip: boolean;
  best?: string;
  toy: ReactNode;
  extra?: ReactNode;
  onPlay: () => void;
  onLeaderboard: () => void;
}

/** One game's band: a huge title, the facts, the way in, and something to touch. */
export function World({ game, flip, best, toy, extra, onPlay, onLeaderboard }: WorldProps) {
  const reduced = useReducedMotion();
  return (
    <motion.section
      layout="position"
      data-game={game.id}
      aria-labelledby={`world-${game.id}`}
      id={`game-${game.id}`}
      initial={reduced ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.16 } }}
      className={`scroll-mt-14 relative overflow-hidden py-10 lg:py-16 border-b-[12px] border-edge ${flip ? "bg-section" : "bg-background"}`}
    >
      <motion.div
        className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 grid gap-8 lg:grid-cols-12 lg:gap-12 items-center"
        // Transform only: content stays visible even if the observer never fires
        initial={{ y: 32 }}
        whileInView={{ y: 0 }}
        viewport={{ once: true, amount: 0.15 }}
        transition={{ duration: 0.42, ease: EASE_OUT }}
      >
        <div className={`min-w-0 lg:col-span-5 ${flip ? "lg:order-2" : ""}`}>
          <motion.h3
            id={`world-${game.id}`}
            tabIndex={-1}
            className="type-hero !text-[clamp(2.25rem,1rem+2.6vw,3.6rem)]"
            initial={reduced ? false : { fontStretch: "80%" }}
            whileInView={{ fontStretch: "118%" }}
            viewport={{ once: true }}
            transition={{ duration: 0.7, ease: EASE_OUT }}
          >
            {game.title}
          </motion.h3>
          <div className="h-2 w-24 bg-primary mt-4" aria-hidden="true" />
          <p className="type-body mt-4 !text-lg">{game.description}</p>
          <dl className="flex flex-wrap gap-2 mt-4">
            {game.facts.map(([term, value]) => (
              <div key={term} className="border-l-4 border-edge bg-secondary px-3 py-1.5">
                <dt className="type-caption">{term}</dt>
                <dd className="value">{value}</dd>
              </div>
            ))}
          </dl>
          {best && (
            <p className="mt-4">
              <span className="type-caption mr-2">Your best</span>
              <span className="score-lg text-primary">{best}</span>
            </p>
          )}
          <div className="flex flex-wrap gap-3 mt-6">
            <button type="button" onClick={onPlay} className="btn btn-primary btn-lg flex-1 sm:flex-none" aria-label={`Play ${game.title}`}>
              <Play className="size-4 fill-current" />
              Play
            </button>
            <button type="button" onClick={onLeaderboard} className="btn btn-secondary btn-lg max-sm:px-4" aria-label={`${game.title} leaderboard`}>
              Leaderboard
            </button>
          </div>
          {extra}
        </div>
        <div className={`h-[400px] sm:h-[500px] lg:h-[580px] lg:col-span-7 min-w-0 notch-shadow max-lg:order-first ${flip ? "lg:order-1" : ""}`}>{toy}</div>
      </motion.div>
    </motion.section>
  );
}
