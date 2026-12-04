// MARKET — playbooks 49–52.
//
// Three rules hold in every one of them:
//   · the granary reserve is never sold (the directive refuses it, and the
//     amounts here are worked out to stay well above it);
//   · a caravan is never recalled: a recall loses half the load, so nothing in
//     this file issues `marketCancel`;
//   · the Bazaar and the fence deal in LOOSE gold and goods only, and
//     housekeeping vaults everything at every login, so what is to be traded
//     is taken out of the vault first (`loosen`).

import {
  BLACK_MARKET,
  MARKET_PRICE_MAX,
  MARKET_PRICE_MIN,
  SIEGE_GEAR,
  SIEGE_SALVAGE_VALUE,
  STORAGE_BUILDING,
} from "../../lib/constants";
import {
  bankedRes,
  bankGold,
  bankResource,
  blackMarketBuy,
  blackMarketSell,
  caravanCapacity,
  foodUpkeepPerTurn,
  level,
  mercPrice,
  postOrder,
  productionRates,
  purseGold,
  repairCost,
  sellSiege,
  shelterCapacity,
  wonderDiscount,
  type MarketOrder,
  type Resource,
} from "../../lib/engine";
import type { Ctx } from "../types";
import { ARMS, clockRunning, DAY, foodReserve, gold, goldReserve, me, RESOURCES, revengesAgainst, stock, tick } from "../view";
import { assign, clanOf, move, nextCost, raise, roomToRaise, screenRoom } from "./common";
import { canPay, chestNeed, leavesSavings, nextProducer, savingFor, warChest, type WarChest } from "./economy";
import { garrisonShort } from "./housekeeping";
import { did, int, NO, play, text } from "./kit";

/** The most the bot pays per unit at the Bazaar for something that can wait. */
export const BAZAAR_FAIR_PRICE = 8;
/** Share of its spare gold (above the reserve and the war chest) one login may spend on shortages that can wait. */
export const BUY_GOLD_SHARE = 0.5;
/** A caravan smaller than this is not worth a merchant. */
export const MIN_CARAVAN = 200;
/** Days of eating kept in the granary before any food counts as surplus. */
export const FOOD_KEEP_DAYS = 2;
/** Levels of the next producer whose goods are kept back from sale. */
export const KEEP_BUILDS = 3;
/** Days of the bot's own output of a good kept back from sale. */
export const GOODS_KEEP_DAYS = 1;
/** Gold under the cheapest caravan at the Bazaar that the bot asks. */
export const UNDERCUT = 1;
/** The bot never asks less than this, however low the board has gone. */
export const ASK_FLOOR = 3;
/** The ask when nothing of the kind is listed. */
export const DEFAULT_ASK = 6;
/** The purse must cover this many times the cost before the Market Square is raised. */
export const MARKET_RICH = 3;
/** The most merchants the rules will seat. */
export const MERCHANTS_MAX = 4;
/** Turns of food bought at the fence's price when the realm is starving. */
export const STARVING_FOOD_TURNS = DAY / 2;

export type Kind = "gold" | Resource;
export const KINDS: Kind[] = ["gold", ...RESOURCES];
const GOODS = ["wood", "stone", "ore"] as const;

/** What the bot holds of a kind, loose and sheltered together. */
export const holding = (ctx: Ctx, what: Kind): number => (what === "gold" ? gold(ctx.b) : stock(ctx.b, what));

/** The age is over: nothing is bought or sold. */
const over = (ctx: Ctx): boolean => Boolean(ctx.b.meta.winner);

/**
 * Make sure `amount` of a kind is loose, taking the shortfall out of the vault.
 * Returns whether that much is now loose.
 */
export async function loosen(ctx: Ctx, what: Kind, amount: number): Promise<boolean> {
  const p = me(ctx.b);
  const loose = what === "gold" ? p.gold : p.resources[what];
  const short = Math.ceil(amount - loose);
  if (short <= 0) return true;
  const vaulted = what === "gold" ? p.bankedGold : bankedRes(p)[what];
  if (vaulted < short) return false;
  return what === "gold"
    ? move(ctx, "bank", { amount: -short }, (q) => bankGold(q, -short))
    : move(ctx, "bankRes", { what, amount: -short }, (q) => bankResource(q, what, -short));
}

