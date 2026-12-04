// ECONOMY — playbooks 11–17.

import { MAX_FIELD_LEVEL, RESEARCH_FIELDS } from "../../lib/constants/research";
import { BLACK_MARKET, HOUSING_PER_HEARTHSTEAD, STORAGE_BUILDING, TRAINING_COSTS, WORKER_FOOD_PER_TURN } from "../../lib/constants";
import type { BuildingId } from "../../lib/constants";
import {
  bankedRes,
  buildingCost,
  foodUpkeepPerTurn,
  growthBreakdown,
  level,
  productionRates,
  purseGold,
  researchLevel,
  shelterCapacity,
  taxIncomePerTurn,
  wallManning,
  type Player,
  type Resource,
} from "../../lib/engine";
import type { Ctx } from "../types";
import { DAY, gold, goldReserve, guard, me, people, RESOURCES, settlersPerDay, stock } from "../view";
import { assign, buy, mendBuilding, mendWalls, nextCost, raise, research, roomToRaise, tax, train } from "./common";
import { armyShort, garrisonShort } from "./housekeeping";
import { did, group, int, NO, steps, text, want } from "./kit";

// ── Thresholds. All placeholders for the owner to tune. ─────────────────────

/** Producers are raised this far before the bot starts saving for a Drill Yard. */
export const PRODUCERS_BEFORE_TRAINER = 2;
/** Most of the bot's gold that may go to the Bazaar or the fence for the wood and stone a first Drill Yard still lacks. */
export const TRAINER_GOLD_SHARE = 0.6;
/** Food grown is kept this far above food eaten once the granary is stocked. */
export const FOOD_MARGIN = 1.25;
/** Food grown is kept this far above food eaten while the granary is still filling. */
export const FOOD_MARGIN_FILLING = 1.5;
/** Days of eating the granary must hold before it counts as stocked and the farms need only keep pace. */
export const GRANARY_STOCK_DAYS = 2;
/** Farmers are moved off the land only when food grown is this far past the margin in force: 1.5 times food eaten with a stocked granary, 1.8 times while it fills. */
export const OVERFARMED_SLACK = 1.2;
/** Fewer surplus farmers than this are not worth the orders to move them. */
export const MIN_FARMERS_MOVED = 5;
/** Every standing wood, stone and ore producer gets at least this share of the hands sent to goods, so no good runs dry between shopping lists. */
export const TRADE_FLOOR_SHARE = 0.1;
/** Scholars the Collegium is given, as a share of the civilians, while some good is still short. */
export const SCHOLAR_SHARE = 0.1;
/** The same once the bot holds every good its next purchases need: spare hands study instead of piling up goods. */
export const SCHOLAR_SHARE_RICH = 0.3;
/** The garrison is trained to this share of the civilians: the 30% that draws the most settlers, with room for a day's arrivals. */
export const GARRISON_SETTLER_SHARE = 0.35;
/** The wall is raised for settlers only while the present one is at least this well manned; unmanned stone draws nobody. */
export const WALL_MANNED_TO_RAISE = 0.5;
/** A store or the Counting House is raised when what it would newly shelter is at least this share of what the level costs. */
export const STORE_WORTH_RATIO = 0.5;
/** A store is looked at once what lies outside it passes this share of what it shelters. */
export const STORE_LOOSE_SHARE = 0.25;
/** What lies outside a store is small when it is no more than this many hours of the bot's own income of that kind. */
export const EXPOSED_HOURS = 3;
/** …and never counted as too much below this many units: a new realm earns a few hundred a turn. */
export const EXPOSED_FLOOR = 2000;
/** The tax when goods pile up outside the stores for want of gold to spend them with. */
export const TAX_FOR_GOLD = 0.7;
/** The tax when gold piles up outside the vault for want of goods. */
export const TAX_FOR_GOODS = 0.3;
/** The tax while the first Drill Yard is being saved for and its gold is already in hand: every hand makes wood and stone. */
export const TAX_FOR_TRAINER = 0.1;
/** The yard's gold must be covered this many times before the tax is dropped for it. */
export const TRAINER_GOLD_COVER = 1.5;

