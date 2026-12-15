// DEFENCE — playbooks 25–31.
//
// What a bot does about being attacked: stone, what stands on it, the
// garrison's standing orders, the watch against spies, and the three things
// it does when a blow has landed or is owed (brace, step out, answer the guns).
// None of them rests the army by default: a tired garrison yields to
// everything but a revenge and loses nobody (see `stamina-posture` in army.ts).

import {
  CATAPULT_ORDERS,
  FIRE_POT_ORDER,
  PARAPET,
  PARAPET_ORDER,
  SALLY_ORDERS,
  SCOUT_ORDERS,
  SIEGE_COUNTERS,
  TRAINING_COSTS,
  ranked,
  type CatapultOrder,
  type CounterType,
  type SallyOrder,
  type ScoutOrder,
} from "../../lib/constants";
import {
  buySiegeCounter,
  covertCap,
  level,
  regularsOfArm,
  regularTroops,
  repairCost,
  setCatapultOrder,
  setFirePotOrder,
  setFirePotsHeld,
  setParapetOrder,
  setSallyOrder,
  setScoutOrder,
  setSortie,
  shelterCapacity,
  siegeStockRoom,
  totalPopulation,
  wallManning,
  wonderDiscount,
  bankedRes,
  type Player,
} from "../../lib/engine";
import { STORAGE_BUILDING } from "../../lib/constants";
import type { Ctx, Playbook } from "../types";
import { atWar, DAY, inClan, isLeader, ladderRow, me, RESOURCES, revengesAgainst, shielded, tick } from "../view";
import { canBuy, canTrain, fillScreen, keepBack, muster, posture, raiseWithin, rest, screenOpen, wallArmyShort, type Purse } from "./army";
import { bankAll, bankAllGold, clanOf, mendWalls, move, nextCost, roomToRaise, trainSpecialists } from "./common";
import { WALL_MANNED_TO_RAISE } from "./economy";
import { besieged } from "./housekeeping";
import { did, int, NO, play, text } from "./kit";

// ── Thresholds. All placeholders for the owner to tune. ─────────────────────

/** Most of what the bot holds that one login may spend raising or manning the wall. */
export const WALL_SPEND_SHARE = 0.4;
/** How much the rules want the wall, the parapet and the standing orders seen to once the opening peace is over and raiding is the norm. */
export const WANT_ONCE_RAIDED = 58;
/** The same once the bot has been stormed or bombarded (remembered for SIEGE_MEMORY_DAYS, see housekeeping). */
export const WANT_ONCE_BESIEGED = 72;
/** How much the rules want the spy watch when goods or gold went missing and nobody was caught. */
export const WANT_WATCH_ROBBED = 72;
/** Most of what the bot holds that one login may spend on the Battlements. */
export const BATTLEMENT_SPEND_SHARE = 0.25;
/** The Engine Yard level the rules raise for the parapet alone: Rocks, Fork Poles and Boiling Oil. */
export const YARD_FOR_PARAPET = 3;
/** Attacks' worth of Rocks, Oil and Fire Pots kept in store. */
export const PARAPET_STOCK_ATTACKS = 3;
/** The share of the wall's room for Hoardings the rules fill. */
export const HOARDINGS_FILL = 0.5;
/** A garrison with at least this share of horse rides out; one with less holds the wall. */
export const SORTIE_CAVALRY_SHARE = 0.25;
/** Ladder strength labels at which a besieger's guard counts as thin. */
export const THIN_GUARD: readonly string[] = ["None", "Weak"];
/** Scouts kept on watch in quiet times, as a share of the whole population. */
export const SCOUT_WATCH_SHARE = 0.02;
/** The share of the scouts the intelligence playbooks should leave at home. */
export const SCOUTS_HOME_SHARE = 0.5;
/** Most of what the bot holds that one login may spend on the Lodge and scouts. */
export const SPY_WATCH_SPEND_SHARE = 0.25;
/** Most of the bot's gold spent on sellswords when a revenge is owed. */
export const BRACE_GOLD_SHARE = 0.8;
/** Regulars lost to attackers since the last login, as a share of the line, that counts as badly outmatched. */
export const OUTMATCHED_LOSS_SHARE = 0.25;
/** …or this many sackings since the last login. */
export const OUTMATCHED_SACKS = 2;
/** The wall is mended between volleys only when it costs under this share of what is held. */
export const BOMBARD_MEND_SHARE = 0.6;