// ── The war chest (52) ──────────────────────────────────────────────────────

// The chest's record and its two readers (`warChest`, `chestNeed`) live in
// economy.ts, so the economy playbooks can leave the chest alone too.
export { chestNeed, warChest, type WarChest };

function readNeed(v: unknown): Partial<Record<Kind, number>> {
  const out: Partial<Record<Kind, number>> = {};
  if (!v || typeof v !== "object") return out;
  for (const k of KINDS) {
    const n = int((v as Record<string, unknown>)[k]);
    if (n > 0) out[k] = n;
  }
  return out;
}

/**
 * The need the bot knows of, most binding first: what an LLM named, a clan
 * order to deposit, a clan work it has been ordered to build, an operation
 * whose appointment carries a `chest`.
 */
export function knownNeed(ctx: Ctx, params?: Record<string, unknown>): { why: string; need: Partial<Record<Kind, number>> } | null {
  const asked = readNeed(params?.need);
  if (Object.keys(asked).length) return { why: text(params?.why, "a planned operation"), need: asked };

  const clan = ctx.b.clan;
  const open = (clan?.orders ?? [])
    .filter((o) => o.mine && o.myAnswer !== "declined" && o.myAnswer !== "done")
    .sort((a, b) => a.expiresAtTick - b.expiresAtTick);
  for (const o of open) {
    if (o.kind === "deposit" && o.what && KINDS.includes(o.what as Kind) && (o.amount ?? 0) > 0) {
      return { why: `clan order: deposit ${o.amount} ${o.what}`, need: { [o.what]: o.amount } };
    }
    if (o.kind === "build" && clan?.leadership && o.what && o.what in clan.works) {
      // The builder pays what Clan Storage cannot.
      const cost = clan.works[o.what as keyof typeof clan.works].nextCost as { gold: number; each: number } | null;
      if (!cost) continue;
      const need: Partial<Record<Kind, number>> = {};
      for (const k of ["gold", ...GOODS] as const) {
        const short = (k === "gold" ? cost.gold : cost.each) - clan.storage[k].held;
        if (short > 0) need[k] = short;
      }
      if (Object.keys(need).length) return { why: `clan order: build the ${o.what}`, need };
    }
  }
  for (const a of ctx.db.appointments(ctx.bot.botId)) {
    const need = readNeed(a.payload.chest);
    if (Object.keys(need).length) return { why: `operation ${a.kind}`, need };
  }
  return null;
}

const chestShort = (ctx: Ctx, need: Partial<Record<Kind, number>>, what: Kind): number =>
  Math.max(0, (need[what] ?? 0) - holding(ctx, what));
const chestFull = (ctx: Ctx, need: Partial<Record<Kind, number>>): boolean => KINDS.every((k) => chestShort(ctx, need, k) === 0);

// ── Buying (49) ─────────────────────────────────────────────────────────────

/** Gold free to spend at market: above the reserve and what the war chest has claimed. */
export const spareGold = (ctx: Ctx): number => Math.max(0, gold(ctx.b) - goldReserve(ctx.b) - chestNeed(ctx, "gold"));

export interface Shortage {
  resource: Resource;
  amount: number;
  /** It cannot wait for a fair price or a caravan. */
  urgent: boolean;
  why: string;
}

/**
 * Goods the bot's next purchases lack. Mending a broken wall cannot wait when
 * the victory clock is running or a revenge is open against the bot; the next
 * producer level can. (Food is housekeeping's, playbook 1.)
 */
export function shortages(ctx: Ctx): Shortage[] {
  const p = me(ctx.b);
  const out = new Map<Resource, Shortage>();
  const add = (cost: { wood?: number; stone?: number; ore?: number }, urgent: boolean, why: string) => {
    for (const r of GOODS) {
      const amount = Math.ceil((cost[r] ?? 0) - stock(ctx.b, r));
      if (amount <= 0) continue;
      const had = out.get(r);
      if (!had || amount > had.amount || (urgent && !had.urgent)) {
        out.set(r, { resource: r, amount: Math.max(amount, had?.amount ?? 0), urgent: urgent || Boolean(had?.urgent), why });
      }
    }
  };
  if (level(p, "walls") > 0 && p.wallIntegrity < 1) {
    add(repairCost("walls", level(p, "walls"), p.wallIntegrity), clockRunning(ctx.b) || revengesAgainst(ctx.b) > 0, "mending the wall");
  }
  const id = nextProducer(ctx);
  if (id) add(nextCost(ctx, id), false, `the next ${id}`);
  return [...out.values()];
}

