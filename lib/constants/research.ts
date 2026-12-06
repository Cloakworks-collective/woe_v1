// Research — The Collegium (spec/empire.md). 16 fields × 5 levels.
// The field LIST (structure + display text + ranked flags) lives here; every
// number lives in balance.ts — THE tuning file.

import {
  EFFECT_PER_LEVEL,
  KINGS_ROADS,
  MARKET_FEE,
  MARKET_RECALL_LOSS,
  MAX_FIELD_LEVEL,
  MEDICINE,
  MERCHANTS_CHARTER,
  RESEARCH_COST_CURVE,
  RESEARCH_EFFECT_PER_LEVEL,
  RESEARCH_SWITCH_LOSS,
  SCHOLARSHIP,
} from "./balance";
import { SIEGE_ACCURACY } from "./battleBalance";
import { SPYING } from "./covertBalance";
import { evalCurve } from "./curves";

export type ResearchField =
  | "crop_rotation"
  | "forestry"
  | "masonry"
  | "deep_smelting"
  | "tradecraft"
  | "pathfinding"
  | "art_of_war"
  | "shieldcraft"
  | "siegecraft"
  | "medicine"
  | "free_companies"
  | "statecraft"
  | "granarycraft"
  | "kings_roads"
  | "merchants_charter"
  | "scholarship";

export interface ResearchFieldMeta {
  id: ResearchField;
  name: string;
  desc: string;
  /** Counts toward ranking score? (victory.md — the martial and economic
   *  fields do; the covert and trade ones deliberately do not.) */
  ranked: boolean;
}

// Every figure in the descriptions below is worked out from the constant that
// governs it, so a retune moves the words with it.
const pct = (n: number) => `${Math.round(n * 100)}%`;
/** What a field on the default rate is worth at mastery: "+100%". */
const MASTERY = () => `+${pct(EFFECT_PER_LEVEL * MAX_FIELD_LEVEL)}`;
/** A field's own per-level rate, or the default where it sets none. */
const rate = (field: ResearchField) => RESEARCH_EFFECT_PER_LEVEL[field] ?? EFFECT_PER_LEVEL;
/** "30%→60%" for one of Siegecraft's accuracy bands. */
const band = (b: { from: number; to: number }) => `${pct(b.from)}→${pct(b.to)}`;
/** A loss or fee after a mastered field has taken its cut, never below nothing. */
const cutAtMastery = (start: number, perLevel: number) => pct(Math.max(0, start - perLevel * MAX_FIELD_LEVEL));

/** The King's Roads cut two things; said once while the two rates agree. */
const ROADS_DESC =
  () => KINGS_ROADS.TROOP_COST_PER_LEVEL === KINGS_ROADS.DELIVERY_PER_LEVEL
    ? `Metalled roads: −${pct(KINGS_ROADS.TROOP_COST_PER_LEVEL)}/lvl on troop training cost AND on caravan road time, up to −${pct(KINGS_ROADS.TROOP_COST_PER_LEVEL * MAX_FIELD_LEVEL)} each`
    : `Metalled roads: −${pct(KINGS_ROADS.TROOP_COST_PER_LEVEL)}/lvl on troop training cost AND −${pct(KINGS_ROADS.DELIVERY_PER_LEVEL)}/lvl on caravan road time, up to −${pct(KINGS_ROADS.TROOP_COST_PER_LEVEL * MAX_FIELD_LEVEL)} and −${pct(KINGS_ROADS.DELIVERY_PER_LEVEL * MAX_FIELD_LEVEL)}`;

