import catalog from "@/data/catalog.json";

export type ScaleCategoryId =
  | "pop-culture"
  | "everyday"
  | "architecture"
  | "vehicles"
  | "cosmic"
  | "animals"
  | "food"
  | "technology"
  | "sports"
  | "nature";

export interface ScaleCategory {
  id: ScaleCategoryId;
  name: string;
  shortLabel: string;
  description: string;
  iconName: string;
  itemCount: number;
}

const CATEGORY_LIST: Omit<ScaleCategory, "itemCount">[] = [
  {
    id: "pop-culture",
    name: "Pop Culture",
    shortLabel: "Pop Culture",
    description: "Iconic video game heroes, anime titans, and sci-fi giants",
    iconName: "Sparkles",
  },
  {
    id: "everyday",
    name: "Everyday Objects",
    shortLabel: "Everyday",
    description: "Household tools, small devices, and human-scale items",
    iconName: "Coffee",
  },
  {
    id: "architecture",
    name: "Architecture & Wonders",
    shortLabel: "Architecture",
    description: "Monuments, famous towers, and world wonders",
    iconName: "Building2",
  },
  {
    id: "vehicles",
    name: "Vehicles & Transport",
    shortLabel: "Vehicles",
    description: "Cars, trains, planes, and oceanic super vessels",
    iconName: "Plane",
  },
  {
    id: "cosmic",
    name: "Cosmic & Celestial",
    shortLabel: "Cosmic",
    description: "Planets, moons, and astronomical celestial spheres",
    iconName: "Globe",
  },
  {
    id: "animals",
    name: "Animals",
    shortLabel: "Animals",
    description: "From honeybees to blue whales and dinosaurs",
    iconName: "PawPrint",
  },
  {
    id: "food",
    name: "Food & Drink",
    shortLabel: "Food",
    description: "Eggs, fruit, cans and a whole pizza",
    iconName: "Apple",
  },
  {
    id: "technology",
    name: "Technology",
    shortLabel: "Technology",
    description: "Batteries, gadgets and space hardware",
    iconName: "Cpu",
  },
  {
    id: "sports",
    name: "Sports",
    shortLabel: "Sports",
    description: "Balls, boards, rackets and pitches",
    iconName: "Trophy",
  },
  {
    id: "nature",
    name: "Nature",
    shortLabel: "Nature",
    description: "Molecules, microbes, plants and giant trees",
    iconName: "Leaf",
  },
];

export const SCALE_CATEGORIES: ScaleCategory[] = CATEGORY_LIST.map((c) => ({
  ...c,
  itemCount: catalog.filter((i) => i.topics.includes(c.id)).length,
}));

export const TOTAL_SCALE_ITEMS_COUNT = catalog.length;

/** One catalogue silhouette that stands for each category. */
export const CATEGORY_ART: Record<string, string> = {
  "pop-culture": "pikachu",
  everyday: "guitar",
  architecture: "eiffel-tower",
  vehicles: "hot-air-balloon",
  cosmic: "saturn",
  animals: "giraffe",
  food: "pineapple",
  technology: "light-bulb",
  sports: "tennis-racket",
  nature: "saguaro",
};
