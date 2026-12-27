import type { GameObject, Puzzle } from "../../../game/types";
import type { ItemCategory, StoredPuzzle } from "../../../types/puzzle";
import rawPuzzleSets from "../../../data/puzzleSets.json";
import { sizeFor } from "../../../game/geometry";
import { POP_CULTURE_ITEMS } from "@/data/items/popCulture";
import type { ScaleCategoryId } from "@/data/scaleCategories";
import catalog from "@/data/catalog.json";

export type ScaleTier = "micro" | "everyday" | "macro" | "cosmic";

export interface ScaleItem {
  id: string;
  name: string;
  category: "micro" | "everyday" | "macro" | "cosmic";
  valueInMeters: number; // Ground truth in meters
  primaryDimension: "height" | "length" | "width" | "diameter";
  svgViewBox: { x?: number; y?: number; width: number; height: number };
  description: string;
}

const POP_CULTURE_IDS = new Set(POP_CULTURE_ITEMS.map((item) => item.id));

/**
 * Ground truth for every object except pop culture. Values and names live in
 * scripts/silhouettes/items.json; catalog.json is generated with tight art bounds.
 */
export const SCALE_ITEM_LIST: ScaleItem[] = catalog
  .filter((c) => !POP_CULTURE_IDS.has(c.id))
  .map((c) => ({
    id: c.id,
    name: c.name,
    category: c.category as ScaleTier,
    valueInMeters: c.metres,
    primaryDimension: c.axis as ScaleItem["primaryDimension"],
    svgViewBox: { x: 0, y: 0, width: c.w, height: c.h },
    description: c.description,
  }));

const TOPICS = new Map<string, readonly string[]>(catalog.map((c) => [c.id, c.topics]));

export const SCALE_ITEMS: Record<string, ScaleItem> = Object.fromEntries(
  SCALE_ITEM_LIST.map((item) => [item.id, item]),
);

/**
 * Converts a calibrated ScaleItem into a platform-compatible GameObject model.
 */
export function scaleItemToGameObject(item: ScaleItem): GameObject {
  return {
    id: item.id,
    name: item.name,
    category: item.category,
    actualMeasurement: item.valueInMeters,
    valueInMeters: item.valueInMeters,
    axis: item.primaryDimension,
    primaryDimension: item.primaryDimension,
    description: item.description,
    svgUrl: `/silhouettes/${item.id.replace(/-/g, "_")}.svg`,
    source: "Calibrated Ground Truth",
    silhouette: {
      viewBox: {
        x: item.svgViewBox.x ?? 0,
        y: item.svgViewBox.y ?? 0,
        width: item.svgViewBox.width,
        height: item.svgViewBox.height,
      },
      svgUrl: `/silhouettes/${item.id.replace(/-/g, "_")}.svg`,
    },
  };
}

export const POP_CULTURE_GAME_OBJECTS: Record<string, GameObject> = Object.fromEntries(
  POP_CULTURE_ITEMS.map((item) => [item.id, scaleItemToGameObject(item)]),
);

export const SCALE_GUESS_ITEMS: Record<string, GameObject> = {
  ...Object.fromEntries(
    SCALE_ITEM_LIST.map((item) => [item.id, scaleItemToGameObject(item)]),
  ),
  ...POP_CULTURE_GAME_OBJECTS,
};

/**
 * Categorizes an item's real-world measurement into its authoritative scale tier:
 * - micro: < 0.01 m (< 1 cm, sub-centimeter, microscopic)
 * - everyday: 0.01 m to 10 m (human and tabletop objects)
 * - macro: 10 m to 3000 m (vehicles, trees, architecture, structures)
 * - cosmic: > 3000 m (mountains, planets, celestial bodies, cosmic distances)
 */
export function getScaleTier(measurementMeters: number, category?: string): ScaleTier {
  if (category === "micro" || category === "everyday" || category === "macro" || category === "cosmic") {
    return category;
  }
  if (measurementMeters < 0.01) return "micro";
  if (measurementMeters <= 10) return "everyday";
  if (measurementMeters <= 3000) return "macro";
  return "cosmic";
}

/**
 * Validates whether two items can be paired in a game round:
 * - Microscopic items (< 1 cm / sub-millimeter) MUST only pair with other micro items.
 * - Cosmic items (> 3 km) MUST only pair with other cosmic items.
 * - Everyday/Human items MUST pair with everyday/human items (or smoothly adjacent macro with ratio <= 10).
 * - Maximum scale ratio between reference and target is capped to prevent absurd 10,000x gaps.
 */
export function isCompatiblePair(
  refMeasurement: number,
  refCategory: string | undefined,
  targetMeasurement: number,
  targetCategory: string | undefined,
): boolean {
  if (refMeasurement <= 0 || targetMeasurement <= 0) return false;

  const refTier = getScaleTier(refMeasurement, refCategory);
  const targetTier = getScaleTier(targetMeasurement, targetCategory);

  // 1. Strict Micro Isolation: Sub-millimeter items never pair with macro/cosmic items
  if (refTier === "micro" && targetTier !== "micro") return false;
  if (targetTier === "micro" && refTier !== "micro") return false;

  // 2. Strict Cosmic Isolation: Celestial/planetary items never pair with human or micro items
  if (refTier === "cosmic" && targetTier !== "cosmic") return false;
  if (targetTier === "cosmic" && refTier !== "cosmic") return false;

  const ratio = Math.max(
    refMeasurement / targetMeasurement,
    targetMeasurement / refMeasurement,
  );

  // 3. Same scale tier: allow calibrated comparisons (ratio <= 50)
  if (refTier === targetTier) {
    return ratio <= 50;
  }

  // 4. Smooth transitional boundary: everyday vs small macro (ratio <= 10)
  if (
    (refTier === "everyday" && targetTier === "macro") ||
    (refTier === "macro" && targetTier === "everyday")
  ) {
    return ratio <= 10;
  }

  return false;
}