const PRODUCERS: { id: BuildingId; role: string; makes: Resource }[] = [
  { id: "grange", role: "farmers", makes: "food" },
  { id: "sawyers_mill", role: "lumberjacks", makes: "wood" },
  { id: "masons_quarry", role: "quarrymen", makes: "stone" },
  { id: "deepvein_mine", role: "miners", makes: "ore" },
];

/**
 * Can the bot pay this and still hold what it is saving for the first Drill
 * Yard? Every playbook that asks here leaves those savings alone.
 */
const canPay = (p: Player, cost: { gold?: number; wood?: number; stone?: number; ore?: number }): boolean => {
  const save = savingOf(p);
  return (
    purseGold(p) >= (cost.gold ?? 0) + (save?.gold ?? 0) &&
    (["wood", "stone", "ore"] as const).every((r) => p.resources[r] + bankedRes(p)[r] >= (cost[r] ?? 0) + (save?.[r] ?? 0))
  );
};

type Bill = { gold?: number; wood?: number; stone?: number; ore?: number };
const GOODS = ["wood", "stone", "ore"] as const;
type Good = (typeof GOODS)[number];

/**
 * What the bot is saving for, if anything. Without a Drill Yard nothing can be
 * trained: the garrison's share of the settlers is lost from the first dawn
 * the 20 founding footmen fall under a fifth of the civilians, and past 500
 * people an untrained realm loses its peasants. But the yard costs more wood
 * and stone than the producers leave lying about. So once the producers stand
 * at a working level, everything else that takes wood or stone waits until
 * the yard is paid for.
 */
export function savingOf(p: Player): { wood: number; stone: number; ore: number; gold: number } | null {
  if (level(p, "drill_yard") >= 1) return null;
  if (PRODUCERS.some((x) => level(p, x.id) < PRODUCERS_BEFORE_TRAINER)) return null;
  const c = buildingCost("drill_yard", 1);
  return { gold: c.gold ?? 0, wood: c.wood ?? 0, stone: c.stone ?? 0, ore: c.ore ?? 0 };
}
export const savingFor = (ctx: Ctx) => savingOf(me(ctx.b));

export interface WarChest {
  /** What it is for, in one line. */
  why: string;
  /** How much of each kind must be in hand. */
  need: Partial<Record<Kind, number>>;
  sinceTick: number;
}

/** The target the bot is saving toward (playbook 52, in market.ts), or null. Kept in the kv store. */
export const warChest = (ctx: Ctx): WarChest | null => ctx.db.get<WarChest | null>(ctx.bot.botId, "warChest", null);

/** How much of a kind the war chest has claimed. Other playbooks leave this much alone. */
export const chestNeed = (ctx: Ctx, what: Kind): number => Math.max(0, warChest(ctx)?.need[what] ?? 0);

/** Can the bot pay for `cost` and still hold what it is saving: the first Drill Yard and the war chest? */
export function leavesSavings(ctx: Ctx, cost: Bill): boolean {
  const p = me(ctx.b);
  const save = savingOf(p);
  return (["gold", ...GOODS] as const).every((k) => {
    const held = k === "gold" ? purseGold(p) : p.resources[k] + bankedRes(p)[k];
    return held >= (cost[k] ?? 0) + (save?.[k] ?? 0) + chestNeed(ctx, k);
  });
}

/** Purchases tried before giving up on reaching a stock: the Bazaar's cheapest caravans, then the fence. */
const BUY_TRIES = 4;

/**
 * Buy a good until the bot holds `target` of it. One purchase takes only what
 * the Bazaar's cheapest caravans carry, so it is asked again until the stock
 * is there; with the Bazaar empty the fence sells the rest. Returns whether
 * the stock was reached.
 */
export async function buyUpTo(ctx: Ctx, r: Resource, target: number): Promise<boolean> {
  for (let i = 0; i < BUY_TRIES && !ctx.act.spent; i++) {
    const lack = Math.ceil(target - stock(ctx.b, r));
    if (lack <= 0) return true;
    if (!(await buy(ctx, r, lack))) return false;
    await ctx.refresh(); // the market belongs to the world: the local record did not see the purchase
  }
  return stock(ctx.b, r) >= target;
}