/** The leader is asked for leave at most once in this many turns. */
export const LEAVE_ASK_EVERY = DAY;

/** Where the tick of the last request to the leader for leave is kept. */
const LEAVE_ASKED_KEY = "vacationAsked";

// ── 25 · Walls ──────────────────────────────────────────────────────────────

/** Regulars short of manning the wall in full, as far as the civilian floor allows (`wallArmyShort` in army.ts). */
export const wallGarrisonShort = (p: Player): number => wallArmyShort(p);

/** Nobody can reach the wall: the opening peace or the newcomer's shield still holds. */
const untouchable = (ctx: Ctx): boolean => shielded(ctx.b);

/** How much a defensive chore is wanted: more once raiding is the norm, most once the bot has been besieged. */
function defenceWant(ctx: Ctx, quiet: number): number {
  if (besieged(ctx)) return WANT_ONCE_BESIEGED;
  return untouchable(ctx) ? quiet : WANT_ONCE_RAIDED;
}

function wallReadyToRaise(ctx: Ctx, keep: Purse): boolean {
  const p = me(ctx.b);
  if (roomToRaise(ctx, "walls") <= 0 || canBuy(ctx, keep, nextCost(ctx, "walls")) < 1) return false;
  // Men before stone, unless stone is what is being hit: a taller wall takes more breaking.
  return level(p, "walls") === 0 || wallManning(p) >= WALL_MANNED_TO_RAISE || revengesAgainst(ctx.b) > 0 || besieged(ctx);
}

// ── 26 · Battlements ────────────────────────────────────────────────────────

/** Cheapest and most general first: the parapet's stores, then the works, then the engines. */
const SHOP_ORDER: CounterType[] = ["rocks", "forkpoles", "boiling_oil", "hoardings", "fire_pots", "springalds", "counter_engine"];
const isCounter = (t: string): t is CounterType => t in SIEGE_COUNTERS;

/**
 * What the Battlements are short of. Stores are kept for PARAPET_STOCK_ATTACKS
 * attacks, Fork Poles to the wall's limit, Hoardings to HOARDINGS_FILL of it,
 * and wall engines only as far as the crews already raised can man them.
 * `asked` (from an LLM) names extra pieces to buy outright.
 */
export function battlementsShort(p: Player, asked: Record<string, unknown> = {}): { type: CounterType; count: number }[] {
  const wall = level(p, "walls");
  if (wall < 1) return [];
  const owned = (t: CounterType) => p.army.siegeCounters[t] ?? 0;
  const crews = p.army.siegeEngineers + p.army.mercenaries.engineers;
  let freeCrews = crews - owned("counter_engine") * SIEGE_COUNTERS.counter_engine.crew - owned("springalds") * SIEGE_COUNTERS.springalds.crew;
  const out: { type: CounterType; count: number }[] = [];
  for (const type of SHOP_ORDER) {
    if (level(p, "war_foundry") < SIEGE_COUNTERS[type].foundryLevel) continue;
    const room = siegeStockRoom(p, "counters", type);
    const cap = owned(type) + room;
    let target: number;
    if (type === "rocks" || type === "boiling_oil" || type === "fire_pots") target = PARAPET.PER_WALL_LEVEL[type] * wall * PARAPET_STOCK_ATTACKS;
    else if (type === "forkpoles") target = cap;
    else if (type === "hoardings") target = Math.floor(cap * HOARDINGS_FILL);
    else {
      const manned = Math.max(0, Math.floor(freeCrews / SIEGE_COUNTERS[type].crew));
      target = owned(type) + manned;
      freeCrews -= manned * SIEGE_COUNTERS[type].crew;
    }
    const extra = isCounter(type) ? Math.max(0, int(asked[type], 0)) : 0;
    const count = Math.min(room, Math.max(0, Math.min(target, cap) - owned(type)) + extra);
    if (count > 0) out.push({ type, count });
  }
  return out;
}

