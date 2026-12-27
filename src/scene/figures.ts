import catalog from "@/data/catalog.json";
import type { LauncherGame } from "@/components/home/launcherData";

export type DioramaId = LauncherGame["id"];

export interface Figure {
  id: string;
  name: string;
  /** True size, for the label. */
  size: string;
  /** Drawn height in scene units. Compressed, so a person and a rocket both read. */
  height: number;
  x: number;
  z: number;
  /** Turn about the upright axis, radians: shows the side of the cut-out. */
  turn: number;
  aspect: number;
}

const format = (m: number) => (m >= 10 ? `${Math.round(m)} m` : `${m} m`);

function figure(id: string, height: number, x: number, z: number, turn: number): Figure {
  const item = catalog.find((c) => c.id === id)!;
  return { id, name: item.name, size: format(item.metres), height, x, z, turn, aspect: item.w / item.h };
}

export const LINEUP: Figure[] = [
  figure("saturn-v", 6.6, 3.7, -2.4, -0.45),
  figure("giraffe", 5.5, -1.7, -1.1, 0.4),
  figure("trex", 3, 1.3, -0.1, -0.34),
  figure("double-decker", 2.6, -3.15, -0.2, 0.45),
  figure("human", 2, -0.5, 1.5, -0.38),
];

/** Phones show four, standing closer together. */
export const NARROW_LINEUP: Figure[] = [
  figure("saturn-v", 6.6, 2.3, -2.4, -0.45),
  figure("giraffe", 5.6, -1.6, -1.1, 0.4),
  figure("trex", 2.7, 0.8, -0.1, -0.34),
  figure("human", 1.9, -0.6, 1.5, -0.38),
];

export const svgUrl = (id: string) => `/silhouettes/${id.replace(/-/g, "_")}.svg`;