/** Is the Bazaar selling this at a price worth paying for something that can wait? */
const fairAtBazaar = (ctx: Ctx, r: Resource): boolean => {
  const board = ctx.b.market.board[r];
  return board.price !== null && board.supply > 0 && board.price <= BAZAAR_FAIR_PRICE;
};

/**
 * Buy from the Bazaar with at most `budget` gold. The Bazaar fills the
 * cheapest caravans first and takes only loose gold, so the budget is what is
 * made loose. Returns how much arrived.
 */
export async function bazaarBuy(ctx: Ctx, r: Resource, amount: number, budget: number): Promise<number> {
  const board = ctx.b.market.board[r];
  if (board.price === null || board.supply <= 0) return 0;
  const n = Math.min(Math.floor(amount), board.supply, Math.floor(budget / board.price));
  if (n <= 0) return 0;
  // No more than the budget is left loose, so a dearer caravan further down
  // the book cannot take more than was meant.
  const p = me(ctx.b);
  const pay = n * board.price;
  if (p.gold > pay) {
    const back = Math.floor(p.gold - pay);
    if (back > 0) await move(ctx, "bank", { amount: back }, (q) => bankGold(q, back)); // refused when the vault is full; the buy still goes ahead
  } else if (!(await loosen(ctx, "gold", pay))) return 0;
  const before = stock(ctx.b, r);
  if (!(await ctx.act.ok("marketBuy", { resource: r, amount: n }))) return 0;
  await ctx.refresh(); // the order book belongs to the world
  return Math.max(0, stock(ctx.b, r) - before);
}

/** Buy from the fence: instant, unlimited, and the worst price in the game. */
async function fenceBuy(ctx: Ctx, r: Resource, amount: number, budget: number): Promise<number> {
  const n = Math.min(Math.floor(amount), Math.floor(budget / BLACK_MARKET.BUY_PRICE));
  if (n <= 0) return 0;
  return (await move(ctx, "blackMarketBuy", { resource: r, amount: n }, (q) => blackMarketBuy(q, r, n))) ? n : 0;
}

// ── Selling (50) ────────────────────────────────────────────────────────────

/** How much of a good stays home: never for sale. */
export function keepBack(ctx: Ctx, r: Resource): number {
  const p = me(ctx.b);
  if (r === "food") {
    return Math.max(foodReserve(ctx.b) * 2, Math.ceil(foodUpkeepPerTurn(p) * DAY * FOOD_KEEP_DAYS)) + chestNeed(ctx, "food");
  }
  const id = nextProducer(ctx);
  const builds = id ? ((nextCost(ctx, id) as unknown as Record<string, number>)[r] ?? 0) * KEEP_BUILDS : 0;
  const output = Math.ceil((productionRates(p)[r] ?? 0) * DAY * GOODS_KEEP_DAYS);
  const mend = level(p, "walls") > 0 && p.wallIntegrity < 1 ? (repairCost("walls", level(p, "walls"), p.wallIntegrity) as unknown as Record<string, number>)[r] ?? 0 : 0;
  // Kept for building, but never more than the store can shelter: what does
  // not fit under a roof is kept for whoever raids next, not for the bot.
  const forBuilding = Math.min(Math.max(builds, output), shelterCapacity(p, STORAGE_BUILDING[r]));
  // What is being saved for the first Drill Yard is not surplus either.
  return forBuilding + mend + chestNeed(ctx, r) + (savingFor(ctx)?.[r] ?? 0);
}

export const surplus = (ctx: Ctx, r: Resource): number => Math.max(0, Math.floor(stock(ctx.b, r) - keepBack(ctx, r)));

/** Caravans of the bot's still carrying goods; each ties up one merchant. */
const onTheRoad = (ctx: Ctx): number => ctx.b.market.myCaravans.filter((c) => c.remaining > 0).length;

