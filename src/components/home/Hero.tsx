import { useEffect, useRef } from "react";
import { useLenis } from "lenis/react";
import { useInView } from "motion/react";
import { ArrowDown } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { prefersReducedMotion } from "@/motion/reducedMotion";
import { RouteLink, type Navigate } from "./RouteLink";

/** What Synapse is, over its key art. `onTop` reports whether the page is still at the very top. */
export function Hero({ onNavigate, onTop }: { onNavigate: Navigate; onTop: (top: boolean) => void }) {
  const { isAuthenticated, isLoading } = useAuth();
  const signedIn = isAuthenticated || isLoading;
  const lenis = useLenis();
  const top = useRef<HTMLSpanElement>(null);
  const atTop = useInView(top, { initial: true });
  useEffect(() => onTop(atTop), [atTop, onTop]);

  return (
    <section aria-labelledby="hero-title" className="hero">
      <span ref={top} aria-hidden="true" className="absolute top-0 left-0 size-6" />
      <div className="wrap relative">
        <h1 id="hero-title" className="hero-title">
          <span className="block anim-rise">Pick a game.</span> <span className="block anim-rise [animation-delay:80ms]">Beat the board.</span>
        </h1>
        <p className="hero-lead anim-rise [animation-delay:160ms]">
          Synapse is a free gaming platform for your eye, your memory and your reflexes. Play in the browser, climb the leaderboards and track every score.
        </p>
        <div className="mt-7 flex flex-wrap gap-3 max-sm:gap-2 max-sm:[&>*]:!px-[min(16px,3.4vw)] max-sm:[&>*]:!text-[clamp(12px,3.6vw,14px)] anim-rise [animation-delay:240ms]">
          <a
            href="#games"
            className="btn btn-primary btn-lg"
            onClick={(e) => {
              e.preventDefault();
              const games = document.getElementById("games");
              if (!games) return;
              // A native smooth scroll and Lenis would both move the page. scroll-mt-20 is the 80
              if (lenis) lenis.scrollTo(games.getBoundingClientRect().top + window.scrollY - 80);
              else games.scrollIntoView({ behavior: prefersReducedMotion() ? "instant" : "smooth" });
            }}
          >
            Explore games
            <ArrowDown className="size-4 max-sm:hidden" aria-hidden="true" />
          </a>
          <RouteLink to={signedIn ? "profile" : "register"} onNavigate={onNavigate} className="btn btn-secondary btn-lg">
            {signedIn ? "My stats" : "Create account"}
          </RouteLink>
        </div>
      </div>
      <img
        src="/assets/home/hero.webp"
        srcSet="/assets/home/hero-m.webp 900w, /assets/home/hero.webp 1800w"
        sizes="(max-width: 1023px) 100vw, 1000px"
        width={1800}
        height={1500}
        alt=""
        fetchPriority="high"
        className="hero-art"
      />
    </section>
  );
}