export const RESEARCH_FIELDS: ResearchFieldMeta[] = rebuiltOnRules(() => ([
  { id: "crop_rotation", name: "Crop Rotation", desc: `Farmer output, up to ${MASTERY()}`, ranked: true },
  { id: "forestry", name: "Forestry", desc: `Lumberjack output, up to ${MASTERY()}`, ranked: true },
  { id: "masonry", name: "Masonry", desc: `Quarryman output, up to ${MASTERY()}`, ranked: true },
  { id: "deep_smelting", name: "Deep Smelting", desc: `Miner output, up to ${MASTERY()}`, ranked: true },
  { id: "tradecraft", name: "Tradecraft", desc: `Every spy does ${pct(SPYING.TRADECRAFT_PER_LEVEL)} more per level, and fewer of them are caught. The Shadow Guild unlocks the missions`, ranked: false },
  // Neither covert field unlocks anything any more — the Shadow Guild and the
  // Ranger's Lodge do, level for level. These two are pure multipliers, and the
  // description says so rather than implying a gate that no longer exists.
  { id: "pathfinding", name: "Pathfinding", desc: "Your scouting missions cost fewer turns, and your realm is harder to scout and to spy on. The Ranger's Lodge unlocks the missions", ranked: false },
  { id: "art_of_war", name: "The Art of War", desc: `Attack multiplier, all troops, up to ${MASTERY()}`, ranked: true },
  { id: "shieldcraft", name: "Shieldcraft", desc: `Defence multiplier, all troops, up to ${MASTERY()}`, ranked: true },
  // ONE siege field, not two. Siegecraft and Siege Accuracy were split because
  // they act through different halves of the damage model — one adds to the
  // bonus pool, the other moves a delivery gate — but that is an implementation
  // detail, not a decision a player was ever making. Nobody built engines and
  // then chose NOT to aim them: the two were always bought together, so they
  // were two prices for one idea. Merged, Siegecraft does both.
  { id: "siegecraft", name: "Siegecraft", desc: `Siege engine power up to ${MASTERY()}, AND accuracy for every thrower: trebuchets ${band(SIEGE_ACCURACY.walls)} against walls, ${band(SIEGE_ACCURACY.buildings)} against buildings and ${band(SIEGE_ACCURACY.siege)} against the Battlements; Tower Catapults, ballistae and Springalds ${band(SIEGE_ACCURACY.counterBattery)}`, ranked: true },
  { id: "medicine", name: "Medicine", desc: `Field surgeons: ${pct(MEDICINE.RECOVER_PER_LEVEL)}/lvl of your fallen are carried off the field alive, up to ${pct(MEDICINE.RECOVER_PER_LEVEL * MAX_FIELD_LEVEL)} — attacking or defending, your own and the hired counted apart`, ranked: true },
  { id: "free_companies", name: "Free Companies", desc: `Sellsword contracts, up to −${pct(rate("free_companies") * MAX_FIELD_LEVEL)} on the price of hiring`, ranked: false },
  { id: "statecraft", name: "Statecraft", desc: `Multiplies your tax income, ×${1 + EFFECT_PER_LEVEL * MAX_FIELD_LEVEL} at level ${MAX_FIELD_LEVEL} — the treasury, not the workshops`, ranked: true },
  // Deliberately UNRANKED. It publishes nothing about your army and everything
  // about how much you are sitting on — a raider who could read it off the
  // ladder would know exactly who is worth the march.
  { id: "granarycraft", name: "Granarycraft", desc: `Deeper vaults: +${pct(rate("granarycraft"))}/lvl protected capacity in all five storehouses, up to +${pct(rate("granarycraft") * MAX_FIELD_LEVEL)}`, ranked: false },
  // The two trade fields. Unranked: they publish how efficiently you trade and
  // how cheaply you muster, and neither is martial strength.
  { id: "kings_roads", name: "The King's Roads", desc: ROADS_DESC(), ranked: false },
  { id: "merchants_charter", name: "The Merchants' Charter", desc: `Bazaar fee ${pct(MARKET_FEE)} → ${cutAtMastery(MARKET_FEE, MERCHANTS_CHARTER.FEE_PER_LEVEL)} at mastery, +${pct(MERCHANTS_CHARTER.CAPACITY_PER_LEVEL)}/lvl caravan capacity, and the recall forfeit falls ${pct(MARKET_RECALL_LOSS)} → ${cutAtMastery(MARKET_RECALL_LOSS, MERCHANTS_CHARTER.RECALL_LOSS_PER_LEVEL)}`, ranked: false },
  { id: "scholarship", name: "Scholarship", desc: `+${pct(SCHOLARSHIP.OUTPUT_PER_LEVEL)}/lvl to every scholar, and the penalty for re-pointing them falls ${pct(RESEARCH_SWITCH_LOSS)} → ${cutAtMastery(RESEARCH_SWITCH_LOSS, SCHOLARSHIP.SWITCH_LOSS_PER_LEVEL)}`, ranked: false },
]));

/**
 * The branches of the tree, and which fields hang from each.
 *
 * Lives HERE, beside RESEARCH_FIELDS, because it used to live in the research
 * page as a hand-written list of ids. Two lists of the same thing in different
 * files drift, and this one did: six fields — Siege Accuracy (since merged into
 * Siegecraft), free_companies, and the four added in the 2026-08 pass — existed
 * in the game, cost points, and could be researched by the Steward, but never
 * appeared on the page a player researches from. They were invisible.
 *
 * `research.test.ts` asserts every field appears in exactly one discipline, so
 * adding a field without placing it now fails the suite instead of vanishing.
 */
export interface ResearchDiscipline {
  key: string;
  name: string;
  blurb: string;
  fields: ResearchField[];
}

export const RESEARCH_DISCIPLINES: ResearchDiscipline[] = [
  {
    key: "economy",
    name: "⚒ Economy",
    blurb: "Feed, enrich, and grow the realm",
    fields: ["crop_rotation", "forestry", "masonry", "deep_smelting", "statecraft", "granarycraft", "scholarship"],
  },
  {
    key: "trade",
    name: "🐎 Trade & Roads",
    blurb: "Move goods further, and levies faster",
    fields: ["merchants_charter", "kings_roads"],
  },
  {
    key: "war",
    name: "⚔ War",
    blurb: "Sharpen the army for battle",
    fields: ["art_of_war", "shieldcraft", "siegecraft", "medicine", "free_companies"],
  },
  {
    key: "shadow",
    name: "🗡 Shadow",
    blurb: "Spies & scouts — power, not prestige",
    fields: ["tradecraft", "pathfinding"],
  },
];

export {
  MAX_FIELD_LEVEL,
  EFFECT_PER_LEVEL,
  RESEARCH_EFFECT_PER_LEVEL,
  RESEARCH_COST_CURVE,
  RESEARCH_SWITCH_LOSS,
} from "./balance";
import { rebuiltOnRules } from "./rules";

/** RP to complete your `order`-th research level overall (1-based) —
 *  RESEARCH_COST_CURVE evaluated at x = order, rounded to whole points. */
/** The price of the Nth level to a ruler whose clan Wonder takes `discount`
 *  off it. Rounded up: a discount never rounds the price below what it is. */
export function researchCost(order: number, discount = 0): number {
  return Math.ceil(researchOrdinalCost(order) * (1 - discount) - 1e-9);
}

export function researchOrdinalCost(order: number): number {
  return Math.round(evalCurve(RESEARCH_COST_CURVE, Math.max(1, order)));
}
