// ARMY — playbooks 18–24.
//
// The doctrine behind them (spec/ai_bots.md, "War doctrine"): keep your own
// regulars. Sellswords stand in front of them, veterans stay out of risky
// work, engineers are never left without a guard, and a tired army is left
// tired unless somebody has decided it is about to fight.

import { RACES, ENGINEER_CAP, ENGINEER_RISK, SIEGE_GEAR, STAMINA, TRAINING_COSTS, TROOPS_PER_MUSTER_HALL, WALL_EDGE, WALL_STORES, WORKER_FOOD_PER_TURN } from "../../lib/constants";
import type { BuildingId } from "../../lib/constants";
import { MAX_FIELD_LEVEL } from "../../lib/constants/research";
import {
  bankResource,
  buySiegeGear,
  civilians,
  crewGear,
  dischargeTroops,
  dismissMercenaries,
  engineerCap,
  level,
  mercPrice,
  mercsOfArm,
  military,
  musterVacancy,
  productionPerWorker,
  productionRates,
  purseGold,
  purseRes,
  recruitsOf,
  regularsOfArm,
  regularTroops,
  researchLevel,
  researchSwitchLoss,
  restFoodCost,
  restTroops,
  safeDischargeCount,
  siegeStockRoom,
  trainingCost,
  veteransOf,
  wonderDiscount,
  type Player,
  type SiegeGearType,
  type Tier,
  type TroopType,
} from "../../lib/engine";
import type { Ctx, Playbook } from "../types";
import { ARMS, atWar, DAY, engineerRoom, foodNet, foodReserve, foodRunway, me, revengesAgainst, shielded, stock, tick, TIERS } from "../view";
import { assign, clanOf, hire, move, nextCost, raise, research, roomToRaise, screenRoom, train, trainSpecialists } from "./common";
import { chestNeed, savingFor } from "./economy";
import { armyShort, GARRISON_TARGET, raiseMany } from "./housekeeping";
import { did, int, NO, play, text } from "./kit";
import { onRulesChange } from "../../lib/constants/rules";

// ── Thresholds. All placeholders for the owner to tune. ─────────────────────
// (How large the army should be is ARMY_SHARE and CIVILIAN_FLOOR_SHARE, in housekeeping.ts.)
export { ARMY_SHARE, armyShort, CIVILIAN_FLOOR_SHARE, musterShort, wallArmyShort } from "./housekeeping";

/** The share of the battle line each arm is trained toward. */
export const LINE_MIX: Record<TroopType, number> = { footman: 0.5, archer: 0.3, cavalry: 0.2 };
/** Horse and foot that must stand in front of every archer. */
export const COVER_PER_ARCHER = 1.5;
/** An archer people (its archers its best arm) needs less cover: one in front of each. */
export const COVER_PER_ARCHER_SPECIALIST = 1;
/**
 * How hard a bot leans into its race. Each arm's share of LINE_MIX is weighted
 * by the race's factor for it raised to this power: at 4, an elf (archers 1.45,
 * foot 0.9) trains about four archers for every footman the mix would give, and
 * a human (1.1 across the board) keeps the plain mix. 0 ignores race entirely.
 */
export const RACE_LEAN = 4;

/** The race's factor for each arm — what one of them is worth in battle and on the ladder. */
const armFactor = (p: Player, a: TroopType): number => RACES[p.race]?.units[a] ?? 1;
/** The arm this race does best. */
export const bestArm = (p: Player): TroopType => [...ARMS].sort((a, b) => armFactor(p, b) - armFactor(p, a))[0];
/** The line mix for this race: LINE_MIX tilted toward what it does best. */
export function raceMix(p: Player): Record<TroopType, number> {
  const w = Object.fromEntries(ARMS.map((a) => [a, LINE_MIX[a] * armFactor(p, a) ** RACE_LEAN])) as Record<TroopType, number>;
  const sum = ARMS.reduce((t, a) => t + w[a], 0);
  return Object.fromEntries(ARMS.map((a) => [a, w[a] / sum])) as Record<TroopType, number>;
}
const coverPerArcher = (p: Player) => (bestArm(p) === "archer" ? COVER_PER_ARCHER_SPECIALIST : COVER_PER_ARCHER);
/** Most of what the bot holds that one login's muster may spend, line by line. */
export const MUSTER_SPEND_SHARE = 0.5;
/** A trainer, Forge or Armoury level is bought only when it costs under this share of what is held. */
export const TIER_UP_SPEND_SHARE = 0.25;
/** Regulars the bot must field before trainer levels 2–3 and the war-works are worth their price. */
export const WARWORKS_MIN_REGULARS = 100;
/** Most of the bot's gold one login's sellsword hiring may spend. */
export const SCREEN_GOLD_SHARE = 0.3;
/** Veterans the bot must have before it turns its scholars to Medicine. */
export const VETERANS_WORTH_A_SURGEON = 50;
/** Stamina the bot rests to before taking a revenge of its own. */
export let REVENGE_STAMINA = STAMINA.MAX;
onRulesChange(() => {
  REVENGE_STAMINA = STAMINA.MAX;
});
/** Most of what the bot holds that one login may spend on the Engine Yard, engines and crews. */
export const SIEGE_SPEND_SHARE = 0.5;
/** Engine Yard levels raised in one login. */
export const YARD_LEVELS_PER_LOGIN = 2;
/** Regulars the bot must field before it starts a siege train of its own accord. */
export const SIEGE_MIN_REGULARS = 100;
/** A likely victim's wall is taken to stand this many levels below the bot's own: victims are picked a few ranks down. */
export const VICTIM_WALL_BELOW = 1;
/** The share of the host the crewed tackle must carry over the wall before a castle attack counts as ready. */
export const CASTLE_READY_SHARE = 0.5;
/** Tackle worn below this is not counted as working. */
export const WORKING_GEAR_INTEGRITY = 0.5;
/** Troops go home to the farm when food would run out within this many turns and housekeeping could not fix it. */
export const DOWNSIZE_FOOD_RUNWAY = DAY / 4;