/**
 * Build the Drill Yard the bot is saving for, buying whatever wood and stone
 * it still lacks. A new empire holds far more gold than goods (the Collegium's
 * endowment), and that gold lies outside the vault doing nothing while the
 * founding garrison thins. The purchase is made only when it finishes the
 * yard: within TRAINER_GOLD_SHARE of the gold, and leaving the yard's own
 * price and the gold reserve.
 */
export async function fundTrainer(ctx: Ctx): Promise<string | null> {
  const save = savingFor(ctx);
  if (!save) return null;
  const short = GOODS.map((r) => ({ r, n: Math.ceil(save[r] - stock(ctx.b, r)) })).filter((x) => x.n > 0);
  const bill = short.reduce((sum, x) => sum + x.n, 0) * BLACK_MARKET.BUY_PRICE;
  if (bill > gold(ctx.b) * TRAINER_GOLD_SHARE || gold(ctx.b) - bill < save.gold + goldReserve(ctx.b)) return null;
  for (const x of short) if (!(await buyUpTo(ctx, x.r, save[x.r]))) return null;
  if ((await raise(ctx, "drill_yard")) === 0) return null;
  return short.length ? `bought ${short.map((x) => `${x.n} ${x.r}`).join(" and ")} and raised the Drill Yard` : "raised the Drill Yard";
}

/** The producer that would be raised next: the lowest, food first on a tie. */
function nextProducer(ctx: Ctx): BuildingId | null {
  const open = PRODUCERS.filter((x) => roomToRaise(ctx, x.id) > 0);
  if (!open.length) return null;
  return open.sort((a, b) => level(me(ctx.b), a.id) - level(me(ctx.b), b.id))[0].id;
}

// ── What lies outside the stores ────────────────────────────────────────────

export type Kind = "gold" | Resource;
const storeOf = (kind: Kind): BuildingId => (kind === "gold" ? "counting_house" : STORAGE_BUILDING[kind]);

/** What would still lie outside a store once everything that fits is put in it. Only this can be looted. */
export function exposed(p: Player, kind: Kind): number {
  const loose = kind === "gold" ? p.gold : p.resources[kind];
  const sheltered = kind === "gold" ? p.bankedGold : bankedRes(p)[kind];
  const room = Math.max(0, shelterCapacity(p, storeOf(kind)) - sheltered);
  return Math.max(0, Math.floor(loose - room));
}

/** What the bot earns of a kind in a turn: taxes for gold, the producers' output for goods. */
export const incomePerTurn = (p: Player, kind: Kind): number => (kind === "gold" ? taxIncomePerTurn(p) : (productionRates(p)[kind] ?? 0));

/** The amount of a kind that may lie outside without the bot minding: a few hours of its own income. */
export const allowance = (p: Player, kind: Kind): number => Math.max(EXPOSED_FLOOR, Math.ceil(incomePerTurn(p, kind) * (DAY / 24) * EXPOSED_HOURS));

/** How far what lies outside a store is past the allowance. Zero means it is small enough. */
export const excess = (p: Player, kind: Kind): number => Math.max(0, exposed(p, kind) - allowance(p, kind));

/**
 * The tax the rules would set. Taxes trade goods for gold, so the dial is
 * first turned against whichever is piling up outside the stores while the
 * other is not; otherwise toward what the next producer level is short of.
 */
function taxTarget(ctx: Ctx): number {
  const p = me(ctx.b);
  const save = savingFor(ctx);
  if (save && purseGold(p) >= save.gold * TRAINER_GOLD_COVER) return TAX_FOR_TRAINER;
  const goodsOut = GOODS.some((r) => excess(p, r) > 0);
  const goldOut = excess(p, "gold") > 0;
  if (goodsOut && !goldOut) return TAX_FOR_GOLD;
  if (goldOut && !goodsOut) return TAX_FOR_GOODS;
  const id = nextProducer(ctx);
  if (!id) return p.taxRate;
  const cost = nextCost(ctx, id);
  const goldRich = purseGold(p) > (cost.gold ?? 0) * 4;
  const goodsRich = GOODS.every((r) => stock(ctx.b, r) > (cost[r] ?? 0) * 3);
  return goldRich && !goodsRich ? TAX_FOR_GOODS : goodsRich && !goldRich ? TAX_FOR_GOLD : 0.5;
}

