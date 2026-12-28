import {
  useState,
  useEffect,
  useLayoutEffect,
  type ReactNode,
  useRef,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import {
  rectToScreen,
  layoutResult,
  screenToWorld,
  worldToScreen,
  sizeFor,
  type Rect,
  type Vec,
  type Viewport,
  type Camera,
} from "@/game/geometry";
import {
  guessRect,
  referenceRect,
  type GameApi,
} from "@/game/useGame";
import { retrySilhouettes, useSilhouette } from "@/lib/silhouettes";
import { motion } from "motion/react";
import { EASE_IN_OUT } from "@/motion/tokens";
import { prefersReducedMotion } from "@/motion/reducedMotion";
import { SilhouetteSvg } from "@/components/game/Silhouette";
import { ScaleLoupe } from "@/components/game/ScaleLoupe";
import { CameraControls } from "@/components/game/CameraControls";
import { generateSmartSession } from "./data/items";
import type { ScaleCategoryId } from "@/data/scaleCategories";

const KEY_MOVE_PX = 10;
const KEY_RESIZE = 1.04;
export const CANVAS_MAX_HEIGHT_PX = 320; // Maximum drawable vertical height in pixels
export const MIN_SILHOUETTE_PX = 4;

/**
 * Calculates screen-space positioning for a world rect.
 * Ensures strict metric proportionality without artificial distortion.
 */
export function calculateScreenBox(
  rect: Rect,
  camera: Camera,
  viewport: Viewport,
): { width: number; height: number; left: number; top: number; style: CSSProperties } {
  const b = rectToScreen(rect, camera, viewport);
  const width = Math.max(1, b.width);
  const height = Math.max(1, b.height);

  return {
    width,
    height,
    left: b.left,
    top: b.top,
    style: {
      width,
      height,
      transform: `translate3d(${b.left}px, ${b.top}px, 0)`,
    },
  };
}

// Backward compatibility alias
export const calculateNormalizedBox = calculateScreenBox;

function boxStyle(rect: Rect, game: GameApi): CSSProperties {
  const s = game.state;
  if (!s) return {};
  return calculateScreenBox(rect, s.camera, s.viewport).style;
}

type DragState =
  | { kind: "move"; pointerId: number; grabOffset: Vec }
  | {
      kind: "resize";
      pointerId: number;
      startX: number;
      startY: number;
      scale: number;
      diagPx: number;
    };

export function ScaleGuessCanvas({
  game,
  category,
  isPickerOpen = false,
}: {
  game: GameApi;
  category?: ScaleCategoryId;
  isPickerOpen?: boolean;
  onOpenCategoryPicker?: () => void;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef<HTMLDivElement>(null);
  const drag = useRef<DragState | null>(null);
  const [interactionKind, setInteractionKind] = useState<"move" | "resize" | null>(null);
  const { state: live } = game;
  // Zoom per viewport pixel at lock-in, so that later zoom presses still apply to the reframed result
  const [lockZoom, setLockZoom] = useState<number | null>(null);
  const zoomPerPx = live && live.phase !== "PLAYING" ? live.camera.zoom / live.viewport.width : null;
  if ((zoomPerPx === null) !== (lockZoom === null)) setLockZoom(zoomPerPx);

  const getScreenPt = (e: PointerEvent): Vec | null => {
    const el = viewportRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  // Measure the viewport and initialize session with smart category bounds
  const prevCategoryRef = useRef<ScaleCategoryId | undefined>(category);
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const vp = { width: el.clientWidth, height: el.clientHeight };
    if (!vp.width || !vp.height) return;

    if (!game.state) {
      game.init(generateSmartSession({ category }), vp);
      prevCategoryRef.current = category;
    } else if (prevCategoryRef.current !== category) {
      prevCategoryRef.current = category;
      game.restartGame(generateSmartSession({ category }));
    }
    // Size changes come from the ResizeObserver below. Dispatching the viewport here too, after every
    // render, could hit React's update depth limit when a resize key was pressed rapidly.
  }, [category, game]);

  // Before the first paint, so the board is never seen without its match
  useLayoutEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    // `game` is the first render's object here, so remember that the match exists:
    // without this every resize or rotation dealt a new match
    let initialised = false;
    const measure = () => {
      const vp = { width: el.clientWidth, height: el.clientHeight };
      if (!vp.width || !vp.height) return;
      if (!initialised && !game.state) {
        initialised = true;
        game.init(generateSmartSession({ category }), vp);
      } else {
        game.setViewport(vp);
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const playing = live?.phase === "PLAYING";
  const refArt = useSilhouette(live?.puzzle.reference.svgUrl);
  const targetArt = useSilhouette(live?.puzzle.target.svgUrl);

  // A new round, or closing the category dialog, puts focus on the object the player resizes
  const puzzleId = live?.puzzle.id;
  // Closing the dialog without a new match leaves focus on the button that opened it
  const session = live?.sessionPuzzles;
  const focusedRound = useRef<{ session?: unknown; puzzleId?: string }>({});
  useEffect(() => {
    if (!playing || isPickerOpen) return;
    const sameRound = focusedRound.current.session === session && focusedRound.current.puzzleId === puzzleId;
    focusedRound.current = { session, puzzleId };
    if (sameRound && document.activeElement !== document.body) return;
    targetRef.current?.focus({ preventScroll: true });
  }, [playing, puzzleId, session, isPickerOpen]);

  // Result view: reference, guess and truth stand apart on one baseline at one scale
  let state = live;
  let actualRect: Rect | null = null;
  if (live && !playing) {
    const { reference, target } = live.puzzle;
    const ref = sizeFor(reference, reference.actualMeasurement);
    const guess = sizeFor(target, live.finalGuessScale ?? live.guessScale);
    const truth = sizeFor(target, target.actualMeasurement);
    const { xs, camera } = layoutResult([ref, guess, truth], live.viewport);
    const k = zoomPerPx && lockZoom ? zoomPerPx / lockZoom : 1;
    actualRect = { minX: xs[2] - truth.w / 2, maxX: xs[2] + truth.w / 2, minY: 0, maxY: truth.h };
    state = {
      ...live,
      referenceCenter: { x: xs[0], y: ref.h / 2 },
      targetCenter: { x: xs[1], y: guess.h / 2 },
      camera: { cx: camera.cx, cy: camera.cy / k, zoom: camera.zoom * k },
    };
  }
  const shown: GameApi = { ...game, state };

  const onTargetDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!state || !playing || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const screenPt = getScreenPt(e);
    if (!screenPt) return;
    const worldPt = screenToWorld(screenPt, state.camera, state.viewport);
    drag.current = {
      kind: "move",
      pointerId: e.pointerId,
      grabOffset: {
        x: state.targetCenter.x - worldPt.x,
        y: state.targetCenter.y - worldPt.y,
      },
    };
    setInteractionKind("move");
  };

  const onHandleDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (!state || !playing || e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const size = sizeFor(state.puzzle.target, state.guessScale);
    drag.current = {
      kind: "resize",
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      scale: state.guessScale,
      diagPx: Math.max(12, ((size.w + size.h) / 2) * state.camera.zoom),
    };
    setInteractionKind("resize");
  };

  const onPointerMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || !state || e.pointerId !== d.pointerId) return;

    if (d.kind === "move") {
      const screenPt = getScreenPt(e);
      if (!screenPt) return;
      const worldPt = screenToWorld(screenPt, state.camera, state.viewport);
      game.moveTarget({
        x: worldPt.x + d.grabOffset.x,
        y: worldPt.y + d.grabOffset.y,
      });
    } else {
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      // Up/right grows, down/left shrinks
      const factor = Math.max(0.01, (d.diagPx + (dx - dy)) / d.diagPx);
      game.resizeTarget(d.scale * factor);
    }
  };

  const endDrag = (e: PointerEvent) => {
    if (drag.current && drag.current.pointerId === e.pointerId) {
      drag.current = null;
      setInteractionKind(null);
    }
  };

  const cancelDrag = () => {
    drag.current = null;
    setInteractionKind(null);
  };

  const onTargetKey = (e: KeyboardEvent) => {
    if (!state || !playing) return;
    const step = KEY_MOVE_PX / Math.max(1e-9, state.camera.zoom);
    const { x, y } = state.targetCenter;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    };
    const mv = moves[e.key];
    if (mv) {
      e.preventDefault();
      game.moveTarget({ x: x + mv[0], y: y + mv[1] });
    } else if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      game.resizeTarget(state.guessScale * KEY_RESIZE);
    } else if (e.key === "-") {
      e.preventDefault();
      game.resizeTarget(state.guessScale / KEY_RESIZE);
    }
  };

  return (
    <div className="relative">
    <div
      ref={viewportRef}
      className="game-viewport relative w-full h-[clamp(260px,calc(100svh-373px),420px)] sm:h-[clamp(280px,calc(100svh-300px),720px)] touch-none select-none overflow-hidden"
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={cancelDrag}
      onLostPointerCapture={cancelDrag}
      role="application"
      aria-label="ScaleGuess Canvas Board"
    >
      {state && (
        <>
          {/* The floor under the baseline */}
          <div
            className="absolute inset-x-0 bottom-0 overflow-hidden pointer-events-none bg-secondary"
            style={{ top: worldToScreen({ x: 0, y: 0 }, state.camera, state.viewport).y }}
            aria-hidden="true"
          >
            <div className="floor" style={{ height: "260%" }} />
          </div>

          {/* Baseline */}
          <div
            className="absolute inset-x-0 z-[1] h-0.5 bg-soft pointer-events-none"
            style={{
              top: `${worldToScreen({ x: 0, y: 0 }, state.camera, state.viewport).y}px`,
            }}
            aria-hidden="true"
          />

          {/* SVG Silhouette Stage: Unclipped, overflow-visible */}
          <div
            className="absolute inset-0 pointer-events-none overflow-visible"
            style={{ overflow: "visible" }}
          >
            {/* Reference Object */}
            <SceneBox
              rect={referenceRect(state)}
              game={shown}
              className="z-10"
            >
              <div key={state.puzzle.reference.id} className="anim-drop size-full">
                <SilhouetteSvg object={state.puzzle.reference} variant="reference" />
              </div>
            </SceneBox>

            {/* Target Silhouettes in RESULT phase */}
            {actualRect && (
              <>
                {/* Player's locked guess silhouette */}
                <SceneBox
                  rect={guessRect(state)}
                  game={shown}
                  className="z-10 outline-2 outline-dashed outline-target"
                >
                  <SilhouetteSvg
                    key={state.puzzle.target.id}
                    object={state.puzzle.target}
                    variant="guess"
                  />
                </SceneBox>

                {/* The true size, in its own place beside the guess */}
                <SceneBox rect={actualRect} game={shown} className="z-20">
                  {/* The truth starts at the guessed size and grows or shrinks to its own, feet planted */}
                  <motion.div
                    className="size-full outline-2 outline-correct"
                    style={{ transformOrigin: "50% 100%" }}
                    initial={prefersReducedMotion() ? false : { scale: state.guessScale / state.puzzle.target.actualMeasurement }}
                    animate={{ scale: 1 }}
                    transition={{ delay: 0.08, duration: 0.52, ease: EASE_IN_OUT }}
                  >
                    <SilhouetteSvg
                      key={state.puzzle.target.id}
                      object={state.puzzle.target}
                      variant="actual"
                    />
                  </motion.div>
                </SceneBox>
                <HeightLines
                  guessY={rectToScreen(guessRect(state), state.camera, state.viewport).top}
                  actualY={rectToScreen(actualRect, state.camera, state.viewport).top}
                />
                {(
                  [
                    ["Reference", referenceRect(state)],
                    ["Your guess", guessRect(state)],
                    ["Actual", actualRect],
                  ] as const
                ).map(([label, rect]) => (
                  <span
                    key={label}
                    data-label={label}
                    className="absolute z-30 -translate-x-1/2 whitespace-nowrap rounded-sm bg-board px-1 text-[13px] leading-[18px]"
                    style={{
                      left: worldToScreen({ x: (rect.minX + rect.maxX) / 2, y: 0 }, state.camera, state.viewport).x,
                      top: worldToScreen({ x: 0, y: 0 }, state.camera, state.viewport).y + 7,
                    }}
                  >
                    {label}
                  </span>
                ))}
              </>
            )}
          </div>

          {/* Target Box during Active Guessing */}
          {playing && (
            <div
              ref={targetRef}
              className="target-box absolute left-0 top-0 cursor-grab active:cursor-grabbing z-20 overflow-visible"
              style={{ ...boxStyle(guessRect(state), shown), overflow: "visible" }}
              onPointerDown={onTargetDown}
              onLostPointerCapture={cancelDrag}
              onKeyDown={onTargetKey}
              tabIndex={0}
              role="group"
              aria-label={`${state.puzzle.target.name}, your estimate. Drag to reposition; drag top-right handle or press +/- to resize.`}
            >
              <div
                key={state.puzzle.target.id}
                className="anim-drop w-full h-full overflow-visible"
                style={{ overflow: "visible" }}
              >
                <SilhouetteSvg
                  key={state.puzzle.target.id}
                  object={state.puzzle.target}
                  variant="target"
                  isDragging={interactionKind === "move"}
                  isResizing={interactionKind === "resize"}
                />
              </div>

              {/* Corner Resize Handle */}
              <button
                type="button"
                className="resize-handle"
                data-active={interactionKind === "resize"}
                aria-label="Resize target (drag up-right to enlarge)"
                onPointerDown={onHandleDown}
                onLostPointerCapture={cancelDrag}
                onKeyDown={(e) => {
                  if (e.key === "ArrowUp" || e.key === "ArrowRight") {
                    e.preventDefault();
                    e.stopPropagation();
                    game.resizeTarget(state.guessScale * KEY_RESIZE);
                  } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
                    e.preventDefault();
                    e.stopPropagation();
                    game.resizeTarget(state.guessScale / KEY_RESIZE);
                  }
                }}
              />
            </div>
          )}

          {(refArt.failed || targetArt.failed) && (
            <div role="alert" className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-4 bg-well/90">
              <p className="type-heading">Couldn't load this object</p>
              <button type="button" className="btn btn-primary" onClick={retrySilhouettes}>
                Retry
              </button>
            </div>
          )}

          {/* Camera Controls: above the height lines, which pass behind */}
          <div className="absolute top-3 right-3 z-40 bg-card border rounded-md">
            <CameraControls game={game} />
          </div>
        </>
      )}

      {!state && (
        <p className="late absolute inset-0 flex items-center justify-center type-caption">
          Loading round
        </p>
      )}
    </div>
    {state && <ScaleLoupe key={state.puzzle.id} state={state} actualRect={actualRect} />}
    </div>
  );
}

/** A rule at the height of the guess (dashed) and of the truth (solid), so they differ without colour. */
function HeightLines({ guessY, actualY }: { guessY: number; actualY: number }) {
  return (
    <>
      <div className="draw-x absolute inset-x-0 z-[2] border-t border-dashed border-target" style={{ top: guessY }} />
      <div className="draw-x absolute inset-x-0 z-[2] border-t border-correct" style={{ top: actualY }} />
    </>
  );
}

function SceneBox({
  rect,
  game,
  className,
  children,
}: {
  rect: Rect;
  game: GameApi;
  className: string;
  children: ReactNode;
}) {
  return (
    <div
      className={`pointer-events-none absolute left-0 top-0 overflow-visible ${className}`}
      style={{ ...boxStyle(rect, game), overflow: "visible" }}
    >
      {children}
    </div>
  );
}

export const GameBoard = ScaleGuessCanvas;
export default ScaleGuessCanvas;
