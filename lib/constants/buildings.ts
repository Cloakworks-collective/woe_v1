// Buildings — the STRUCTURE of the tree lives here: ids, display metadata, the
// foundry ladder, counter pairings, and derived helpers. Every tunable NUMBER
// (costs, bands, growth, gear tables, housing…) lives in balance.ts — THE
// tuning file — and is re-exported below.

export type BuildingId =
  // 13 levelled civilian buildings
  | "grange"
  | "masons_quarry"
  | "deepvein_mine"
  | "sawyers_mill"
  | "granary"
  | "timberyard"
  | "masons_yard"
  | "ironhold"
  | "counting_house"
  | "market_square"
  | "collegium"
  | "shadow_guild"
  | "rangers_lodge"
  // counted
  | "hearthstead"
  | "muster_hall"
  // military
  | "drill_yard"
  | "fletchers_range"
  | "knights_stables"
  | "forge"
  | "war_foundry"
  | "armoury"
  | "walls";

import {
  CARAVAN_CAPACITY_PER_MARKET_LEVEL,
  COST_BAND_TOP_LEVELS,
  MAX_BUILDING_LEVEL,
  MAX_TIERED_LEVEL,
  POP_GROWTH,
  STORAGE_COST,
  TROOPS_PER_MUSTER_HALL,
  WARWORKS_BONUS_PER_LEVEL,
} from "./balance";
import { caravanDeliveryTurnsAt, researchOutputAtLevel, shelterAtLevel, workerOutputAtLevel } from "./derived";

export interface BuildingMeta {
  id: BuildingId;
  name: string;
  readonly desc: string;
}

// Descriptions are computed (`get desc()`), so they state the numbers in force —
// including an age's own ruleset — rather than the ones they were written with.
const fmtN = (n: number) => Math.round(n).toLocaleString("en-US");
const outputs = (f: (l: number) => number) => `${fmtN(f(1))}→${fmtN(f(MAX_BUILDING_LEVEL))}/turn`;
const shelterGrowth = () => {
  const r = shelterAtLevel("granary", 2) / Math.max(1, shelterAtLevel("granary", 1));
  return `${Math.round(r * 10) / 10}×`;
};
const shelters = (what: string) =>
  `Shelters ${what} — capacity grows ${shelterGrowth()} per level, to level ${STORAGE_COST.MAX_LEVEL}`;

export const CIVILIAN_BUILDINGS: BuildingMeta[] = [
  { id: "grange", name: "The Grange", get desc() { return `Each level lifts every farmer's food output (${outputs(workerOutputAtLevel)}). Farmers are unlimited.`; } },
  { id: "masons_quarry", name: "Mason's Quarry", get desc() { return `Each level lifts every quarryman's stone output (${outputs(workerOutputAtLevel)}). Quarrymen are unlimited.`; } },
  { id: "deepvein_mine", name: "Deepvein Mine", get desc() { return `Each level lifts every miner's ore output (${outputs(workerOutputAtLevel)}). Miners are unlimited.`; } },
  { id: "sawyers_mill", name: "Sawyer's Mill", get desc() { return `Each level lifts every lumberjack's wood output (${outputs(workerOutputAtLevel)}). Lumberjacks are unlimited.`; } },
  { id: "granary", name: "Granary", get desc() { return shelters("food from raiders"); } },
  { id: "timberyard", name: "Timberyard", get desc() { return shelters("wood from raiders"); } },
  { id: "masons_yard", name: "Mason's Yard", get desc() { return shelters("stone from raiders"); } },
  { id: "ironhold", name: "Ironhold", get desc() { return shelters("ore from raiders"); } },
  { id: "counting_house", name: "Counting House", get desc() { return `Bank — shelters gold from a castle assault; capacity grows ${shelterGrowth()} per level, to level ${STORAGE_COST.MAX_LEVEL}`; } },
  { id: "market_square", name: "Market Square", get desc() { return `Merchants are unlimited; each level adds ${fmtN(CARAVAN_CAPACITY_PER_MARKET_LEVEL)} to what every caravan carries AND shortens the road to the Bazaar (L1: ${caravanDeliveryTurnsAt(1)} turns → L${MAX_BUILDING_LEVEL}: ${caravanDeliveryTurnsAt(MAX_BUILDING_LEVEL)})`; } },
  { id: "collegium", name: "The Collegium", get desc() { return `Researchers are unlimited; each level lifts every scholar's research (${outputs(researchOutputAtLevel)})`; } },
  { id: "shadow_guild", name: "Shadow Guild", get desc() { return `Each level unlocks one spy mission, from Torch the Stores at level 1 up to Steal the Learning at level ${MAX_BUILDING_LEVEL}, and makes every spy do more. Your own spies are capped at a share of your people; hired ones sit on top`; } },
  { id: "rangers_lodge", name: "Ranger's Lodge", get desc() { return `Each level unlocks one scouting mission, from Survey Resources at level 1 up to Map Standing Orders at level ${MAX_BUILDING_LEVEL}, and each cuts the scouts a mission needs. Every level also makes your realm harder to scout and to spy on. Your own scouts are capped at a share of your people; hired ones sit on top`; } },
];