/** What one more worker in a trade would make a turn, by the game's own sum. */
function perWorker(p: Player, x: { role: string; makes: Resource }): number {
  const hundred = { ...p, workers: { ...p.workers, [x.role]: 100 } } as Player;
  return (productionRates(hundred)[x.makes] ?? 0) / 100;
}

/**
 * Wood, stone and ore the bot's next purchases take: the Drill Yard it is
 * saving for, the next producer level, the next wall level, arms for the
 * peasants it has yet to train, and beds for a day's settlers.
 */
export function shoppingList(ctx: Ctx): Record<Good, number> {
  const p = me(ctx.b);
  const out: Record<Good, number> = { wood: 0, stone: 0, ore: 0 };
  const add = (cost: Bill, times = 1) => {
    for (const r of GOODS) out[r] += (cost[r] ?? 0) * times;
  };
  const save = savingFor(ctx);
  if (save) add(save);
  const id = nextProducer(ctx);
  if (id) add(nextCost(ctx, id));
  if (roomToRaise(ctx, "walls") > 0) add(nextCost(ctx, "walls"));
  add(TRAINING_COSTS.footman, armyShort(p));
  add(buildingCost("hearthstead", level(p, "hearthstead") + 1), Math.ceil(settlersPerDay(ctx.b) / HOUSING_PER_HEARTHSTEAD));
  return out;
}

/** How far the bot is short of each good on its shopping list. All zero when it holds the lot. */
export function goodsShort(ctx: Ctx): Record<Good, number> {
  const need = shoppingList(ctx);
  return { wood: Math.max(0, need.wood - stock(ctx.b, "wood")), stone: Math.max(0, need.stone - stock(ctx.b, "stone")), ore: Math.max(0, need.ore - stock(ctx.b, "ore")) };
}

/** Farmers it takes to grow `margin` times what the realm eats, with `more` peasants newly set to work. */
function farmersNeeded(ctx: Ctx, margin: number, more = 0): number {
  const p = me(ctx.b);
  const each = perWorker(p, PRODUCERS[0]);
  if (each <= 0) return 0;
  // Every worker eats more than an idle peasant; count the ones about to start.
  const eaten = foodUpkeepPerTurn(p) + more * WORKER_FOOD_PER_TURN;
  return Math.ceil((eaten * margin) / each);
}

/** The granary holds enough days of eating that the farms need only keep pace. */
const granaryStocked = (ctx: Ctx): boolean => stock(ctx.b, "food") >= foodUpkeepPerTurn(me(ctx.b)) * DAY * GRANARY_STOCK_DAYS;

/** How far food grown must stay above food eaten: FOOD_MARGIN with a stocked granary, more while it fills. */
const foodMargin = (ctx: Ctx): number => (granaryStocked(ctx) ? FOOD_MARGIN : FOOD_MARGIN_FILLING);

/**
 * Farmers the realm does not need: those beyond what grows the margin in
 * force, once food grown is well past it. With the granary stocked (more than
 * GRANARY_STOCK_DAYS of eating) the farms need only keep pace; while it fills
 * they must grow twice what is eaten, and only farmers beyond that are spare.
 */
export function surplusFarmers(ctx: Ctx): number {
  const p = me(ctx.b);
  const grown = productionRates(p).food ?? 0;
  const margin = foodMargin(ctx);
  if (p.starving || grown < foodUpkeepPerTurn(p) * margin * OVERFARMED_SLACK) return 0;
  const spare = p.workers.farmers - farmersNeeded(ctx, margin);
  return spare >= MIN_FARMERS_MOVED ? spare : 0;
}