/** Where the next siege operation leaves its shopping list: engines by type, e.g. `{ rams: 4 }`. */
export const SIEGE_NEEDS_KEY = "siegeNeeds";
/** Where the last stamina decision is kept: `{ posture, tick }`. */
export const POSTURE_KEY = "staminaPosture";

const TRAINER: Record<TroopType, BuildingId> = {
  footman: "drill_yard",
  archer: "fletchers_range",
  cavalry: "knights_stables",
};

// ── A budget every army and defence playbook shares ─────────────────────────

export type Purse = Record<"gold" | "wood" | "stone" | "ore", number>;
type Bill = Partial<Purse>;
const LINES = ["gold", "wood", "stone", "ore"] as const;

export const holdings = (ctx: Ctx): Purse => {
  const p = me(ctx.b);
  return { gold: purseGold(p), wood: purseRes(p, "wood"), stone: purseRes(p, "stone"), ore: purseRes(p, "ore") };
};

/**
 * What must still be there when a playbook is done: all but `share` of what
 * the bot holds now. Taken once, at the start of a run, so several purchases
 * draw on one allowance and not on a fresh share each.
 */
export function keepBack(ctx: Ctx, share: number): Purse {
  const h = holdings(ctx);
  const set = reserved(ctx);
  // Never less than what is being saved on purpose, however large the share.
  const kept = (line: (typeof LINES)[number]) => Math.max(set[line], Math.ceil(h[line] * (1 - Math.max(0, Math.min(1, share)))));
  return { gold: kept("gold"), wood: kept("wood"), stone: kept("stone"), ore: kept("ore") };
}

/**
 * What the bot is deliberately saving and no army or defence purchase may
 * touch: the first Drill Yard (`savingFor`) and the war chest (`chestNeed`).
 */
export function reserved(ctx: Ctx): Purse {
  const save = savingFor(ctx);
  const line = (k: (typeof LINES)[number]) => (save?.[k] ?? 0) + chestNeed(ctx, k);
  return { gold: line("gold"), wood: line("wood"), stone: line("stone"), ore: line("ore") };
}

/** How many of a thing priced at `unit` the bot can buy without going below `keep`. */
export function canBuy(ctx: Ctx, keep: Purse, unit: Bill): number {
  const h = holdings(ctx);
  let n = Infinity;
  for (const line of LINES) {
    const price = unit[line] ?? 0;
    if (price > 0) n = Math.min(n, Math.floor((h[line] - keep[line]) / price));
  }
  return Math.max(0, n);
}

/** Raise a building one level if the bill fits above `keep`. */
export async function raiseWithin(ctx: Ctx, keep: Purse, id: BuildingId): Promise<boolean> {
  if (roomToRaise(ctx, id) <= 0 || canBuy(ctx, keep, nextCost(ctx, id)) < 1) return false;
  return (await raise(ctx, id)) > 0;
}

/** Build Muster Halls for `beds` more soldiers, as far as the budget goes. Returns the free bunks afterwards. */
export async function makeBunks(ctx: Ctx, keep: Purse, beds: number): Promise<number> {
  const short = beds - musterVacancy(me(ctx.b));
  if (short > 0) {
    const halls = Math.min(Math.ceil(short / TROOPS_PER_MUSTER_HALL), canBuy(ctx, keep, nextCost(ctx, "muster_hall")));
    if (halls > 0) await raiseMany(ctx, "muster_hall", halls);
  }
  return Math.max(0, musterVacancy(me(ctx.b)));
}

/** The heaviest rank the bot's trainer allows for an arm, or null with no trainer. */
export function bestTier(p: Player, type: TroopType): Tier | null {
  const lvl = Math.min(3, level(p, TRAINER[type]));
  return lvl >= 1 ? TIERS[lvl - 1] : null;
}

/** The bot has a trainer for at least one arm. Without one it cannot raise a single soldier. */
export const canTrain = (p: Player): boolean => ARMS.some((a) => bestTier(p, a) !== null);