export const CIVILIAN_LEVELLED_IDS = CIVILIAN_BUILDINGS.map((b) => b.id);

/** The four buildings that PRODUCE a resource — not the four that store it.
 *  Settler intake counts these (work to be had) and pointedly ignores storage:
 *  a full granary is somewhere to put grain, not a job. */
export const RESOURCE_BUILDING_IDS = [
  "grange", // food
  "sawyers_mill", // wood
  "masons_quarry", // stone
  "deepvein_mine", // ore
] as const satisfies readonly BuildingId[];

export const MILITARY_BUILDINGS: BuildingMeta[] = [
  { id: "muster_hall", name: "Muster Hall", get desc() { return `Barracks — houses ${TROOPS_PER_MUSTER_HALL} troops each (counted)`; } },
  { id: "drill_yard", name: "Drill Yard", get desc() { return `Footmen: light → medium → heavy (levels 1–${MAX_TIERED_LEVEL})`; } },
  { id: "fletchers_range", name: "Fletcher's Range", get desc() { return `Archers: light → medium → heavy (levels 1–${MAX_TIERED_LEVEL})`; } },
  { id: "knights_stables", name: "Knights' Stables", get desc() { return `Cavalry: light → medium → heavy (levels 1–${MAX_TIERED_LEVEL})`; } },
  { id: "forge", name: "The Forge", get desc() { return `Better weapons: +${Math.round(WARWORKS_BONUS_PER_LEVEL * 100)}% attack per level for every regular you field (levels 1–${MAX_BUILDING_LEVEL})`; } },
  { id: "armoury", name: "The Armoury", get desc() { return `Better mail: +${Math.round(WARWORKS_BONUS_PER_LEVEL * 100)}% defence per level for every regular you field (levels 1–${MAX_BUILDING_LEVEL})`; } },
  { id: "war_foundry", name: "The Engine Yard", get desc() { return `Siege engineering ladder (levels 1–${MAX_BUILDING_LEVEL})`; } },
  { id: "walls", name: "The Walls", get desc() { return `Defence (levels 1–${MAX_BUILDING_LEVEL}); draws up to ${POP_GROWTH.WALLS_PER_LEVEL} settlers a day per level, while whole and manned`; } },
];

/** Tiered trainers: 3 levels mapping 1:1 to light/medium/heavy. */
/** Tiered trainers: 3 levels mapping 1:1 to light/medium/heavy. The Forge was
 *  here too until it stopped gating tiers — see WARWORKS_COST. */
export const TIERED_BUILDING_IDS: BuildingId[] = [
  "drill_yard",
  "fletchers_range",
  "knights_stables",
];

/** The war-works: the Forge sharpens, the Armoury hardens. Ten levels each. */
export const WARWORKS_BUILDING_IDS: BuildingId[] = ["forge", "armoury"];

// ── Every tunable number, from THE tuning file ─────────────────────────────

export {
  BUILDING_COST_CURVE,
  GOLD_COST_SHARE,
  BASE_COSTS,
  type RatioBand,
  CIVILIAN_BANDS,
  MILITARY_BANDS,
  // Walls are priced apart from every other structure — see WALLS_COST.
  WALLS_COST,
  WALLS_COST_CURVE,
  WALLS_BANDS,
  STORAGE_COST,
  STORAGE_COST_CURVE,
  PRODUCER_COST,
  PRODUCER_COST_CURVE,
  MARKET_COST,
  MARKET_COST_CURVE,
  COLLEGIUM_COST,
  COLLEGIUM_COST_CURVE,
  GUILD_COST,
  GUILD_COST_CURVE,
  LODGE_COST,
  LODGE_COST_CURVE,
  WARWORKS_COST,
  WARWORKS_COST_CURVE,
  FOUNDRY_COST,
  FOUNDRY_COST_CURVE,
  WARWORKS_BONUS_PER_LEVEL,
  GOLD_SHELTER_CURVE,
  TIERED_BAND_INDEX,
  TRAINER_COST_MULT,
  HOUSING_PER_HEARTHSTEAD,
  TROOPS_PER_MUSTER_HALL,
  STORAGE_SHELTER_CURVE,
  POP_GROWTH,
  SETTLEMENT_TITLES,
  TRAINING_COSTS,
  TRAINING_COST_BY_TIER,
  TIER_COST_MULT,
  SIEGE_GEAR,
  SIEGE_COUNTERS,
  BOMBARDABLE,
} from "./balance";

/** Cost-band index by target level: 1–3 / 4–6 / 7–8 / 9–10. */
export function bandIndex(level: number): number {
  const band = COST_BAND_TOP_LEVELS.findIndex((top) => level <= top);
  return band === -1 ? COST_BAND_TOP_LEVELS.length : band;
}

