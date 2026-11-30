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

import { STORAGE_COST } from "./balance";

export interface BuildingMeta {
  id: BuildingId;
  name: string;
  desc: string;
}

export const CIVILIAN_BUILDINGS: BuildingMeta[] = [
  { id: "grange", name: "The Grange", desc: "Each level lifts every farmer's food output (10/turn at L1 → 100 at L10). Farmers are unlimited." },
  { id: "masons_quarry", name: "Mason's Quarry", desc: "Each level lifts every quarryman's stone output (10→100/turn). Quarrymen are unlimited." },
  { id: "deepvein_mine", name: "Deepvein Mine", desc: "Each level lifts every miner's ore output (10→100/turn). Miners are unlimited." },
  { id: "sawyers_mill", name: "Sawyer's Mill", desc: "Each level lifts every lumberjack's wood output (10→100/turn). Lumberjacks are unlimited." },
  { id: "granary", name: "Granary", desc: "Shelters food from raiders — capacity grows 1.9× per level, to level 12" },
  { id: "timberyard", name: "Timberyard", desc: "Shelters wood from raiders — capacity grows 1.9× per level, to level 12" },
  { id: "masons_yard", name: "Mason's Yard", desc: "Shelters stone from raiders — capacity grows 1.9× per level, to level 12" },
  { id: "ironhold", name: "Ironhold", desc: "Shelters ore from raiders — capacity grows 1.9× per level, to level 12" },
  { id: "counting_house", name: "Counting House", desc: "Bank — shelters gold from a castle assault; capacity grows 1.9× per level, to level 12" },
  { id: "market_square", name: "Market Square", desc: "Merchants are unlimited; each level adds 10,000 to what every caravan carries AND shortens the road to the Bazaar (L1: 60 turns → L10: 6)" },
  { id: "collegium", name: "The Collegium", desc: "Researchers are unlimited; each level lifts every scholar's research (10→100/turn)" },
  { id: "shadow_guild", name: "Shadow Guild", desc: "Its LEVEL unlocks the spy operations, one rung at a time — L1 Torch the Stores up to L5 Steal the Learning — and makes every knife worth more. Your own spies are capped at a share of your people; hired ones sit on top" },
  { id: "rangers_lodge", name: "Ranger's Lodge", desc: "Its LEVEL unlocks the scout operations — L1 Survey the Coffers up to L4 Map the Collegium. Rangers stand watch against spies whatever its level, and shorten the unrest a spy plants. Your own scouts are capped at a share of your people; hired ones sit on top" },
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
  { id: "muster_hall", name: "Muster Hall", desc: "Barracks — houses 10 troops each (counted)" },
  { id: "drill_yard", name: "Drill Yard", desc: "Footmen: light → medium → heavy (levels 1–3)" },
  { id: "fletchers_range", name: "Fletcher's Range", desc: "Archers: light → medium → heavy (levels 1–3)" },
  { id: "knights_stables", name: "Knights' Stables", desc: "Cavalry: light → medium → heavy (levels 1–3)" },
  { id: "forge", name: "The Forge", desc: "Better weapons: +5% attack per level for every regular you field (levels 1–10)" },
  { id: "armoury", name: "The Armoury", desc: "Better mail: +5% defence per level for every regular you field (levels 1–10)" },
  { id: "war_foundry", name: "The Engine Yard", desc: "Siege engineering ladder (levels 1–10)" },
  { id: "walls", name: "The Walls", desc: "Defence (levels 1–10); damaged walls cut pop growth up to 50%" },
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
  if (level <= 3) return 0;
  if (level <= 6) return 1;
  if (level <= 8) return 2;
  return 3;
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

/** The Engine Yard ladder still runs 1–10 and still alternates offense/defense.
 *  Levels 7 and 8 now unlock TWO things each: the missile engine and the
 *  assault tower, and their two answers. */
export const WAR_FOUNDRY_LADDER: FoundryStep[] = [
  { level: 1, side: "offense", name: "Ropes & Grapples", gearKey: "ropes" },
  { level: 2, side: "defense", name: "Bill-hooks", counters: "ropes" },
  { level: 3, side: "offense", name: "Ladders", gearKey: "ladders" },
  { level: 4, side: "defense", name: "Fork Poles", counters: "ladders" },
  { level: 5, side: "offense", name: "Battering Ram", gearKey: "rams" },
  { level: 6, side: "defense", name: "Boiling Oil", counters: "rams" },
  { level: 7, side: "offense", name: "Ballista", gearKey: "ballistae" },
  { level: 7, side: "offense", name: "Siege Tower", gearKey: "siege_towers" },
  { level: 7, side: "defense", name: "Springalds" },
  { level: 8, side: "defense", name: "Hoardings", counters: "ballistae" },
  { level: 8, side: "defense", name: "Fire Pots", counters: "siege_towers" },
  { level: 9, side: "offense", name: "Trebuchet", gearKey: "trebuchets" },
  { level: 10, side: "defense", name: "Tower Catapults", counters: "trebuchets" },
];

export type CounterType =
  | "billhooks"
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
  "billhooks",
  "hoardings",
  "fire_pots",
  "boiling_oil",
];

/** The two escalade tools and the Wall Engine that throws each one back. */
export const COUNTER_FOR: Partial<Record<GearKey, CounterType>> = {
  ropes: "billhooks",
  ladders: "forkpoles",
};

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
  if (TIERED_BUILDING_IDS.includes(id)) return 3;
  // Storehouses climb two rungs further than anything else — what you can
  // protect has to keep pace with what the late game asks you to save up.
  if (STORAGE_BUILDING_IDS.includes(id)) return STORAGE_COST.MAX_LEVEL;
  return 10; // includes the war-works, which are ten-level ladders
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

/** Producer buildings — their integrity scales output of that resource. */
export const PRODUCTION_BUILDINGS: BuildingId[] = [
  "grange",
  "masons_quarry",
  "deepvein_mine",
  "sawyers_mill",
];