async function allocate(ctx: Ctx): Promise<string | null> {
  const placed: string[] = [];
  // Farmers the realm does not need come off the land first, and are placed with the rest.
  const spare = surplusFarmers(ctx);
  if (spare > 0 && (await assign(ctx, "farmers", -spare))) placed.push(`${spare} farmers off the land`);

  // Keep back the men the garrison line will need.
  let idle = me(ctx.b).idlePeasants - garrisonShort(ctx);
  if (idle <= 0) return placed.length ? `set to work: ${placed.join(", ")}` : null;
  const put = async (role: string, n: number) => {
    const count = Math.min(Math.floor(n), idle, me(ctx.b).idlePeasants);
    if (count > 0 && (await assign(ctx, role, count))) {
      placed.push(`${count} ${role}`);
      idle -= count;
    }
  };

  // Food first: enough farmers to feed the realm with margin, and no more.
  if (level(me(ctx.b), "grange") >= 1) {
    await put("farmers", farmersNeeded(ctx, foodMargin(ctx), idle) - me(ctx.b).workers.farmers);
  }
  // Scholars once there is a Collegium: a tenth, or far more when no good is short.
  const short = goodsShort(ctx);
  const anyShort = GOODS.some((r) => short[r] > 0);
  if (idle > 0 && level(me(ctx.b), "collegium") >= 1) {
    const share = anyShort ? SCHOLAR_SHARE : SCHOLAR_SHARE_RICH;
    await put("researchers", Math.ceil(people(ctx.b) * share) - me(ctx.b).workers.researchers);
  }
  // The rest to goods, by how many workers each shortage would take to fill.
  const makers = PRODUCERS.filter((x) => x.makes !== "food" && level(me(ctx.b), x.id) >= 1);
  const list = shoppingList(ctx);
  const raw = (x: (typeof PRODUCERS)[number]) => (anyShort ? short[x.makes as Good] : Math.max(1, list[x.makes as Good])) / Math.max(0.01, perWorker(me(ctx.b), x));
  const sum = makers.reduce((n, x) => n + raw(x), 0);
  // No trade is left without hands: the list names only the next purchases.
  const weigh = (x: (typeof PRODUCERS)[number]) => Math.max(raw(x), sum * TRADE_FLOOR_SHARE);
  const total = makers.reduce((n, x) => n + weigh(x), 0);
  const hands = idle;
  for (const x of [...makers].sort((a, b) => weigh(b) - weigh(a))) {
    if (idle <= 0) break;
    await put(x.role, total > 0 ? Math.max(1, Math.round((hands * weigh(x)) / total)) : hands / makers.length);
  }
  // Rounding, or no goods producer yet: the most wanted trade takes whoever is left.
  if (idle > 0 && makers.length) await put([...makers].sort((a, b) => weigh(b) - weigh(a))[0].role, idle);
  if (idle > 0 && level(me(ctx.b), "grange") >= 1) await put("farmers", idle);
  return placed.length ? `set to work: ${placed.join(", ")}` : null;
}

/**
 * Is the next level of a store (or the Counting House, for gold) worth its
 * price? It is when what lies outside it has passed STORE_LOOSE_SHARE of what
 * it shelters, and the level would newly shelter at least STORE_WORTH_RATIO of
 * what it costs, unit for unit. The price itself comes out of the loose pile,
 * which is why a level that shelters less than it costs can still be worth it.
 */
export function storeWorthRaising(ctx: Ctx, kind: "gold" | Resource): boolean {
  const p = me(ctx.b);
  const id = kind === "gold" ? "counting_house" : STORAGE_BUILDING[kind];
  if (roomToRaise(ctx, id) <= 0) return false;
  const cost = nextCost(ctx, id);
  if (!canPay(p, cost) || !leavesSavings(ctx, cost)) return false;
  const loose = kind === "gold" ? p.gold : p.resources[kind];
  const holds = shelterCapacity(p, id);
  if (loose <= holds * STORE_LOOSE_SHARE) return false;
  const after = shelterCapacity({ ...p, buildings: { ...p.buildings, [id]: level(p, id) + 1 } } as Player, id);
  const paid = (cost.gold ?? 0) + (cost.wood ?? 0) + (cost.stone ?? 0) + (cost.ore ?? 0);
  // What the bill takes from this very pile no longer needs a roof.
  const stillLoose = loose - (kind === "gold" ? (cost.gold ?? 0) : kind === "food" ? 0 : (cost[kind] ?? 0));
  return Math.min(after - holds, Math.max(0, stillLoose)) >= paid * STORE_WORTH_RATIO;
}