/** Train regulars of one arm and rank, bunks included, without going below `keep`. Returns how many. */
export async function trainWithin(ctx: Ctx, keep: Purse, type: TroopType, tier: Tier, count: number): Promise<number> {
  const unit = trainingCost(me(ctx.b), type, tier, 1);
  let n = Math.min(Math.floor(count), me(ctx.b).idlePeasants, canBuy(ctx, keep, unit));
  if (n <= 0) return 0;
  n = Math.min(n, await makeBunks(ctx, keep, n), canBuy(ctx, keep, unit));
  return n > 0 ? train(ctx, type, tier, n) : 0;
}

// ── 18 · Muster ─────────────────────────────────────────────────────────────

/**
 * How `n` recruits are split between the arms: toward LINE_MIX over the arms
 * the bot can train, and never more archers than the horse and foot can cover.
 * Archers the line cannot cover become footmen (or horse, with no Drill Yard).
 */
export function musterPlan(p: Player, n: number): Record<TroopType, number> {
  const plan: Record<TroopType, number> = { footman: 0, archer: 0, cavalry: 0 };
  const open = ARMS.filter((a) => bestTier(p, a) !== null);
  if (n <= 0 || !open.length) return plan;
  const have = (a: TroopType) => regularsOfArm(p, a);
  const want = raceMix(p);
  const mix = open.reduce((s, a) => s + want[a], 0);
  const total = regularTroops(p) + n;
  const gap = (a: TroopType) => Math.max(0, (want[a] / mix) * total - have(a) - plan[a]);
  // One recruit at a time to whichever arm is furthest behind; n is small.
  for (let i = 0; i < n; i++) {
    const arm = [...open].sort((a, b) => gap(b) - gap(a))[0];
    plan[arm]++;
  }
  const front = open.find((a) => a === "footman") ?? open.find((a) => a === "cavalry");
  const covered = () => Math.floor((have("footman") + plan.footman + have("cavalry") + plan.cavalry) / coverPerArcher(p));
  while (plan.archer > 0 && have("archer") + plan.archer > covered()) {
    plan.archer--;
    if (front) plan[front]++;
  }
  return plan;
}

/** The heaviest rank the budget covers for the whole batch; light when none does. */
function tierFor(ctx: Ctx, keep: Purse, type: TroopType, count: number): Tier | null {
  const p = me(ctx.b);
  const best = bestTier(p, type);
  if (!best) return null;
  for (let i = TIERS.indexOf(best); i > 0; i--) {
    if (canBuy(ctx, keep, trainingCost(p, type, TIERS[i], 1)) >= count) return TIERS[i];
  }
  return "light";
}

/** Train `n` regulars in a covered mix. Returns one note per arm trained. */
export async function muster(ctx: Ctx, keep: Purse, n: number, only?: TroopType, rank?: Tier): Promise<string[]> {
  const p = me(ctx.b);
  const plan = only ? { footman: 0, archer: 0, cavalry: 0, [only]: n } : musterPlan(p, n);
  if (only === "archer") {
    // Even when archers are asked for by name, the line has to cover them.
    const cover = Math.floor((regularsOfArm(p, "footman") + regularsOfArm(p, "cavalry")) / coverPerArcher(p));
    plan.archer = Math.max(0, Math.min(n, cover - regularsOfArm(p, "archer")));
  }
  const notes: string[] = [];
  // The cover first, the archers behind it last.
  for (const arm of ["footman", "cavalry", "archer"] as const) {
    if (plan[arm] <= 0 || ctx.act.spent) continue;
    const best = bestTier(me(ctx.b), arm);
    if (!best) continue;
    const tier = rank && TIERS.indexOf(rank) <= TIERS.indexOf(best) ? rank : tierFor(ctx, keep, arm, plan[arm]);
    if (!tier) continue;
    const trained = await trainWithin(ctx, keep, arm, tier, plan[arm]);
    if (trained > 0) notes.push(`${trained} ${tier} ${arm}`);
  }
  return notes;
}

// ── 19 · Tier up ────────────────────────────────────────────────────────────

/** The next trainer or war-work level the bot would buy: the cheapest in gold that is worth having yet. */
export function nextTierUp(ctx: Ctx, keep: Purse): BuildingId | null {
  const p = me(ctx.b);
  const grown = regularTroops(p) >= WARWORKS_MIN_REGULARS;
  const ids: BuildingId[] = ["drill_yard", "fletchers_range", "knights_stables", "forge", "armoury"];
  const open = ids.filter((id) => {
    if (roomToRaise(ctx, id) <= 0) return false;
    // The first level of a trainer opens an arm; everything above it only pays on a real army.
    const opensAnArm = id !== "forge" && id !== "armoury" && level(p, id) === 0;
    return (opensAnArm || grown) && canBuy(ctx, keep, nextCost(ctx, id)) >= 1;
  });
  if (!open.length) return null;
  // The trainer of the race's best arm comes first: that is where its rank is.
  const mine = TRAINER[bestArm(p)];
  if (open.includes(mine)) return mine;
  return open.sort((a, b) => (nextCost(ctx, a).gold ?? 0) - (nextCost(ctx, b).gold ?? 0))[0];
}

