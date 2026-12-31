import { useEffect, useReducer, useRef, useState } from "react";
import { preconnect } from "react-dom";
import { motion, useInView } from "motion/react";
import { ChevronsDown, ChevronsLeft, ChevronsRight, ExternalLink, Play, RotateCcw } from "lucide-react";
import {
  isMissingThumbnail,
  LOAD_TIMEOUT_MS,
  PLAYER_ORIGIN,
  PLAYER_URL,
  playerState,
  THUMBNAIL_URLS,
  WATCH_URL,
} from "@/lib/introVideo";
import { useReducedMotion } from "@/motion/reducedMotion";
import { DUR, EASE_OUT } from "@/motion/tokens";

const warmUp = () => preconnect(PLAYER_ORIGIN);

/** The platform's video. A thumbnail stands in for YouTube until the visitor presses play. */
export function VideoIntro() {
  const [state, send] = useReducer(playerState, "idle");
  const [attempt, setAttempt] = useState(0);
  const [thumbnail, setThumbnail] = useState(0);
  const player = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const seen = useInView(stage, { once: true, amount: 0.4 });
  const reduced = useReducedMotion();

  const play = () => {
    // The pressed button is about to go: keep the keyboard on the player
    player.current?.focus({ preventScroll: true });
    setAttempt((n) => n + 1);
    send("play");
    if (!navigator.onLine) send("offline");
  };

  useEffect(() => {
    if (state !== "loading") return;
    const timer = window.setTimeout(() => send("timeout"), LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [state, attempt]);

  useEffect(() => {
    // Hand the keyboard to YouTube's controls, unless the visitor has moved on
    if (state === "ready" && document.activeElement === player.current) frame.current?.focus({ preventScroll: true });
  }, [state]);

  const nextThumbnail = () => setThumbnail((i) => Math.min(i + 1, THUMBNAIL_URLS.length - 1));

  return (
    <section aria-labelledby="video-title" className="band">
      <div className="wrap">
        <div className="section-head">
          <div>
            <p className="type-ui text-tangerine uppercase tracking-[0.08em] mb-3">Get to know Synapse</p>
            <h2 id="video-title" className="section-title">See Synapse in Action</h2>
          </div>
          <p className="type-body">
            Three games. Endless challenges. Discover a platform built to test your reflexes, perception, and estimation skills.
          </p>
        </div>

        {/* Rises into place once. Under reduced motion it is simply there */}
        <motion.div
          ref={stage}
          className="video-stage"
          data-seen={seen || undefined}
          initial={reduced ? false : { opacity: 0, y: 24 }}
          animate={reduced || seen ? { opacity: 1, y: 0 } : undefined}
          transition={{ duration: DUR.slow / 1000, ease: EASE_OUT }}
        >
          {state === "idle" && (
            <div aria-hidden="true">
              <ChevronsDown className="video-arrow video-arrow-top" />
              <ChevronsRight className="video-arrow video-arrow-left" />
              <ChevronsLeft className="video-arrow video-arrow-right" />
            </div>
          )}
          <div ref={player} tabIndex={-1} data-state={state} className="video-player">
            {state === "idle" ? (
              <button type="button" className="video-facade" onClick={play} onPointerEnter={warmUp} onFocus={warmUp} aria-label="Play video: See Synapse in Action">
                <img
                  src={THUMBNAIL_URLS[thumbnail]}
                  alt=""
                  width={1280}
                  height={720}
                  loading="lazy"
                  onError={nextThumbnail}
                  onLoad={(e) => isMissingThumbnail(e.currentTarget.naturalWidth) && nextThumbnail()}
                />
                <span className="video-play" aria-hidden="true">
                  <span className="video-key notch">
                    <Play className="size-8 fill-current" />
                  </span>
                </span>
              </button>
            ) : (
              <>
                {/* Kept after a timeout, so a slow frame can still arrive. A retry starts a new one */}
                <iframe
                  key={attempt}
                  ref={frame}
                  src={PLAYER_URL}
                  title="Synapse introduction video (YouTube player)"
                  allow="autoplay; encrypted-media; picture-in-picture; fullscreen; web-share"
                  allowFullScreen
                  // YouTube refuses to play in a frame that sends no referrer
                  referrerPolicy="strict-origin-when-cross-origin"
                  onLoad={() => send("loaded")}
                />
                {state === "loading" && (
                  <div className="video-cover" aria-hidden="true">
                    <span className="video-spinner" />
                    <p className="type-ui">Loading video…</p>
                  </div>
                )}
                {state === "failed" && (
                  <div className="video-cover">
                    <p className="type-ui">The video did not load.</p>
                    <div className="flex flex-wrap justify-center gap-3">
                      <a href={WATCH_URL} target="_blank" rel="noopener noreferrer" className="btn btn-primary">
                        Watch on YouTube
                        <ExternalLink className="size-4" aria-hidden="true" />
                      </a>
                      <button type="button" onClick={play} className="btn btn-secondary">
                        <RotateCcw className="size-4" aria-hidden="true" />
                        Try again
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </motion.div>

        <p role="status" className="sr-only">
          {state === "loading" ? "Loading video…" : state === "failed" ? "The video did not load. Watch it on YouTube or try again." : ""}
        </p>
        {/* Always offered: a loaded frame is no proof that the video plays */}
        <p className="mt-4 text-center">
          <a href={WATCH_URL} target="_blank" rel="noopener noreferrer" className="video-link type-ui">
            Watch on YouTube
            <ExternalLink className="size-4" aria-hidden="true" />
          </a>
        </p>
      </div>
    </section>
  );
}
