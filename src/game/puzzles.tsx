import type { GameObject, Puzzle } from "./types";
import type { PuzzleItem, StoredPuzzle, ItemCategory } from "@/types/puzzle";
import rawPuzzles from "../data/puzzles.json";
import rawPuzzleSets from "../data/puzzleSets.json";

/**
 * Map Wikidata-ingested items to GameObject models for the game engine.
 * Reads exact zero-empty-space viewBox directly from normalized item records.
 */
export const GAME_OBJECTS: Record<string, GameObject> = Object.fromEntries(
  (rawPuzzles as PuzzleItem[]).map((item) => {
    const vb = item.viewBox ?? { x: 0, y: 0, width: 100, height: 100 };
    const obj: GameObject = {
      id: item.id,
      name: item.name,
      actualMeasurement: item.actualMeasurementMeters,
      valueInMeters: item.actualMeasurementMeters,
      axis: item.axis,
      primaryDimension: item.axis,
      description: item.description,
      category: item.category,
      svgUrl: item.svgUrl,
      source: item.source,
      silhouette: {
        viewBox: vb,
        svgUrl: item.svgUrl,
      },
    };
    return [item.id, obj];
  }),
);

/**
 * Group GameObjects by scale tiers.
 */
export const OBJECTS_BY_CATEGORY: Record<ItemCategory, GameObject[]> = {
  micro: [],
  everyday: [],
  macro: [],
  cosmic: [],
};

for (const obj of Object.values(GAME_OBJECTS)) {
  const cat = obj.category;
  if (cat && cat in OBJECTS_BY_CATEGORY) {
    OBJECTS_BY_CATEGORY[cat].push(obj);
  }
}

export function getObjectsByCategory(category: ItemCategory): GameObject[] {
  return OBJECTS_BY_CATEGORY[category] || [];
}

import {
  isCompatiblePair,
  generateSmartSession,
  getSmartPuzzlesByCategory,
} from "@/games/scale-guess/data/items";

/**
 * Dynamic reference-target puzzle pairings loaded from database/JSON,
 * strictly filtered to enforce category bounds and scale tier compatibility.
 */
export const PUZZLES: Puzzle[] = (rawPuzzleSets as StoredPuzzle[])
  .map((p): Puzzle | null => {
    const ref = GAME_OBJECTS[p.referenceId];
    const target = GAME_OBJECTS[p.targetId];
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


import type { ScaleCategoryId } from "@/data/scaleCategories";

/**
 * Filter puzzles by scale tier or ScaleCategoryId.
 */
export function getPuzzlesByCategory(
  category?: ScaleCategoryId | ItemCategory,
): Puzzle[] {
  return getSmartPuzzlesByCategory(category);
}

/**
 * Picks a random puzzle excluding specific puzzle IDs and optional category filter.
 */
export function pickRandomPuzzle(
  excludeIds?: string | string[],
  category?: ScaleCategoryId | ItemCategory,
): Puzzle {
  const excludeSet = new Set(
    Array.isArray(excludeIds) ? excludeIds : excludeIds ? [excludeIds] : [],
  );
  const pool = (category ? getPuzzlesByCategory(category) : PUZZLES).filter(
    (p) => !excludeSet.has(p.id),
  );
  const available = pool.length > 0 ? pool : PUZZLES;
  return available[Math.floor(Math.random() * available.length)] ?? PUZZLES[0]!;
}

/**
 * Generates a game session with unique target items across the match,
 * adhering to strict scale tier compatibility and category bounds.
 */
export function generateGameSession(options?: {
  count?: number;
  category?: ScaleCategoryId | ItemCategory;
  excludeIds?: string[];
}): Puzzle[] {
  return generateSmartSession(options);
}