// ── 27 · Standing orders ────────────────────────────────────────────────────

export interface Orders {
  sortie?: boolean;
  sally?: SallyOrder;
  catapults?: CatapultOrder;
  /** Comma-separated, first served first. */
  firePots?: string;
  parapet?: string;
  holdPots?: boolean;
}

/** The parapet list against an escalade: Fork Poles and Rocks before the stores kept for towers and rams. */
const OVER_THE_TOP = "forkpoles,rocks,fire_pots,boiling_oil";

const attacksOnMe = (ctx: Ctx) => ctx.b.battles.filter((x) => !x.iAttacked);
const bombardments = (ctx: Ctx) => attacksOnMe(ctx).filter((x) => x.mode === "bombard");

/** A ruler who bombarded the bot since its last login stands with a thin guard over his engines. */
function thinBesieger(ctx: Ctx): boolean {
  return bombardments(ctx).some((x) => THIN_GUARD.includes(ladderRow(ctx.b, x.otherId)?.troops ?? ""));
}

/**
 * The orders the garrison should stand under, from what has been hitting it.
 * A key is left out when nothing seen argues for changing it. The briefing
 * says how each attack came (bombardment or assault), what it cost in regulars
 * whether the wall was hurt, and which siege engines were brought (worn or
 * wrecked in the duel), and these are read from that.
 */
export function standingOrders(ctx: Ctx, params: Record<string, unknown> = {}): Orders {
  const p = me(ctx.b);
  const out: Orders = {};
  const assaults = attacksOnMe(ctx).filter((x) => x.mode !== "bombard");
  const bombarded = bombardments(ctx).length > 0;

  // Cavalry are wasted behind stone and murderous in the open. A garrison that
  // is hiding keeps its gates shut whatever it is made of.
  const horse = regularTroops(p) > 0 ? regularsOfArm(p, "cavalry") / regularTroops(p) : 0;
  out.sortie = posture(ctx) === "stay-tired" ? false : thinBesieger(ctx) || horse >= SORTIE_CAVALRY_SHARE;
  if (bombarded) {
    out.sally = "engines";
    out.catapults = "duel";
  } else if (assaults.some((x) => x.myRegularsLost > 0)) {
    out.catapults = "troops";
  }
  // Burn the engines the attackers actually brought (the briefing lists them).
  // Older briefings without the list fall back to the guess: an assault that
  // hurt the wall brought rams.
  const brought = new Set(assaults.flatMap((x) => (x as { attackerEngines?: string[] }).attackerEngines ?? []));
  const burn = (["rams", "siege_towers"] as const).filter((t) => brought.has(t));
  if (burn.length) out.firePots = burn.join(",");
  else if (assaults.some((x) => x.wallDamage > 0)) out.firePots = "rams,siege_towers";
  // One that won without touching the wall came over the top. Ladders and
  // ropes are what a raider can afford: the parapet's few hands go to those.
  else if (assaults.some((x) => x.mode !== "raid" && x.victor === "attacker" && !x.yielded)) out.parapet = OVER_THE_TOP;

  // What an LLM asks for stands, where it is a real order.
  if (typeof params.sortie === "boolean") out.sortie = params.sortie;
  if (text(params.sally) in SALLY_ORDERS) out.sally = text(params.sally) as SallyOrder;
  if (text(params.catapults) in CATAPULT_ORDERS) out.catapults = text(params.catapults) as CatapultOrder;
  const pots = text(params.firePots);
  if (pots && ranked(pots, FIRE_POT_ORDER).join(",") === pots) out.firePots = pots;
  const parapet = text(params.parapet);
  if (parapet && ranked(parapet, PARAPET_ORDER).join(",") === parapet) out.parapet = parapet;
  if (typeof params.holdPots === "boolean") out.holdPots = params.holdPots;
  return out;
}