/** Raise every store and the Counting House while a level is worth its price, up to `levels` each. Returns what they now stand at. */
export async function raiseStores(ctx: Ctx, levels = 1): Promise<string[]> {
  const raised: string[] = [];
  for (const kind of ["gold", ...RESOURCES] as const) {
    const id = kind === "gold" ? "counting_house" : STORAGE_BUILDING[kind];
    let n = 0;
    while (n < levels && !ctx.act.spent && storeWorthRaising(ctx, kind) && (await raise(ctx, id)) > 0) n++;
    if (n) raised.push(`${id} ${level(me(ctx.b), id)}`);
  }
  return raised;
}

/** Fields in the order the rules take them, cheapest returns first. */
const RESEARCH_ORDER = [
  "crop_rotation",
  "forestry",
  "masonry",
  "deep_smelting",
  "statecraft",
  "shieldcraft",
  "scholarship",
  "art_of_war",
  "medicine",
  "granarycraft",
  "free_companies",
  "kings_roads",
  "pathfinding",
  "tradecraft",
  "siegecraft",
  "merchants_charter",
];

function nextField(ctx: Ctx): string | null {
  const p = me(ctx.b);
  const known = new Set(RESEARCH_FIELDS.map((f) => f.id as string));
  const open = RESEARCH_ORDER.filter((f) => known.has(f) && researchLevel(p, f as never) < MAX_FIELD_LEVEL);
  if (!open.length) return null;
  // Breadth first: the lowest level, in the order above.
  return open.sort((a, b) => researchLevel(p, a as never) - researchLevel(p, b as never))[0];
}

/** Peasants to arm before the guard stands at GARRISON_SETTLER_SHARE of the civilians left behind. */
export function garrisonGap(ctx: Ctx): number {
  const g = growthBreakdown(me(ctx.b));
  if (g.safety >= 10 && guard(ctx.b) >= people(ctx.b) * GARRISON_SETTLER_SHARE) return 0;
  return Math.max(0, Math.ceil((GARRISON_SETTLER_SHARE * people(ctx.b) - guard(ctx.b)) / (1 + GARRISON_SETTLER_SHARE)));
}

/** Trades hands are taken from for the garrison, least missed first. Never the farms. */
export const SPARE_HANDS = ["researchers", "lumberjacks", "quarrymen", "miners"] as const;

/** Call up to `n` workers back from the works, so they can be trained. Returns how many came. */
export async function freeHands(ctx: Ctx, n: number): Promise<number> {
  let left = Math.floor(n);
  let freed = 0;
  // Scholars first, then whichever trade has the most hands.
  const order = [...SPARE_HANDS].sort((a, b) => (a === "researchers" ? -1 : b === "researchers" ? 1 : me(ctx.b).workers[b] - me(ctx.b).workers[a]));
  for (const role of order) {
    if (left <= 0 || ctx.act.spent) break;
    const take = Math.min(left, me(ctx.b).workers[role]);
    if (take > 0 && (await assign(ctx, role, -take))) {
      left -= take;
      freed += take;
    }
  }
  return freed;
}

/** The Drill Yard can be finished now, with gold for what it lacks. Mirrors `fundTrainer`. */
function fundable(ctx: Ctx): boolean {
  const save = savingFor(ctx);
  if (!save) return false;
  const short = GOODS.reduce((sum, r) => sum + Math.max(0, Math.ceil(save[r] - stock(ctx.b, r))), 0);
  const bill = short * BLACK_MARKET.BUY_PRICE;
  return bill <= gold(ctx.b) * TRAINER_GOLD_SHARE && gold(ctx.b) - bill >= save.gold + goldReserve(ctx.b);
}