// ── 20 · Sellsword screen ───────────────────────────────────────────────────

/** The lowest rank the bot's own regulars of an arm stand in, or null with none. */
function lowestRegularRank(p: Player, arm: TroopType): Tier | null {
  const key = arm === "footman" ? "footmen" : arm === "archer" ? "archers" : "cavalry";
  return TIERS.find((t) => p.army[key][t] > 0) ?? null;
}

/** There is room under the cap and gold, within `share`, for at least one more sellsword. */
export function screenOpen(ctx: Ctx, share: number): boolean {
  // Sellswords skip the training, not the trainer: an arm with no trainer cannot be hired.
  if (ARMS.every((a) => screenRoom(ctx, a) <= 0 || !bestTier(me(ctx.b), a))) return false;
  const cheapest = mercPrice(me(ctx.b), "footman", "light", wonderDiscount(clanOf(ctx)));
  return canBuy(ctx, keepBack(ctx, share), { gold: Math.max(1, cheapest) }) >= 1;
}

/**
 * Hire sellswords up to the cap for every arm, spending at most `share` of the
 * bot's gold. They are hired light unless a heavier rank is asked for, and
 * never above the lowest rank the regulars of that arm stand in: casualties
 * fall on the lightest rank first, so a screen above the regulars shields
 * nobody. Returns one note per arm hired.
 */
export async function fillScreen(ctx: Ctx, share: number, rank?: Tier): Promise<string[]> {
  const keep = keepBack(ctx, share);
  const discount = wonderDiscount(clanOf(ctx));
  const notes: string[] = [];
  // Foot and horse first: they are the screen a sally is measured against.
  for (const arm of ["footman", "cavalry", "archer"] as const) {
    if (ctx.act.spent) break;
    const p = me(ctx.b);
    const lowest = lowestRegularRank(p, arm);
    const room = screenRoom(ctx, arm);
    if (!lowest || room <= 0 || !bestTier(p, arm)) continue;
    const tier = rank && TIERS.indexOf(rank) <= TIERS.indexOf(lowest) ? rank : "light";
    const price = Math.max(1, mercPrice(p, arm, tier, discount));
    let n = Math.min(room, canBuy(ctx, keep, { gold: price }));
    if (n <= 0) continue;
    n = Math.min(n, await makeBunks(ctx, keep, n), canBuy(ctx, keep, { gold: price }));
    const hired = n > 0 ? await hire(ctx, arm, tier, n) : 0;
    if (hired > 0) notes.push(`${hired} ${tier} ${arm}`);
  }
  return notes;
}

// ── 21 · Veteran care ───────────────────────────────────────────────────────

/** Who can be spent and who cannot, for any playbook choosing men for risky work. */
export function expendable(ctx: Ctx): { veterans: number; recruits: number; sellswords: number } {
  const p = me(ctx.b);
  return {
    veterans: veteransOf(p.army),
    recruits: recruitsOf(p.army),
    sellswords: ARMS.reduce((n, a) => n + mercsOfArm(p, a), 0),
  };
}

/** True when the scholars can be turned to Medicine at no cost in banked progress. */
function medicineOpen(ctx: Ctx): boolean {
  const p = me(ctx.b);
  if (level(p, "collegium") < 1 || researchLevel(p, "medicine") >= MAX_FIELD_LEVEL) return false;
  const active = p.research.activeField;
  if (active === "medicine") return false;
  const free = !active || researchLevel(p, active) >= MAX_FIELD_LEVEL || (p.research.banked[active] ?? 0) <= 0 || researchSwitchLoss(p) === 0;
  return free && veteransOf(p.army) >= VETERANS_WORTH_A_SURGEON;
}

// ── 22 · Stamina posture ────────────────────────────────────────────────────

export type Posture = "rest" | "stay-tired";

/** The last stamina decision a brain made, or null if it never made one. */
export function posture(ctx: Ctx): Posture | null {
  return ctx.db.get<{ posture: Posture | null }>(ctx.bot.botId, POSTURE_KEY, { posture: null }).posture;
}

/**
 * Rest the army by up to `points` of stamina. Never eats into the granary
 * reserve. The game takes the food for resting from the loose pile only, and
 * housekeeping vaults the food, so what is short is drawn out first. Returns
 * the points gained.
 */
export async function rest(ctx: Ctx, points: number = STAMINA.MAX): Promise<number> {
  const p = me(ctx.b);
  const gap = STAMINA.MAX - p.army.stamina;
  const perPoint = restFoodCost(p, 1);
  const spare = stock(ctx.b, "food") - foodReserve(ctx.b);
  const n = Math.min(Math.floor(points), gap, perPoint > 0 ? Math.floor(spare / perPoint) : gap);
  if (n <= 0 || p.starving) return 0;
  const short = Math.ceil(restFoodCost(p, n) - p.resources.food);
  if (short > 0 && !(await move(ctx, "bankRes", { what: "food", amount: -short }, (q) => bankResource(q, "food", -short)))) return 0;
  return (await move(ctx, "rest", { points: n }, (q) => restTroops(q, n))) ? n : 0;
}