/** The orders in `want` that differ from the ones the garrison stands under now. */
export function ordersToChange(p: Player, want: Orders): Orders {
  const a = p.army;
  const out: Orders = {};
  if (want.sortie !== undefined && want.sortie !== Boolean(a.sortieEnabled)) out.sortie = want.sortie;
  if (want.sally && want.sally !== (a.sallyOrder ?? "both")) out.sally = want.sally;
  if (want.catapults && want.catapults !== (a.catapultOrder ?? "duel")) out.catapults = want.catapults;
  if (want.firePots && want.firePots !== ranked(a.firePotOrder, FIRE_POT_ORDER).join(",")) out.firePots = want.firePots;
  if (want.parapet && want.parapet !== ranked(a.parapetOrder, PARAPET_ORDER).join(",")) out.parapet = want.parapet;
  if (want.holdPots !== undefined && want.holdPots !== Boolean(a.firePotsHeld)) out.holdPots = want.holdPots;
  return out;
}

/** Give the orders that differ. Returns one note per order given. */
export async function giveOrders(ctx: Ctx, want: Orders): Promise<string[]> {
  const o = ordersToChange(me(ctx.b), want);
  const notes: string[] = [];
  if (o.sortie !== undefined) {
    const enabled = o.sortie;
    if (await move(ctx, "setSortie", { enabled }, (p) => setSortie(p, enabled))) notes.push(enabled ? "garrison to sally" : "garrison to hold the wall");
  }
  if (o.sally) {
    const order = o.sally;
    if (await move(ctx, "setSallyOrder", { order }, (p) => setSallyOrder(p, order))) notes.push(`sally at ${order}`);
  }
  if (o.catapults) {
    const order = o.catapults;
    if (await move(ctx, "setCatapultOrder", { order }, (p) => setCatapultOrder(p, order))) notes.push(`catapults to ${order}`);
  }
  if (o.firePots) {
    const order = o.firePots;
    if (await move(ctx, "setFirePotOrder", { order }, (p) => setFirePotOrder(p, order))) notes.push(`fire pots at ${order.split(",")[0]} first`);
  }
  if (o.parapet) {
    const order = o.parapet;
    if (await move(ctx, "setParapetOrder", { order }, (p) => setParapetOrder(p, order))) notes.push(`parapet mans ${order.split(",")[0]} first`);
  }
  if (o.holdPots !== undefined) {
    const held = o.holdPots;
    if (await move(ctx, "setFirePotsHeld", { held }, (p) => setFirePotsHeld(p, held))) notes.push(held ? "fire pots held" : "fire pots loosed");
  }
  return notes;
}

const anyOrder = (o: Orders): boolean => Object.keys(o).length > 0;

// ── 28 · Spy watch ──────────────────────────────────────────────────────────

/** Spy missions the bot suffered since its last login. */
const spiedOn = (ctx: Ctx) => ctx.b.covert.filter((c) => c.side === "suffered" && c.arm === "spy");

/**
 * Goods or gold went missing since the last login and nobody was caught: a
 * spy report the bot suffered that names no sender and took or burned stores.
 * The game files one for every mission that did its work, caught or not, so
 * this is every loss that was not a battle.
 */
export const robbedUnseen = (ctx: Ctx): boolean =>
  spiedOn(ctx).some((c) => !c.exposed && ((c.resourcesStolen ?? 0) > 0 || (c.resourcesDestroyed ?? 0) > 0 || (SCOUT_ORDERS.stores.guards as readonly string[]).includes(c.opId)));