/**
 * A wall level that would draw settlers: the first, or the next once the
 * present one is manned to WALL_MANNED_TO_RAISE. Never out of what is being
 * saved for the Drill Yard.
 */
export function wallWorthRaising(ctx: Ctx): boolean {
  const p = me(ctx.b);
  if (roomToRaise(ctx, "walls") <= 0) return false;
  const cost = nextCost(ctx, "walls");
  if (!canPay(p, cost) || !leavesSavings(ctx, cost)) return false;
  return level(p, "walls") === 0 || wallManning(p) >= WALL_MANNED_TO_RAISE;
}

/** Sacked since the last login. */
const lostBattle = (ctx: Ctx): boolean => ctx.b.battles.some((x) => !x.iAttacked && x.victor === "attacker" && !x.yielded);

export const economy = group("economy", [
  {
    id: 11,
    key: "tax-dial",
    title: "Tax dial",
    summary: "Trades gold against production: high for a war chest, low to rebuild, half by default.",
    want: (ctx) => (Math.abs(me(ctx.b).taxRate - taxTarget(ctx)) > 0.05 ? 45 : 0),
    run: async (ctx, params) => {
      let rate = Number(params?.rate);
      if (!Number.isFinite(rate)) rate = taxTarget(ctx);
      rate = Math.max(0, Math.min(1, rate));
      return (await tax(ctx, rate)) ? did(`tax set to ${Math.round(rate * 100)}%`) : NO;
    },
  },
  {
    id: 12,
    key: "worker-allocation",
    title: "Worker allocation",
    summary: "Puts idle peasants to work: food first, then the goods the next purchases need, then scholars.",
    want: (ctx) => (me(ctx.b).idlePeasants - garrisonShort(ctx) > 5 ? 75 : surplusFarmers(ctx) > 0 ? 55 : 0),
    run: (ctx) => steps(ctx, allocate),
  },
  {
    id: 13,
    key: "producers",
    title: "Producer build order",
    summary: "Raises the four producers, lowest first; each level lifts every worker's output.",
    want: (ctx) => {
      const id = nextProducer(ctx);
      return id && canPay(me(ctx.b), nextCost(ctx, id)) && leavesSavings(ctx, nextCost(ctx, id)) ? 70 : 0;
    },
    run: async (ctx, params) => {
      const raised: string[] = [];
      const times = Math.max(1, Math.min(4, int(params?.count, 2)));
      for (let i = 0; i < times; i++) {
        const id = (text(params?.id) as BuildingId) || nextProducer(ctx);
        if (!id || !leavesSavings(ctx, nextCost(ctx, id)) || (await raise(ctx, id)) === 0) break;
        raised.push(`${id} ${level(me(ctx.b), id)}`);
      }
      return raised.length ? did(`raised ${raised.join(", ")}`) : NO;
    },
  },
  {
    id: 14,
    key: "stores-and-vault",
    title: "Storehouses and vault",
    summary: "Raises a store or the Counting House when what the bot holds outgrows what it shelters.",
    want: (ctx) => ((["gold", ...RESOURCES] as const).some((kind) => storeWorthRaising(ctx, kind)) ? 60 : 0),
    run: async (ctx) => {
      const raised = await raiseStores(ctx);
      return raised.length ? did(`raised ${raised.join(", ")}`) : NO;
    },
  },
  {
    id: 15,
    key: "settler-growth",
    title: "Settler growth",
    summary: "Raises what draws settlers: the garrison's share (to 30% of civilians), the wall and its repair, producer levels.",
    want: (ctx) => {
      const p = me(ctx.b);
      const g = growthBreakdown(p);
      if (g.total >= 100) return 0;
      // A garrison under 30% is the dearest thing a growing realm can be without:
      // ahead of worker allocation, which would seat the peasants it needs.
      if (garrisonGap(ctx) > 0 && level(p, "drill_yard") >= 1 && canPay(p, TRAINING_COSTS.footman)) return 78;
      if (savingFor(ctx)) return fundable(ctx) ? 78 : 0;
      return wallWorthRaising(ctx) || (p.wallIntegrity < 1 && level(p, "walls") > 0) ? 50 : 0;
    },
    run: async (ctx) => {
      const notes: string[] = [];
      // No trainer, no garrison: the Drill Yard comes before everything here.
      const yard = await fundTrainer(ctx);
      if (yard) notes.push(yard);
      // The garrison's share is the cheapest ten settlers a day there are: worth
      // taking hands off the works for, when no peasant stands idle.
      const need = garrisonGap(ctx);
      if (need > 0 && level(me(ctx.b), "drill_yard") >= 1) {
        await freeHands(ctx, need - me(ctx.b).idlePeasants);
        const n = await train(ctx, "footman", "light", need);
        if (n > 0) notes.push(`trained ${n} footmen toward a 30% garrison`);
      }
      if (me(ctx.b).wallIntegrity < 1 && (await mendWalls(ctx))) notes.push("mended the wall");
      // The wall's settlers are counted by the men on it. Stone ahead of the garrison draws nobody.
      if (wallWorthRaising(ctx) && (await raise(ctx, "walls")) > 0) notes.push(`walls to ${level(me(ctx.b), "walls")}`);
      return notes.length ? did(notes.join("; ")) : NO;
    },
  },
  {
    id: 16,
    key: "research-path",
    title: "Research path",
    summary: "Raises the Collegium, seats scholars and picks the next field. Never switches mid-level: that forfeits half the progress.",
    want: (ctx) => {
      const p = me(ctx.b);
      if (level(p, "collegium") < 1) return canPay(p, nextCost(ctx, "collegium")) && leavesSavings(ctx, nextCost(ctx, "collegium")) ? 55 : 0;
      const active = p.research.activeField;
      if (!active || researchLevel(p, active) >= MAX_FIELD_LEVEL) return nextField(ctx) ? 65 : 0;
      return 0;
    },
    run: async (ctx, params) => {
      const notes: string[] = [];
      if (level(me(ctx.b), "collegium") < 1 && leavesSavings(ctx, nextCost(ctx, "collegium")) && (await raise(ctx, "collegium")) > 0) notes.push("founded the Collegium");
      const p = me(ctx.b);
      if (level(p, "collegium") < 1) return notes.length ? did(notes.join("; ")) : NO;
      const active = p.research.activeField;
      const midLevel = active && researchLevel(p, active) < MAX_FIELD_LEVEL && (p.research.banked[active] ?? 0) > 0;
      const field = text(params?.field) || nextField(ctx);
      // Finish what is begun, whatever was asked.
      if (field && field !== active && !midLevel && (await research(ctx, field))) notes.push(`studying ${field}`);
      if (me(ctx.b).workers.researchers === 0 && me(ctx.b).idlePeasants > 0) {
        const n = Math.max(1, Math.floor(me(ctx.b).idlePeasants * 0.2));
        if (await assign(ctx, "researchers", n)) notes.push(`${n} scholars seated`);
      }
      return notes.length ? did(notes.join("; ")) : NO;
    },
  },
  {
    id: 17,
    key: "rebuild",
    title: "Rebuild after a loss",
    summary: "After being sacked: repair, re-house, retrain, in that order.",
    want: (ctx) => want(lostBattle(ctx) ? 85 : 0),
    run: async (ctx) => {
      const notes: string[] = [];
      if (me(ctx.b).wallIntegrity < 1 && (await mendWalls(ctx))) notes.push("mended the wall");
      for (const id of Object.keys(me(ctx.b).buildings) as BuildingId[]) {
        if (id !== "walls" && (me(ctx.b).buildingIntegrity?.[id] ?? 1) < 1 && (await mendBuilding(ctx, id))) notes.push(`mended ${id}`);
      }
      const short = garrisonShort(ctx);
      if (short > 0) {
        const n = await train(ctx, "footman", "light", short);
        if (n > 0) notes.push(`retrained ${n} footmen`);
      }
      return notes.length ? did(notes.join("; ")) : NO;
    },
  },
]);

export { PRODUCERS, canPay, nextProducer };