/**
 * Calculates a calibrated initial guess scale for a puzzle round.
 * Prevents pairing a sub-millimeter item with macro human-scale default guesses.
 */
export function initialGuessScaleFor(
  reference: GameObject | ScaleItem,
  target: GameObject | ScaleItem,
): number {
  const refMeasurement =
    "actualMeasurement" in reference
      ? reference.actualMeasurement
      : reference.valueInMeters;
  const refSize = sizeFor(reference, refMeasurement);
  const targetDim = "primaryDimension" in target && target.primaryDimension ? target.primaryDimension : (target.axis ?? "height");
  const targetVb = "svgViewBox" in target ? target.svgViewBox : target.silhouette.viewBox;
  const targetAspect = targetVb.width / Math.max(1e-9, targetVb.height);

  if (targetDim === "height") {
    return refSize.h;
  }

  if (targetDim === "length" || targetDim === "width") {
    return refSize.h * targetAspect;
  }

  // diameter: if distinctly vertical strand/cross-section, diameter is width
  if (targetVb.height > targetVb.width * 1.5) {
    return refSize.h * targetAspect;
  }

  return refSize.h;
}

/**
 * Curated list of verified, category-bounded puzzle pairings
 */
export const SMART_PUZZLES: Puzzle[] = (rawPuzzleSets as StoredPuzzle[])
  .map((p): Puzzle | null => {
    const ref = SCALE_GUESS_ITEMS[p.referenceId];
    const target = SCALE_GUESS_ITEMS[p.targetId];
    if (!ref || !target) return null;

    if (
      !isCompatiblePair(
        ref.actualMeasurement,
        ref.category,
        target.actualMeasurement,
        target.category,
      )
    ) {
      return null;
    }

    return {
      id: p.id,
      reference: ref,
      target: target,
      category: p.category,
    };
  })
  .filter((p): p is Puzzle => p !== null);

/**
 * Curated list of verified Pop Culture puzzle pairings
 */
export const POP_CULTURE_PUZZLES: Puzzle[] = (() => {
  const popObjects = Object.values(POP_CULTURE_GAME_OBJECTS);
  const puzzles: Puzzle[] = [];

  // Pair 1: Pop Culture items paired against each other
  for (let i = 0; i < popObjects.length; i++) {
    for (let j = 0; j < popObjects.length; j++) {
      if (i === j) continue;
      const ref = popObjects[i];
      const target = popObjects[j];
      if (ref && target && isCompatiblePair(ref.actualMeasurement, ref.category, target.actualMeasurement, target.category)) {
        puzzles.push({
          id: `pop-${ref.id}-${target.id}`,
          reference: ref,
          target: target,
          category: target.category,
        });
      }
    }
  }

  // Pair 2: Well-known real-world anchors paired against Pop Culture targets
  const anchors = ["human", "child", "dog", "elephant", "car-sedan", "school-bus", "blue-whale", "statue-of-liberty"];
  for (const anchorId of anchors) {
    const ref = SCALE_GUESS_ITEMS[anchorId];
    if (!ref) continue;
    for (const target of popObjects) {
      if (isCompatiblePair(ref.actualMeasurement, ref.category, target.actualMeasurement, target.category)) {
        puzzles.push({
          id: `pop-${ref.id}-${target.id}`,
          reference: ref,
          target: target,
          category: target.category,
        });
      }
    }
  }

  return puzzles;
})();

/**
 * Filter smart puzzles by ScaleCategoryId (the target's topics) or legacy scale tier
 */
export function getSmartPuzzlesByCategory(
  category?: ScaleCategoryId | ItemCategory,
): Puzzle[] {
  if (!category) return SMART_PUZZLES;
  if (category === "pop-culture") return POP_CULTURE_PUZZLES;
  if (category === "micro" || category === "macro") {
    return SMART_PUZZLES.filter((p) => p.category === category);
  }
  return SMART_PUZZLES.filter((p) => TOPICS.get(p.target.id)?.includes(category));
}

/**
 * Generates a session of unique compatible puzzles with smart scale bounds.
 */
export function generateSmartSession(options?: {
  count?: number;
  category?: ScaleCategoryId | ItemCategory;
  excludeIds?: string[];
}): Puzzle[] {
  const count = options?.count ?? 5;
  const excludeSet = new Set(options?.excludeIds || []);
  const pool = options?.category
    ? getSmartPuzzlesByCategory(options.category)
    : SMART_PUZZLES;

  const shuffled = [...pool]
    .filter((p) => !excludeSet.has(p.id))
    .sort(() => Math.random() - 0.5);

  const session: Puzzle[] = [];
  const usedTargetIds = new Set<string>();

  // Pass 1: Unique target items within compatible bounds
  for (const p of shuffled) {
    if (session.length >= count) break;
    if (!usedTargetIds.has(p.target.id)) {
      usedTargetIds.add(p.target.id);
      session.push(p);
    }
  }

  // Pass 2: Fill remaining if needed
  if (session.length < count) {
    for (const p of shuffled) {
      if (session.length >= count) break;
      if (!session.some((s) => s.id === p.id)) {
        session.push(p);
      }
    }
  }

  // Fallback to pool or all SMART_PUZZLES
  if (session.length < count) {
    const fallbackPool = pool.length > 0 ? pool : SMART_PUZZLES;
    for (const p of fallbackPool) {
      if (session.length >= count) break;
      if (!session.some((s) => s.id === p.id)) {
        session.push(p);
      }
    }
  }

  return session;
}