/**
 * Where the scouts should look: at what the spies have been hitting. Missions
 * of one kind point the watch at that kind; missions of several kinds, or of a
 * kind no order names, set the scouts hunting. Null when nothing was suffered.
 */
export function watchOrder(ctx: Ctx): ScoutOrder | null {
  const hits = spiedOn(ctx);
  if (!hits.length) return null;
  const orders = new Set<ScoutOrder>();
  for (const hit of hits) {
    const found = (Object.keys(SCOUT_ORDERS) as ScoutOrder[]).find((o) => (SCOUT_ORDERS[o].guards as readonly string[]).includes(hit.opId));
    orders.add(found ?? "hunt");
  }
  return orders.size === 1 ? [...orders][0] : "hunt";
}

/** Scouts the bot wants on watch: a thin one in quiet times, all it may keep once spies have come. */
function scoutsShort(ctx: Ctx): number {
  const p = me(ctx.b);
  if (level(p, "rangers_lodge") < 1) return 0;
  const cap = covertCap(p, "scout");
  const wanted = spiedOn(ctx).length ? cap : Math.min(cap, Math.ceil(totalPopulation(p) * SCOUT_WATCH_SHARE));
  return Math.max(0, wanted - p.army.scouts);
}

/** Scouts the intelligence playbooks should leave at home on watch. */
export const scoutsKeptHome = (ctx: Ctx): number => Math.ceil(me(ctx.b).army.scouts * SCOUTS_HOME_SHARE);

function scoutsAffordable(ctx: Ctx, keep: Purse): number {
  return Math.min(scoutsShort(ctx), me(ctx.b).idlePeasants, canBuy(ctx, keep, TRAINING_COSTS.scout));
}

// ── 29 · Brace ──────────────────────────────────────────────────────────────

/** Something lies outside the vaults that they have room for. */
function unsheltered(p: Player): boolean {
  if (Math.floor(Math.min(p.gold, shelterCapacity(p, "counting_house") - p.bankedGold)) > 0) return true;
  return RESOURCES.some((r) => Math.floor(Math.min(p.resources[r], shelterCapacity(p, STORAGE_BUILDING[r]) - bankedRes(p)[r])) > 0);
}

const wallBroken = (p: Player): boolean => level(p, "walls") > 0 && p.wallIntegrity < 1;

// ── 30 · Vacation ───────────────────────────────────────────────────────────

/** Sacked repeatedly, or bled of a large share of the line, since the last login. */
function outmatched(ctx: Ctx): boolean {
  const hits = attacksOnMe(ctx);
  const lost = hits.reduce((n, x) => n + x.myRegularsLost, 0);
  const line = regularTroops(me(ctx.b));
  const sacks = hits.filter((x) => x.victor === "attacker" && !x.yielded).length;
  return sacks >= OUTMATCHED_SACKS || (lost > 0 && lost >= (line + lost) * OUTMATCHED_LOSS_SHARE);
}