/** The price that sells: just under the cheapest caravan at the Bazaar. */
export function askFor(ctx: Ctx, r: Resource): number {
  const board = ctx.b.market.board[r].price;
  const ask = board === null ? DEFAULT_ASK : board - UNDERCUT;
  return Math.max(MARKET_PRICE_MIN, ASK_FLOOR, Math.min(MARKET_PRICE_MAX, Math.floor(ask)));
}

const richFor = (ctx: Ctx, id: "market_square"): boolean => {
  const cost = nextCost(ctx, id);
  // Never out of what is being saved for the first Drill Yard.
  return leavesSavings(ctx, cost) && canPay(me(ctx.b), { gold: cost.gold * MARKET_RICH, wood: cost.wood * MARKET_RICH, stone: cost.stone * MARKET_RICH, ore: cost.ore * MARKET_RICH });
};

// ── Emergencies (51) ────────────────────────────────────────────────────────

/** What re-hiring the whole sellsword screen would cost now. */
function screenCost(ctx: Ctx): number {
  const p = me(ctx.b);
  const discount = wonderDiscount(clanOf(ctx));
  return ARMS.reduce((sum, arm) => sum + screenRoom(ctx, arm) * mercPrice(p, arm, "light", discount), 0);
}

/**
 * Gold the bot is short of in a real emergency, or 0. Two things count:
 *   · a revenge is open against it and it cannot pay to re-hire its screen
 *     and mend its wall before the blow lands;
 *   · it is starving and cannot pay the fence for half a day of food.
 * Nothing else is an emergency: the fence pays one gold a unit.
 */
export function emergencyGold(ctx: Ctx): number {
  const p = me(ctx.b);
  let need = 0;
  if (revengesAgainst(ctx.b) > 0) {
    need += screenCost(ctx);
    if (level(p, "walls") > 0 && p.wallIntegrity < 1) need += repairCost("walls", level(p, "walls"), p.wallIntegrity).gold;
  }
  if (p.starving) {
    const food = Math.ceil(foodUpkeepPerTurn(p) * STARVING_FOOD_TURNS) - stock(ctx.b, "food");
    if (food > 0) need += food * BLACK_MARKET.BUY_PRICE;
  }
  return Math.max(0, Math.ceil(need - purseGold(p)));
}

/** Goods the fence may have in an emergency: not the wall's mending, not the granary's keep. */
function fenceable(ctx: Ctx, r: Resource): number {
  const p = me(ctx.b);
  if (r === "food") return p.starving ? 0 : surplus(ctx, "food");
  const mend = level(p, "walls") > 0 && p.wallIntegrity < 1 ? (repairCost("walls", level(p, "walls"), p.wallIntegrity) as unknown as Record<string, number>)[r] ?? 0 : 0;
  return Math.max(0, Math.floor(stock(ctx.b, r) - mend));
}

/**
 * Sell goods to the fence: instant, unlimited, and one gold a unit. Takes the
 * goods out of the vault if they are not loose. Returns how many went. The
 * directive still refuses any sale that would cut into the granary reserve.
 */
export async function fenceSell(ctx: Ctx, r: Resource, amount: number): Promise<number> {
  const n = Math.floor(amount);
  if (n <= 0 || !(await loosen(ctx, r, n))) return 0;
  return (await move(ctx, "blackMarketSell", { resource: r, amount: n }, (q) => ({ player: blackMarketSell(q, r, n).player }))) ? n : 0;
}

/** Whole siege engines that could be broken up. The siege train scores nothing; the Battlements are left standing. */
function sellableEngines(ctx: Ctx): { type: keyof typeof SIEGE_GEAR; count: number; each: number }[] {
  const a = me(ctx.b).army;
  return (Object.keys(SIEGE_GEAR) as (keyof typeof SIEGE_GEAR)[])
    .filter((t) => (a.siegeGear[t] ?? 0) > 0 && (a.siegeGearIntegrity[t] ?? 1) >= 1)
    .map((t) => ({ type: t, count: a.siegeGear[t], each: Math.round(SIEGE_GEAR[t].gold * SIEGE_SALVAGE_VALUE) }))
    .filter((e) => e.each > 0);
}