/**
 * The one rest the rules allow: immediately before the bot takes a revenge it
 * holds. The offence playbooks call this as they are about to strike; nothing
 * else rests an army with the LLM down.
 */
export async function restBeforeRevenge(ctx: Ctx): Promise<number> {
  if (!ctx.b.revenges.held.length) return 0;
  return rest(ctx, REVENGE_STAMINA - me(ctx.b).army.stamina);
}

// ── 23 · Siege train ────────────────────────────────────────────────────────

const isGear = (t: string): t is SiegeGearType => t in SIEGE_GEAR;

/** The host a castle attack marches with: the regulars and the sellswords in front of them. */
const host = (p: Player): number => regularTroops(p) + ARMS.reduce((n, a) => n + mercsOfArm(p, a), 0);

/**
 * The siege train a bot keeps without being asked, so that a castle attack is
 * always open to it. Ladders are the cheapest tackle that takes a whole host
 * over a wall: 30 troops each from Engine Yard 3, one crew apiece, where Ropes
 * carry 10 and everything heavier needs Yard 5 or more. A defender's Fork
 * Poles throw back two ladders per wall level, so that many spares are bought
 * for a wall of the level a likely victim has. Never more than the crews the
 * line may keep can carry. Empty until the bot has a Drill Yard and
 * SIEGE_MIN_REGULARS regulars.
 */
export function standingTrain(p: Player): Partial<Record<SiegeGearType, number>> {
  if (level(p, "drill_yard") < 1 || regularTroops(p) < SIEGE_MIN_REGULARS) return {};
  const victimWall = Math.max(1, level(p, "walls") - VICTIM_WALL_BELOW);
  const wanted = Math.ceil(host(p) / WALL_EDGE.TROOPS_PER_LADDER) + WALL_STORES.FORK_POLES_PER_WALL_LEVEL * victimWall;
  const ladders = Math.min(wanted, Math.floor(engineerCap(p) / SIEGE_GEAR.ladders.crew));
  return ladders > 0 ? { ladders } : {};
}

/**
 * Does the bot own enough working, crewed tackle to make a castle attack?
 * True when the ropes, ladders and siege towers its engineers can man would
 * carry at least CASTLE_READY_SHARE of its host over the wall. The raiding
 * playbook asks this before it storms a castle.
 */
export function castleReady(ctx: Ctx): boolean {
  const p = me(ctx.b);
  const men = host(p);
  if (men <= 0) return false;
  const crewed = crewGear(p.army.siegeGear, p.army.siegeEngineers + p.army.mercenaries.engineers);
  const working = (t: SiegeGearType) => ((p.army.siegeGearIntegrity[t] ?? 1) >= WORKING_GEAR_INTEGRITY ? crewed[t] : 0);
  const carried =
    working("ropes") * WALL_EDGE.TROOPS_PER_GRAPPLE + working("ladders") * WALL_EDGE.TROOPS_PER_LADDER + working("siege_towers") * WALL_EDGE.TROOPS_PER_TOWER;
  return carried >= men * CASTLE_READY_SHARE;
}

/**
 * Engines the bot should own: what `params` name, or what an operation left
 * in the store, and in either case never less than the standing train.
 */
function siegeNeeds(ctx: Ctx, params?: Record<string, unknown>): Partial<Record<SiegeGearType, number>> {
  const out: Partial<Record<SiegeGearType, number>> = {};
  const add = (type: unknown, count: unknown) => {
    const n = int(count);
    if (typeof type === "string" && isGear(type) && n > 0) out[type] = Math.max(out[type] ?? 0, n);
  };
  for (const [t, n] of Object.entries(standingTrain(me(ctx.b)))) add(t, n);
  const asked = params?.gear;
  if (asked && typeof asked === "object") for (const [t, n] of Object.entries(asked)) add(t, n);
  else if (params?.type) add(params.type, params.count ?? 1);
  else for (const [t, n] of Object.entries(ctx.db.get<Record<string, number>>(ctx.bot.botId, SIEGE_NEEDS_KEY, {}))) add(t, n);
  return out;
}

/** Engines still to buy against a list of needs. */
function gearShort(p: Player, needs: Partial<Record<SiegeGearType, number>>): [SiegeGearType, number][] {
  return (Object.entries(needs) as [SiegeGearType, number][])
    .map(([t, n]): [SiegeGearType, number] => [t, n - (p.army.siegeGear[t] ?? 0)])
    .filter(([, n]) => n > 0);
}

/** Crews short of manning every engine on the list that the Engine Yard can already build, engines owned included. */
function crewsShort(p: Player, needs: Partial<Record<SiegeGearType, number>>): number {
  const buildable = (Object.keys(needs) as SiegeGearType[]).filter((t) => level(p, "war_foundry") >= SIEGE_GEAR[t].foundryLevel);
  const wanted = buildable.reduce((n, t) => n + Math.max(needs[t] ?? 0, p.army.siegeGear[t] ?? 0) * SIEGE_GEAR[t].crew, 0);
  return Math.max(0, wanted - p.army.siegeEngineers - p.army.mercenaries.engineers);
}