export const defence: Playbook[] = [
  play(25, {
    want: (ctx) => {
      const p = me(ctx.b);
      const keep = keepBack(ctx, WALL_SPEND_SHARE);
      if (wallReadyToRaise(ctx, keep)) return Math.max(defenceWant(ctx, 50), revengesAgainst(ctx.b) > 0 ? 60 : 0);
      if (wallBroken(p) && canBuy(ctx, keep, repairCost("walls", level(p, "walls"), p.wallIntegrity)) >= 1) return defenceWant(ctx, 50);
      return wallGarrisonShort(p) > 0 && p.idlePeasants > 0 && canTrain(p) ? defenceWant(ctx, 50) : 0;
    },
    // params: { levels?: wall levels to raise, 1–3; raise?: true to raise an unmanned wall anyway }
    run: async (ctx, params) => {
      const keep = keepBack(ctx, WALL_SPEND_SHARE);
      const notes: string[] = [];
      // Mended first: a broken wall gives no edge and draws no settlers. Between
      // a war's volleys the mending is playbook 31's to judge.
      if (wallBroken(me(ctx.b)) && !(atWar(ctx.b) && bombardments(ctx).length) && (await mendWalls(ctx))) notes.push("mended the wall");
      // Men before stone: a wall nobody stands on counts for nothing.
      const short = wallGarrisonShort(me(ctx.b));
      if (short > 0) {
        const trained = await muster(ctx, keep, short);
        if (trained.length) notes.push(`to man the wall: ${trained.join(", ")}`);
      }
      const forced = ctx.llmUp && params?.raise === true;
      let raised = 0;
      for (let i = 0; i < Math.max(1, Math.min(3, int(params?.levels, 1))) && !ctx.act.spent; i++) {
        if (!(forced || wallReadyToRaise(ctx, keep)) || !(await raiseWithin(ctx, keep, "walls"))) break;
        raised++;
      }
      if (raised) notes.push(`walls to ${level(me(ctx.b), "walls")}`);
      return notes.length ? did(notes.join("; ")) : NO;
    },
  }),

  play(26, {
    want: (ctx) => {
      const p = me(ctx.b);
      // Nothing can reach the wall under the opening peace or the shield; the economy has the gold.
      if (level(p, "walls") < 1 || untouchable(ctx)) return 0;
      // The parapet is worked by the garrison's own hands. Until the bot can
      // train a soldier, its wood and stone are owed to the trainer first.
      if (!canTrain(p)) return 0;
      const keep = keepBack(ctx, BATTLEMENT_SPEND_SHARE);
      const yard = level(p, "war_foundry") < YARD_FOR_PARAPET && canBuy(ctx, keep, nextCost(ctx, "war_foundry")) >= 1;
      const piece = battlementsShort(p).some((x) => canBuy(ctx, keep, SIEGE_COUNTERS[x.type]) >= 1);
      if (!yard && !piece) return 0;
      // Stores are spent when thrown: restock after an attack. Otherwise as
      // wanted as any defence is now that everybody raids.
      return Math.max(defenceWant(ctx, 40), attacksOnMe(ctx).length > 0 ? 62 : 0);
    },
    // params: { buy?: { springalds: 2, hoardings: 5 }, yardLevel?: raise the Engine Yard to this }
    run: async (ctx, params) => {
      if (level(me(ctx.b), "walls") < 1) return NO;
      const keep = keepBack(ctx, BATTLEMENT_SPEND_SHARE);
      const notes: string[] = [];
      const goal = Math.max(YARD_FOR_PARAPET, Math.min(10, int(params?.yardLevel, 0)));
      if (level(me(ctx.b), "war_foundry") < goal && (await raiseWithin(ctx, keep, "war_foundry"))) {
        notes.push(`Engine Yard to ${level(me(ctx.b), "war_foundry")}`);
      }
      const asked = params?.buy && typeof params.buy === "object" ? (params.buy as Record<string, unknown>) : {};
      const discount = wonderDiscount(clanOf(ctx));
      for (const { type, count } of battlementsShort(me(ctx.b), asked)) {
        if (ctx.act.spent) break;
        const n = Math.min(count, canBuy(ctx, keep, SIEGE_COUNTERS[type]));
        if (n > 0 && (await move(ctx, "buySiegeCounter", { type, count: n }, (p) => buySiegeCounter(p, type, n, discount)))) {
          notes.push(`${n} ${SIEGE_COUNTERS[type].name}`);
        }
      }
      return notes.length ? did(`bought ${notes.join(", ")}`) : NO;
    },
  }),

  play(27, {
    want: (ctx) => (level(me(ctx.b), "walls") >= 1 && anyOrder(ordersToChange(me(ctx.b), standingOrders(ctx))) ? defenceWant(ctx, 40) : 0),
    // params: { sortie?, sally?, catapults?, firePots?: "rams,siege_towers", parapet?: "rocks,…", holdPots? }
    run: async (ctx, params) => {
      const given = await giveOrders(ctx, standingOrders(ctx, ctx.llmUp ? params : {}));
      return given.length ? did(given.join(", ")) : NO;
    },
  }),

  play(28, {
    want: (ctx) => {
      const p = me(ctx.b);
      const keep = keepBack(ctx, SPY_WATCH_SPEND_SHARE);
      const order = watchOrder(ctx);
      const canTrain = scoutsAffordable(ctx, keep) > 0;
      if (order) {
        const lodge = level(p, "rangers_lodge") < 1 && canBuy(ctx, keep, nextCost(ctx, "rangers_lodge")) >= 1;
        const turn = level(p, "rangers_lodge") >= 1 && order !== (p.army.scoutOrder ?? "balanced");
        // Stores gone and nobody caught: the watch is too thin to see who came.
        return lodge || turn || canTrain ? (robbedUnseen(ctx) ? WANT_WATCH_ROBBED : 60) : 0;
      }
      return canTrain ? 35 : 0;
    },
    // params: { order?: one of the scouts' standing orders, lodge?: true to build the Lodge unprovoked }
    run: async (ctx, params) => {
      const keep = keepBack(ctx, SPY_WATCH_SPEND_SHARE);
      const notes: string[] = [];
      const provoked = spiedOn(ctx).length > 0 || (ctx.llmUp && params?.lodge === true);
      if (level(me(ctx.b), "rangers_lodge") < 1 && provoked && (await raiseWithin(ctx, keep, "rangers_lodge"))) notes.push("built the Rangers' Lodge");
      if (level(me(ctx.b), "rangers_lodge") < 1) return notes.length ? did(notes.join("; ")) : NO;

      const n = scoutsAffordable(ctx, keep);
      if (n > 0 && (await trainSpecialists(ctx, "scout", n))) notes.push(`${n} scouts to the watch`);

      const asked = text(params?.order);
      const order = ctx.llmUp && asked in SCOUT_ORDERS ? (asked as ScoutOrder) : watchOrder(ctx);
      if (order && order !== (me(ctx.b).army.scoutOrder ?? "balanced") && (await move(ctx, "setScoutOrder", { order }, (p) => setScoutOrder(p, order)))) {
        notes.push(`scouts to guard: ${SCOUT_ORDERS[order].name}`);
      }
      return notes.length ? did(notes.join("; ")) : NO;
    },
  }),

  play(29, {
    want: (ctx) => {
      if (revengesAgainst(ctx.b) <= 0) return 0;
      const p = me(ctx.b);
      return unsheltered(p) || wallBroken(p) || screenOpen(ctx, BRACE_GOLD_SHARE) ? 80 : 0;
    },
    // params: { rest?: true } — only an LLM may ask for it; see stamina-posture.
    run: async (ctx, params) => {
      if (revengesAgainst(ctx.b) <= 0) return NO;
      const notes: string[] = [];
      let banked = await bankAllGold(ctx);
      for (const r of RESOURCES) banked += await bankAll(ctx, r);
      if (banked > 0) notes.push("sheltered gold and goods");
      if (wallBroken(me(ctx.b)) && (await mendWalls(ctx))) notes.push("mended the wall");
      const hired = await fillScreen(ctx, BRACE_GOLD_SHARE);
      if (hired.length) notes.push(`screen: ${hired.join(", ")}`);
      // No rest by default. The blows that soften a target before a revenge are
      // ones a tired garrison yields to without loss; only the revenge itself
      // must be fought, and whether to meet it rested is a judgement.
      if (ctx.llmUp && params?.rest === true) {
        const gained = await rest(ctx);
        if (gained > 0) notes.push(`rested ${gained} stamina`);
      }
      return notes.length ? did(notes.join("; ")) : NO;
    },
  }),

  play(30, {
    // A judgement, so never wanted on the rules alone; the directives refuse it there as well.
    want: (ctx) => {
      if (!ctx.llmUp) return 0;
      if (ctx.b.empire.onVacation) return 25; // on the menu so the LLM can come home
      return revengesAgainst(ctx.b) === 0 && outmatched(ctx) ? 30 : 0;
    },
    // params: { away?: false to come home; leaderAgreed?: true once the clan's leader has said yes }
    run: async (ctx, params) => {
      if (!ctx.llmUp) return NO;
      if (params?.away === false) {
        if (!ctx.b.empire.onVacation) return NO;
        return (await ctx.act.ok("vacation", { away: false })) ? did("came back from vacation") : NO;
      }
      if (ctx.b.empire.onVacation) return NO;
      // The game would only queue the departure behind the revenge, and a queued
      // departure fires later with nobody judging whether it is still wanted.
      if (revengesAgainst(ctx.b) > 0) {
        ctx.log("vacation: impossible while a revenge is open against us");
        return NO;
      }
      // It leaves the clan a member short, so the leader is asked first.
      if (inClan(ctx.b) && !isLeader(ctx.b) && params?.leaderAgreed !== true) {
        const askedAt = ctx.db.get<number | null>(ctx.bot.botId, LEAVE_ASKED_KEY, null);
        if (askedAt !== null && tick(ctx.b) - askedAt < LEAVE_ASK_EVERY) return NO; // already asked; wait for the answer
        const asked = await ctx.act.ok("chat", { channel: "clan", body: "I am badly outmatched and would step out of the age for a while. Leader, may I go?" });
        if (!asked) return NO;
        ctx.db.set(ctx.bot.botId, LEAVE_ASKED_KEY, tick(ctx.b));
        return did("asked the clan's leader for leave to go on vacation");
      }
      return (await ctx.act.ok("vacation", { away: true })) ? did("stepped out of the age on vacation") : NO;
    },
  }),

  play(31, {
    want: (ctx) => {
      if (!bombardments(ctx).length) return 0;
      const p = me(ctx.b);
      const { sortie, sally, catapults } = standingOrders(ctx);
      return wallBroken(p) || anyOrder(ordersToChange(p, { sortie, sally, catapults })) ? 85 : 0;
    },
    // params: { mendWall?: false to leave the wall down, true to mend whatever it costs; sally?: boolean; rest?: true }
    run: async (ctx, params) => {
      if (!bombardments(ctx).length) return NO;
      const notes: string[] = [];
      const p = me(ctx.b);
      // Mending between volleys costs a fraction of rebuilding, but the next
      // volley may undo it: on the rules, only while it stays cheap.
      if (wallBroken(p) && !(ctx.llmUp && params?.mendWall === false)) {
        const cheap = canBuy(ctx, keepBack(ctx, BOMBARD_MEND_SHARE), repairCost("walls", level(p, "walls"), p.wallIntegrity)) >= 1;
        if ((cheap || (ctx.llmUp && params?.mendWall === true)) && (await mendWalls(ctx))) notes.push("mended the wall between volleys");
      }
      // The gun line: ride out when the besieger's guard is thin. The game
      // opens the gates only if the garrison outweighs his screen.
      const { sortie, sally, catapults } = standingOrders(ctx, ctx.llmUp && typeof params?.sally === "boolean" ? { sortie: params.sally } : {});
      notes.push(...(await giveOrders(ctx, { sortie, sally, catapults })));
      // A garrison under 70 stamina will not sally; resting it for that is the LLM's call.
      if (ctx.llmUp && params?.rest === true) {
        const gained = await rest(ctx);
        if (gained > 0) notes.push(`rested ${gained} stamina to sally`);
      }
      return notes.length ? did(notes.join("; ")) : NO;
    },
  }),
];