export const market = [
  play(49, {
    want: (ctx) => {
      if (over(ctx)) return 0;
      const short = shortages(ctx);
      if (short.some((s) => s.urgent) && gold(ctx.b) >= BLACK_MARKET.BUY_PRICE) return 75;
      return spareGold(ctx) > 0 && short.some((s) => fairAtBazaar(ctx, s.resource)) ? 45 : 0;
    },
    run: async (ctx, params) => {
      if (over(ctx)) return NO;
      // An LLM may name the purchase; otherwise it is whatever is short.
      const named = text(params?.resource) as Resource;
      const list: Shortage[] = RESOURCES.includes(named) && int(params?.amount) > 0
        ? [{ resource: named, amount: int(params?.amount), urgent: params?.urgent === true, why: "as asked" }]
        : shortages(ctx);
      const bought: string[] = [];
      let patient = Math.floor(spareGold(ctx) * BUY_GOLD_SHARE);
      for (const s of list) {
        if (ctx.act.spent) break;
        if (s.urgent) {
          // It cannot wait: the Bazaar at whatever it asks, then the fence for the rest.
          let got = await bazaarBuy(ctx, s.resource, s.amount, gold(ctx.b));
          if (got < s.amount) got += await fenceBuy(ctx, s.resource, s.amount - got, gold(ctx.b));
          if (got > 0) bought.push(`${got} ${s.resource} for ${s.why}`);
        } else if (fairAtBazaar(ctx, s.resource)) {
          const before = gold(ctx.b);
          const got = await bazaarBuy(ctx, s.resource, s.amount, patient);
          patient -= Math.max(0, before - gold(ctx.b));
          if (got > 0) bought.push(`${got} ${s.resource} for ${s.why}`);
        }
      }
      return bought.length ? did(`bought ${bought.join(", ")}`) : NO;
    },
  }),

  play(50, {
    want: (ctx) => {
      // While the clock runs every good is worth more as score than as gold.
      if (over(ctx) || clockRunning(ctx.b)) return 0;
      if (!RESOURCES.some((r) => surplus(ctx, r) >= MIN_CARAVAN)) return 0;
      const p = me(ctx.b);
      if (level(p, "market_square") >= 1) {
        if (p.workers.merchants - onTheRoad(ctx) >= 1) return 40;
        return p.workers.merchants < MERCHANTS_MAX && p.idlePeasants - garrisonShort(ctx) > 0 ? 35 : 0;
      }
      return richFor(ctx, "market_square") ? 35 : 0;
    },
    run: async (ctx, params) => {
      if (over(ctx)) return NO;
      const notes: string[] = [];
      if (level(me(ctx.b), "market_square") < 1) {
        if (!richFor(ctx, "market_square") || (await raise(ctx, "market_square")) === 0) return NO;
        notes.push("founded the Market Square");
      }

      // One merchant rides with each caravan.
      let riding = onTheRoad(ctx);
      const free = () => me(ctx.b).workers.merchants - riding;
      const seat = async (): Promise<boolean> =>
        me(ctx.b).workers.merchants < MERCHANTS_MAX && me(ctx.b).idlePeasants - garrisonShort(ctx) > 0 && (await assign(ctx, "merchants", 1));

      const named = text(params?.resource) as Resource;
      const goods = (RESOURCES.includes(named) ? [named] : [...RESOURCES]).sort((a, b) => surplus(ctx, b) - surplus(ctx, a));
      let left = 0; // surplus no caravan could carry this login
      for (const r of goods) {
        let spare = surplus(ctx, r);
        if (r === named && int(params?.amount) > 0) spare = Math.min(spare, int(params?.amount));
        while (spare >= MIN_CARAVAN && !ctx.act.spent) {
          if (free() < 1 && !(await seat())) break;
          const amount = Math.min(spare, caravanCapacity(me(ctx.b)));
          if (amount < MIN_CARAVAN) break;
          const asked = int(params?.price);
          const price = r === named && asked >= MARKET_PRICE_MIN && asked <= MARKET_PRICE_MAX ? asked : askFor(ctx, r);
          if (!(await loosen(ctx, r, amount))) break;
          // The game counts free merchants off the order book; the bot's own
          // caravans are all of it that matters here.
          const book = Array.from({ length: riding }, () => ({ sellerId: me(ctx.b).id, remaining: 1 }) as MarketOrder);
          const sent = await move(ctx, "marketPost", { resource: r, amount, price }, (q) => ({
            player: postOrder(q, book, r, amount, price, "local", tick(ctx.b)).seller,
          }));
          if (!sent) break;
          riding++;
          spare -= amount;
          notes.push(`${amount} ${r} at ${price}`);
        }
        left += Math.max(0, spare);
      }

      // More to sell than the wagons hold: a bigger Market Square carries more, faster.
      if (left >= MIN_CARAVAN && roomToRaise(ctx, "market_square") > 0 && richFor(ctx, "market_square") && (await raise(ctx, "market_square")) > 0) {
        notes.push(`Market Square to ${level(me(ctx.b), "market_square")}`);
      }
      return notes.length ? did(`caravans out: ${notes.join(", ")}`) : NO;
    },
  }),

  play(51, {
    want: (ctx) => {
      if (over(ctx) || emergencyGold(ctx) <= 0) return 0;
      return [...GOODS, "food" as const].some((r) => fenceable(ctx, r) > 0) || sellableEngines(ctx).length > 0 ? 85 : 0;
    },
    run: async (ctx, params) => {
      if (over(ctx)) return NO;
      // An LLM may name the sum; the rules raise only what the emergency needs.
      let need = ctx.llmUp && int(params?.gold) > 0 ? int(params?.gold) : emergencyGold(ctx);
      if (need <= 0) return NO;
      const notes: string[] = [];

      // Goods to the fence first: they come back with the next harvest.
      for (const r of [...GOODS, "food" as const]) {
        if (need <= 0 || ctx.act.spent) break;
        const amount = Math.min(fenceable(ctx, r), Math.ceil(need / BLACK_MARKET.SELL_PRICE));
        if ((await fenceSell(ctx, r, amount)) > 0) {
          need -= amount * BLACK_MARKET.SELL_PRICE;
          notes.push(`fenced ${amount} ${r}`);
        }
      }
      // Then the siege train, dearest engine last: it scores nothing, but it is what the next operation rides on.
      for (const e of sellableEngines(ctx).sort((a, b) => a.each - b.each)) {
        if (need <= 0 || ctx.act.spent) break;
        const count = Math.min(e.count, Math.ceil(need / e.each));
        if (await move(ctx, "sellSiege", { type: e.type, count }, (q) => sellSiege(q, e.type, count))) {
          need -= count * e.each;
          notes.push(`broke up ${count} ${e.type}`);
        }
      }
      return notes.length ? did(`emergency gold: ${notes.join(", ")}${need > 0 ? `; still ${need} short` : ""}`) : NO;
    },
  }),

  play(52, {
    want: (ctx) => {
      if (over(ctx)) return 0;
      const known = knownNeed(ctx);
      const chest = warChest(ctx);
      if (!known) return chest ? 30 : 0; // the need is gone: close the chest
      return !chest || chest.why !== known.why || !chestFull(ctx, known.need) ? 50 : 0;
    },
    run: async (ctx, params) => {
      if (over(ctx)) return NO;
      const known = knownNeed(ctx, params);
      const chest = warChest(ctx);
      if (!known) {
        if (!chest) return NO;
        ctx.db.set(ctx.bot.botId, "warChest", null);
        return did(`war chest closed (${chest.why})`);
      }
      const notes: string[] = [];
      if (!chest || chest.why !== known.why) notes.push(`saving for ${known.why}`);
      ctx.db.set(ctx.bot.botId, "warChest", {
        why: known.why,
        need: known.need,
        sinceTick: chest && chest.why === known.why ? chest.sinceTick : tick(ctx.b),
      } satisfies WarChest);

      // Goods the chest lacks are bought at a fair price with gold it has not claimed.
      for (const r of RESOURCES) {
        if (ctx.act.spent) break;
        const short = chestShort(ctx, known.need, r);
        if (short <= 0 || !fairAtBazaar(ctx, r)) continue;
        const got = await bazaarBuy(ctx, r, short, spareGold(ctx));
        if (got > 0) notes.push(`bought ${got} ${r}`);
      }
      if (notes.length && chestFull(ctx, known.need)) notes.push("the chest is full");
      return notes.length ? did(notes.join("; ")) : NO;
    },
  }),
];