/** Regulars short of the escort the crews need: an unescorted crew dies three times as fast. */
export function crewCoverShort(p: Player): number {
  return Math.max(0, p.army.siegeEngineers * ENGINEER_RISK.COVER - regularTroops(p));
}

// ── 24 · Downsize ───────────────────────────────────────────────────────────

/** Regulars who could go home without breaking the garrison line, the housing or the engineers' guard. */
function dischargeable(p: Player): number {
  const guardRoom = Math.floor((military(p) - GARRISON_TARGET * civilians(p)) / (1 + GARRISON_TARGET));
  const crewRoom = regularTroops(p) - Math.ceil(p.army.siegeEngineers / ENGINEER_CAP);
  return Math.max(0, Math.min(safeDischargeCount(p), guardRoom, crewRoom));
}

/** Farmers it would take to stop the granary shrinking. */
function farmersShort(ctx: Ctx): number {
  const p = me(ctx.b);
  if (foodNet(ctx.b) >= 0 || level(p, "grange") < 1) return 0;
  const made = productionRates(p).food ?? 0;
  const perFarmer = p.workers.farmers > 0 ? made / p.workers.farmers : productionPerWorker(p, "grange");
  return Math.ceil(-foodNet(ctx.b) / Math.max(1, perFarmer - WORKER_FOOD_PER_TURN));
}

/** Food is running out and housekeeping, which ran first, could not fix it. */
const hungry = (ctx: Ctx): boolean => me(ctx.b).starving || (foodNet(ctx.b) < 0 && foodRunway(ctx.b) < DOWNSIZE_FOOD_RUNWAY);

/**
 * Send `count` regulars home, the greenest first. With `veteransToo` false
 * only recruits go: a veteran sent home takes his share of the army's
 * experience with him. Returns how many went.
 */
async function sendHome(ctx: Ctx, count: number, veteransToo: boolean, only?: TroopType, rank?: Tier): Promise<number> {
  let left = Math.min(Math.floor(count), dischargeable(me(ctx.b)));
  let gone = 0;
  // Archers last: they are the dearest to replace per head of damage dealt.
  for (const arm of only ? [only] : (["footman", "cavalry", "archer"] as const)) {
    for (const tier of rank ? [rank] : TIERS) {
      if (left <= 0 || ctx.act.spent) return gone;
      const p = me(ctx.b);
      const key = arm === "footman" ? "footmen" : arm === "archer" ? "archers" : "cavalry";
      const n = Math.min(left, veteransToo ? p.army[key][tier] : recruitsOf(p.army, arm, tier), dischargeable(p));
      if (n <= 0) continue;
      if (await move(ctx, "dischargeTroops", { type: arm, tier, count: n }, (q) => dischargeTroops(q, arm, tier, n))) {
        left -= n;
        gone += n;
      }
    }
  }
  return gone;
}

/** Dismiss up to `count` sellswords, the lightest first. Returns how many went. */
async function dismiss(ctx: Ctx, count: number): Promise<number> {
  let left = Math.floor(count);
  let gone = 0;
  for (const tier of TIERS) {
    for (const arm of ["archer", "cavalry", "footman"] as const) {
      if (left <= 0 || ctx.act.spent) return gone;
      const key = arm === "footman" ? "footmen" : arm === "archer" ? "archers" : "cavalry";
      const n = Math.min(left, me(ctx.b).army.mercenaries[key][tier]);
      if (n > 0 && (await move(ctx, "dismissMercs", { type: arm, tier, count: n }, (q) => dismissMercenaries(q, arm, tier, n)))) {
        left -= n;
        gone += n;
      }
    }
  }
  return gone;
}

const asArm = (v: unknown): TroopType | undefined => (ARMS as readonly string[]).includes(text(v)) ? (text(v) as TroopType) : undefined;
const asTier = (v: unknown): Tier | undefined => (TIERS as readonly string[]).includes(text(v)) ? (text(v) as Tier) : undefined;