// ── Engine Yard ladder (levels 1–10, offense/counter pairs) ────────────────

export type GearKey = "ropes" | "ladders" | "siege_towers" | "rams" | "ballistae" | "trebuchets";

export interface FoundryStep {
  level: number;
  side: "offense" | "defense";
  name: string;
  gearKey?: GearKey;
  counters?: GearKey;
}

/** The Engine Yard ladder runs 1–10. The Battlements come early and cheap —
 *  a wall can throw rocks from level 1 — and several levels unlock a piece for
 *  each half at once. */
export const WAR_FOUNDRY_LADDER: FoundryStep[] = [
  { level: 1, side: "offense", name: "Ropes & Grapples", gearKey: "ropes" },
  { level: 1, side: "defense", name: "Rocks", counters: "ropes" },
  { level: 2, side: "defense", name: "Fork Poles", counters: "ladders" },
  { level: 3, side: "offense", name: "Ladders", gearKey: "ladders" },
  { level: 3, side: "defense", name: "Boiling Oil", counters: "rams" },
  { level: 4, side: "defense", name: "Hoardings", counters: "ballistae" },
  { level: 5, side: "offense", name: "Battering Ram", gearKey: "rams" },
  { level: 6, side: "defense", name: "Fire Pots", counters: "siege_towers" },
  { level: 7, side: "offense", name: "Ballista", gearKey: "ballistae" },
  { level: 7, side: "offense", name: "Siege Tower", gearKey: "siege_towers" },
  { level: 8, side: "defense", name: "Springalds" },
  { level: 9, side: "offense", name: "Trebuchet", gearKey: "trebuchets" },
  { level: 10, side: "defense", name: "Tower Catapults", counters: "trebuchets" },
];

export type CounterType =
  | "rocks"
  | "forkpoles"
  | "fire_pots"
  | "boiling_oil"
  | "hoardings"
  | "counter_engine"
  | "springalds";

/** The Battlements in the order engineers man them — the heavy engines first.
 *  The Wall Works and Wall Stores need no crew and are simply all in play. */
export const COUNTER_TYPES: CounterType[] = [
  "counter_engine",
  "springalds",
  "forkpoles",
  "hoardings",
  "fire_pots",
  "boiling_oil",
  "rocks",
];

export const WALL_NAMES = [
  "", // level 0 — no walls
  "Timber Palisade",
  "Earthen Rampart",
  "Motte & Bailey",
  "Stone Footings",
  "Curtain Wall",
  "Flanking Towers",
  "Machicolated Wall",
  "The Barbican",
  "Concentric Walls",
  "The Citadel",
];

/** Counted, not levelled: you raise MORE of these rather than upgrading one.
 *  A tenth Hearthstead is another cottage, not a grander one. */
export const COUNTED_BUILDING_IDS: BuildingId[] = ["hearthstead", "muster_hall"];

export function isCounted(id: BuildingId): boolean {
  return COUNTED_BUILDING_IDS.includes(id);
}

export function maxLevel(id: BuildingId): number {
  if (isCounted(id)) return Infinity;
  if (TIERED_BUILDING_IDS.includes(id)) return MAX_TIERED_LEVEL;
  // Storehouses climb two rungs further than anything else — what you can
  // protect has to keep pace with what the late game asks you to save up.
  if (STORAGE_BUILDING_IDS.includes(id)) return STORAGE_COST.MAX_LEVEL;
  return MAX_BUILDING_LEVEL; // includes the war-works, which are ten-level ladders
}

/** Which of the three art stages a structure wears at a given level, so the
 *  town visibly grows as you pour stone into it. The tiered trainers (max 3)
 *  step every level; the 1–10 ladders step at 4 and 8. Counted buildings never
 *  change shape — they only ever multiply — so they keep their single form. */
export function artStage(id: BuildingId, level: number): 1 | 2 | 3 {
  if (isCounted(id)) return 1;
  if (TIERED_BUILDING_IDS.includes(id)) return level >= 3 ? 3 : level >= 2 ? 2 : 1;
  return level >= 8 ? 3 : level >= 4 ? 2 : 1;
}

// ── Bombard targets & integrity effects (spec/combat.md) ────────────────────

/** The five storehouses, as a list — they share a cost path and a level cap. */
export const STORAGE_BUILDING_IDS: BuildingId[] = [
  "granary",
  "timberyard",
  "masons_yard",
  "ironhold",
  "counting_house",
];

/** Storage buildings — their integrity scales protected capacity. */
export const STORAGE_BUILDING: Record<"food" | "wood" | "stone" | "ore" | "gold", BuildingId> = {
  food: "granary",
  wood: "timberyard",
  stone: "masons_yard",
  ore: "ironhold",
  gold: "counting_house",
};

