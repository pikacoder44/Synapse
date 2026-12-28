import { useSilhouette } from "@/lib/silhouettes";
import type { GameObject } from "@/game/types";

export type SilhouetteVariant = "reference" | "target" | "actual" | "guess";
export type SilhouetteOutcome = "elite" | "good" | "miss";

export interface SilhouetteProps {
  object?: GameObject;
  puzzle?: { svgUrl?: string; svgPath?: string; name?: string };
  variant?: SilhouetteVariant;
  outcome?: SilhouetteOutcome;
  isDragging?: boolean;
  isResizing?: boolean;
  className?: string;
  isGhost?: boolean;
}

/**
 * Minimal & authentic vector silhouette renderer.
 * Clean, sharp vector silhouettes with exact proportional baseline alignment.
 *
 * - Reference object: --reference.
 * - Target object (player control) and the locked guess: --target.
 * - Actual answer overlay: --correct, translucent so the guess shows through.
 */
export function SilhouetteSvg({
  object,
  puzzle,
  variant = "target",
  className = "",
  isGhost = false,
}: SilhouetteProps) {
  const item = object || puzzle;
  const svgUrl = item?.svgUrl || object?.silhouette?.svgUrl;
  const name = item?.name || "Silhouette";
  const { data, failed } = useSilhouette(svgUrl);

  let fillColor = "var(--target)";
  let opacity = 0.85;

  if (variant === "reference") {
    fillColor = "var(--reference)";
  } else if (variant === "actual") {
    fillColor = "var(--correct)";
    opacity = 0.6;
  } else if (variant === "guess") {
    opacity = 0.55;
  }

  if (isGhost) {
    opacity *= 0.35;
  }

  if (data) {
    return (
      <svg
        viewBox={data.viewBox}
        preserveAspectRatio="xMidYMax meet"
        className={`sil-in block h-full w-full overflow-visible ${className}`}
        style={{ opacity, fill: fillColor }}
        aria-label={name}
        role="img"
      >
        <path d={data.d} fillRule="evenodd" />
      </svg>
    );
  }

  // Same box as the art, so nothing shifts when it arrives
  return (
    <div
      className={`h-full w-full ${failed ? "border-2 border-dashed border-destructive" : "skeleton late"} ${className}`}
      role="img"
      aria-label={failed ? `${name} could not be loaded` : `Loading ${name}`}
    />
  );
}