export const army: Playbook[] = [
  play(18, {
    want: (ctx) => {
      const p = me(ctx.b);
      if (armyShort(p) <= 0 || p.idlePeasants <= 0 || !canTrain(p)) return 0;
      if (canBuy(ctx, keepBack(ctx, MUSTER_SPEND_SHARE), trainingCost(p, "footman", "light", 1)) < 1) return 0;
      // Ahead of worker allocation, which would otherwise seat every idle peasant first.
      return atWar(ctx.b) || revengesAgainst(ctx.b) > 0 ? 80 : 76;
    },
    // params: { count?, type?: "footman" | "archer" | "cavalry", tier?: "light" | "medium" | "heavy" }
    run: async (ctx, params) => {
      const asked = int(params?.count, -1);
      const n = asked >= 0 ? asked : armyShort(me(ctx.b));
      if (n <= 0) return NO;
      const trained = await muster(ctx, keepBack(ctx, MUSTER_SPEND_SHARE), n, asArm(params?.type), asTier(params?.tier));
      return trained.length ? did(`trained ${trained.join(", ")}`) : NO;
    },
  }),

  play(19, {
    want: (ctx) => (nextTierUp(ctx, keepBack(ctx, TIER_UP_SPEND_SHARE)) ? 42 : 0),
    // params: { id?: a trainer, "forge" or "armoury"; count?: levels to raise, 1–3 }
    run: async (ctx, params) => {
      const keep = keepBack(ctx, TIER_UP_SPEND_SHARE);
      const allowed = ["drill_yard", "fletchers_range", "knights_stables", "forge", "armoury"];
      const asked = allowed.includes(text(params?.id)) ? (text(params?.id) as BuildingId) : null;
      const raised: string[] = [];
      for (let i = 0; i < Math.max(1, Math.min(3, int(params?.count, 1))) && !ctx.act.spent; i++) {
        const id = asked ?? nextTierUp(ctx, keep);
        if (!id || !(await raiseWithin(ctx, keep, id))) break;
        raised.push(`${id} ${level(me(ctx.b), id)}`);
      }
      return raised.length ? did(`raised ${raised.join(", ")}`) : NO;
    },
  }),

  play(20, {
    want: (ctx) => {
      // Nobody can strike under the opening peace or the shield; a screen bought then guards nothing.
      if (shielded(ctx.b) || !screenOpen(ctx, SCREEN_GOLD_SHARE)) return 0;
      if (revengesAgainst(ctx.b) > 0) return 70;
      // A battle since the last login thinned the screen: sellswords leave with the regulars who led them.
      return ctx.b.battles.length > 0 ? 65 : atWar(ctx.b) ? 60 : 45;
    },
    // params: { tier?: the rank to hire at, never above the regulars'; share?: 0–1 of gold to spend }
    run: async (ctx, params) => {
      const share = Number(params?.share);
      const hired = await fillScreen(ctx, Number.isFinite(share) ? share : SCREEN_GOLD_SHARE, asTier(params?.tier));
      return hired.length ? did(`hired sellswords: ${hired.join(", ")}`) : NO;
    },
  }),

  play(21, {
    want: (ctx) => (medicineOpen(ctx) ? 45 : 0),
    run: async (ctx) => {
      // Keeping veterans out of risky work is done where the work is chosen:
      // Downsize sends recruits home first, and the offence playbooks read `expendable`.
      if (!medicineOpen(ctx) || !(await research(ctx, "medicine"))) return NO;
      return did(`scholars turned to Medicine for ${veteransOf(me(ctx.b).army)} veterans`);
    },
  }),

  play(22, {
    // A judgement. On the rules alone it is never wanted: the only rest the
    // rules take is `restBeforeRevenge`, called by the playbook that strikes.
    want: (ctx) => (ctx.llmUp && military(me(ctx.b)) > 0 && me(ctx.b).army.stamina < STAMINA.MAX ? 35 : 0),
    // params: { posture: "rest" | "stay-tired", points?, forRevenge?: true }
    run: async (ctx, params) => {
      const before = me(ctx.b).army.stamina;
      if (!ctx.llmUp) {
        if (params?.forRevenge !== true) return NO;
        const gained = await restBeforeRevenge(ctx);
        return gained > 0 ? did(`rested ${before} → ${before + gained} before taking a revenge`) : NO;
      }
      const asked = text(params?.posture);
      if (asked === "stay-tired") {
        ctx.db.set(ctx.bot.botId, POSTURE_KEY, { posture: "stay-tired", tick: tick(ctx.b) });
        return did(`left the army tired at ${before} stamina`);
      }
      if (asked !== "rest" && params?.forRevenge !== true) return NO;
      const gained = await rest(ctx, int(params?.points, STAMINA.MAX));
      if (gained <= 0) return NO;
      ctx.db.set(ctx.bot.botId, POSTURE_KEY, { posture: "rest", tick: tick(ctx.b) });
      return did(`rested the army ${before} → ${before + gained} stamina`);
    },
  }),

  play(23, {
    want: (ctx) => {
      const p = me(ctx.b);
      if (crewCoverShort(p) > 0 && p.idlePeasants > 0 && bestTier(p, "footman")) return 70;
      const needs = siegeNeeds(ctx);
      const short = gearShort(p, needs);
      if (!short.length) return 0;
      const keep = keepBack(ctx, SIEGE_SPEND_SHARE);
      // Crews are raised from idle peasants: ahead of worker allocation, which would seat them all.
      if (crewsShort(p, needs) > 0 && p.idlePeasants > 0 && engineerRoom(ctx.b) > 0 && canBuy(ctx, keep, TRAINING_COSTS.siegeEngineer) >= 1) return 77;
      const yardShort = short.some(([t]) => level(p, "war_foundry") < SIEGE_GEAR[t].foundryLevel);
      const step = yardShort ? canBuy(ctx, keep, nextCost(ctx, "war_foundry")) : canBuy(ctx, keep, SIEGE_GEAR[short[0][0]]);
      return step >= 1 ? 56 : 0;
    },
    // params: { gear?: { rams: 4, trebuchets: 2 } } or { type, count }. With neither, the list an operation left
    // and the standing train (`standingTrain`): ladders for the host, once the army is large enough.
    run: async (ctx, params) => {
      const keep = keepBack(ctx, SIEGE_SPEND_SHARE);
      const notes: string[] = [];

      // The guard first: crews are never left with fewer regulars than cover them.
      const cover = crewCoverShort(me(ctx.b));
      if (cover > 0) {
        const trained = await muster(ctx, keep, cover, "footman", "light");
        if (trained.length) notes.push(`escort for the crews: ${trained.join(", ")}`);
      }

      const needs = siegeNeeds(ctx, params);
      const wanted = gearShort(me(ctx.b), needs);
      if (!wanted.length) return notes.length ? did(notes.join("; ")) : NO;

      const yard = Math.max(...wanted.map(([t]) => SIEGE_GEAR[t].foundryLevel));
      let raised = 0;
      while (level(me(ctx.b), "war_foundry") < yard && raised < YARD_LEVELS_PER_LOGIN && (await raiseWithin(ctx, keep, "war_foundry"))) raised++;
      if (raised) notes.push(`Engine Yard to ${level(me(ctx.b), "war_foundry")}`);

      // Crews for everything on the list the yard can already build, engines owned included.
      const buildable = (Object.keys(needs) as SiegeGearType[]).filter((t) => level(me(ctx.b), "war_foundry") >= SIEGE_GEAR[t].foundryLevel);
      const p = me(ctx.b);
      // engineerRoom is the game's cap, a twentieth of the line, which is also what keeps them guarded.
      let crews = Math.min(crewsShort(p, needs), engineerRoom(ctx.b), p.idlePeasants, canBuy(ctx, keep, TRAINING_COSTS.siegeEngineer));
      if (crews > 0) crews = Math.min(crews, await makeBunks(ctx, keep, crews));
      if (crews > 0 && (await trainSpecialists(ctx, "engineer", crews))) notes.push(`trained ${crews} engineers`);

      const discount = wonderDiscount(clanOf(ctx));
      for (const [type, short] of gearShort(me(ctx.b), needs)) {
        if (ctx.act.spent || !buildable.includes(type)) continue;
        const g = SIEGE_GEAR[type];
        const count = Math.min(short, siegeStockRoom(me(ctx.b), "gear", type), canBuy(ctx, keep, g));
        if (count > 0 && (await move(ctx, "buySiegeGear", { type, count }, (q) => buySiegeGear(q, type, count, discount)))) {
          notes.push(`bought ${count} ${type}`);
        }
      }
      return notes.length ? did(notes.join("; ")) : NO;
    },
  }),

  play(24, {
    want: (ctx) => {
      const p = me(ctx.b);
      if (hungry(ctx) && farmersShort(ctx) > 0 && dischargeable(p) > 0 && (ctx.llmUp || recruitsOf(p.army) > 0)) return 88;
      const overBunks = musterVacancy(p) < 0 && ARMS.some((a) => mercsOfArm(p, a) > 0);
      return overBunks ? 40 : 0;
    },
    // params: { what?: "troops" | "mercs", count?, type?, tier?, veterans?: true }
    run: async (ctx, params) => {
      const notes: string[] = [];
      const asked = int(params?.count, 0);

      if (ctx.llmUp && asked > 0) {
        if (text(params?.what) === "mercs") {
          const gone = await dismiss(ctx, asked);
          return gone ? did(`dismissed ${gone} sellswords`) : NO;
        }
        const gone = await sendHome(ctx, asked, params?.veterans === true, asArm(params?.type), asTier(params?.tier));
        return gone ? did(`sent ${gone} regulars home`) : NO;
      }

      // Bunks: sellswords hold a bed each. Build the halls if the purse can; pay off the overflow if it cannot.
      if (musterVacancy(me(ctx.b)) < 0) {
        await raise(ctx, "muster_hall", Math.ceil(-musterVacancy(me(ctx.b)) / TROOPS_PER_MUSTER_HALL));
        const over = -musterVacancy(me(ctx.b));
        const gone = over > 0 ? await dismiss(ctx, over) : 0;
        if (gone) notes.push(`dismissed ${gone} sellswords for want of bunks`);
      }

      // Food: a soldier eats what a peasant eats, so going home only helps if he goes to the farm.
      if (hungry(ctx)) {
        const need = farmersShort(ctx);
        // On the rules alone only recruits go; sending veterans home is the LLM's call.
        const gone = need > 0 ? await sendHome(ctx, need, ctx.llmUp && params?.veterans === true) : 0;
        if (gone) {
          const farming = (await assign(ctx, "farmers", Math.min(gone, me(ctx.b).idlePeasants))) ? " to the farms" : "";
          notes.push(`sent ${gone} regulars home${farming}`);
        }
      }
      return notes.length ? did(notes.join("; ")) : NO;
    },
  }),
];
