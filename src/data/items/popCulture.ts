import type { ScaleItem } from "@/games/scale-guess/data/items";

export interface PopCultureItem extends ScaleItem {
  id: string;
  name: string;
  category: "everyday" | "macro" | "cosmic"; // scale tier compatibility
  valueInMeters: number; // Ground truth height in meters
  primaryDimension: "height";
  svgViewBox: { x: number; y: number; width: number; height: number };
  description: string;
  franchise: string;
}

/**
 * Pop Culture canonical items with verified ground-truth heights:
 * - Pikachu: 0.4m (Pokémon Pokédex official height)
 * - Mario: 1.55m (Nintendo canonical character height)
 * - SpongeBob: 0.1016m (Nickelodeon canon: 4 inches = 0.1016m)
 * - Master Chief: 2.18m (Halo canon: Spartan-II in armor = 7 ft 2 in = 2.18m)
 * - Optimus Prime: 6m (Transformers G1/film canon = ~20 ft / 6m)
 * - Iron Giant: 15.24m (Brad Bird film canon: 50 ft = 15.24m)
 * - Colossal Titan: 60m (Attack on Titan canon: 60-meter Class Titan)
 * - Godzilla: 119.8m (MonsterVerse / Shin Godzilla canonical height = 119.8m)
 */
export const POP_CULTURE_ITEMS: PopCultureItem[] = [
  {
    id: "spongebob",
    name: "SpongeBob SquarePants",
    category: "everyday",
    valueInMeters: 0.1016,
    primaryDimension: "height",
    svgViewBox: { x: 0, y: 0, width: 788, height: 999 },
    description: "Nickelodeon canonical height: 4 inches (~10.16 cm)",
    franchise: "SpongeBob SquarePants",
  },
  {
    id: "pikachu",
    name: "Pikachu",
    category: "everyday",
    valueInMeters: 0.4,
    primaryDimension: "height",
    svgViewBox: { x: 0, y: 0, width: 905, height: 1000 },
    description: "Official Pokédex entry: 1 ft 4 in (0.4 m)",
    franchise: "Pokémon",
  },
  {
    id: "mario",
    name: "Mario",
    category: "everyday",
    valueInMeters: 1.55,
    primaryDimension: "height",
    svgViewBox: { x: 0, y: 0, width: 764, height: 999 },
    description: "Nintendo canonical standing height: 1.55 m (5 ft 1 in)",
    franchise: "Super Mario",
  },
  {
    id: "master-chief",
    name: "Master Chief (John-117)",
    category: "everyday",
    valueInMeters: 2.18,
    primaryDimension: "height",
    svgViewBox: { x: 0, y: 0, width: 545, height: 999 },
    description: "Spartan-II in MJOLNIR powered assault armor: 2.18 m (7 ft 2 in)",
    franchise: "Halo",
  },
  {
    id: "optimus-prime",
    name: "Optimus Prime",
    category: "everyday",
    valueInMeters: 6.0,
    primaryDimension: "height",
    svgViewBox: { x: 0, y: 0, width: 578, height: 1000 },
    description: "Autobot Commander standing robot height: ~6 m (20 ft)",
    franchise: "Transformers",
  },
  {
    id: "iron-giant",
    name: "The Iron Giant",
    category: "macro",
    valueInMeters: 15.24,
    primaryDimension: "height",
    svgViewBox: { x: 0, y: 0, width: 710, height: 999 },
    description: "Brad Bird film canonical height: 50 feet (15.24 m)",
    franchise: "The Iron Giant",
  },
  {
    id: "colossal-titan",
    name: "Colossal Titan",
    category: "macro",
    valueInMeters: 60.0,
    primaryDimension: "height",
    svgViewBox: { x: 0, y: 0, width: 491, height: 1000 },
    description: "Attack on Titan canonical 60-meter class titan",
    franchise: "Attack on Titan",
  },
  {
    id: "godzilla",
    name: "Godzilla",
    category: "macro",
    valueInMeters: 119.8,
    primaryDimension: "height",
    svgViewBox: { x: 0, y: 0, width: 919, height: 1000 },
    description: "MonsterVerse / King of the Monsters canonical height: 119.8 m",
    franchise: "Godzilla",
  },
];
