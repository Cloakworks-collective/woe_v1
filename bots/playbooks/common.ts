// The moves every playbook group shares: build, train, hire, assign, bank.
//
// Each one first tries the move on the bot's own record with the game's own
// rule function. If the game would refuse it, nothing is sent. If it goes
// through, the local record is replaced by the result, so the next move in the
// same playbook plans from what the bot now actually has.

import { BLACK_MARKET, MERCENARIES } from "../../lib/constants";
import type { BuildingId } from "../../lib/constants";
import {
  assignWorkers,
  bankGold,
  bankResource,
  build,
  buildingCost,
  hireMercenaries,
  level,
  mercPrice,
  mercsOfArm,
  musterVacancy,
  purseGold,
  regularsOfArm,
  repairBuilding,
  repairWalls,
  setResearch,
  setTax,
  shelterCapacity,
  bankedRes,
  trainScouts,
  trainSpies,
  trainSiegeEngineers,
  trainTroops,
  wonderDiscount,
  type Clan,
  type Player,
  type Resource,
} from "../../lib/engine";
import { maxLevel, STORAGE_BUILDING } from "../../lib/constants";
import type { Ctx } from "../types";
import { me, tick } from "../view";

type Next = { player: Player };

/**
 * Try a move locally, send it, and keep the result. Returns whether it went
 * through. `apply` is the game's own function for the command.
 */
export async function move(
  ctx: Ctx,
  name: string,
  args: Record<string, unknown>,
  apply: (p: Player) => Next,
): Promise<boolean> {
  let next: Next;
  try {
    next = apply(me(ctx.b));
  } catch {
    return false; // the game would refuse it; do not spend a command finding out
  }
  if (!(await ctx.act.ok(name, args))) return false;
  (ctx.b as { self: unknown }).self = next.player;
  return true;
}

export const clanOf = (ctx: Ctx): Clan | undefined => (ctx.b.clanRecord ?? undefined) as Clan | undefined;

/** The level a building may still be raised to, or 0 when it is at its ceiling. */
export function roomToRaise(ctx: Ctx, id: BuildingId): number {
  if (id === "hearthstead" || id === "muster_hall") return Infinity;
  return Math.max(0, maxLevel(id) - level(me(ctx.b), id));
}

/** Raise a building `count` times. Returns how many levels went up. */
export async function raise(ctx: Ctx, id: BuildingId, count = 1): Promise<number> {
  let built = 0;
  for (let i = 0; i < count && !ctx.act.spent; i++) {
    if (!(await move(ctx, "build", { id }, (p) => build(p, id, 1)))) break;
    built++;
  }
  return built;
}

/** What the next level of a building costs. */
export const nextCost = (ctx: Ctx, id: BuildingId) => buildingCost(id, level(me(ctx.b), id) + 1);

export const assign = (ctx: Ctx, role: string, count: number): Promise<boolean> =>
  count > 0
    ? move(ctx, "assignWorkers", { role, count }, (p) => assignWorkers(p, role as never, count))
    : count < 0
      ? move(ctx, "recallWorkers", { role, count: -count }, (p) => assignWorkers(p, role as never, count))
      : Promise.resolve(false);

export const tax = (ctx: Ctx, rate: number): Promise<boolean> =>
  move(ctx, "setTax", { rate }, (p) => setTax(p, rate));

export const research = (ctx: Ctx, field: string): Promise<boolean> =>
  move(ctx, "setResearch", { field }, (p) => setResearch(p, field as never));

/** Train regulars, raising Muster Halls first if there are no bunks. Returns how many were trained. */
export async function train(ctx: Ctx, type: string, tier: string, count: number): Promise<number> {
  const p = me(ctx.b);
  let n = Math.min(Math.floor(count), p.idlePeasants);
  if (n <= 0) return 0;
  const short = n - musterVacancy(p);
  if (short > 0) await raise(ctx, "muster_hall", Math.ceil(short / 10));
  n = Math.min(n, musterVacancy(me(ctx.b)));
  // Halve the ask until the purse covers it.
  while (n > 0) {
    const ask = n;
    if (await move(ctx, "trainTroops", { type, tier, count: ask }, (q) => trainTroops(q, type as never, tier as never, ask, tick(ctx.b)))) {
      return ask;
    }
    n = Math.floor(n / 2);
  }
  return 0;
}

export const trainSpecialists = (ctx: Ctx, arm: "spy" | "scout" | "engineer", count: number): Promise<boolean> =>
  arm === "spy"
    ? move(ctx, "trainSpies", { count }, (p) => trainSpies(p, count))
    : arm === "scout"
      ? move(ctx, "trainScouts", { count }, (p) => trainScouts(p, count))
      : move(ctx, "trainEngineers", { count }, (p) => trainSiegeEngineers(p, count));

/** How many more sellswords of an arm the cap allows. */
export function screenRoom(ctx: Ctx, arm: "footman" | "archer" | "cavalry"): number {
  const p = me(ctx.b);
  return Math.max(0, Math.floor(regularsOfArm(p, arm) * MERCENARIES.CAP_RATIO) - mercsOfArm(p, arm));
}

/** Hire sellswords. Returns how many were hired. */
export async function hire(ctx: Ctx, arm: string, tier: string, count: number): Promise<number> {
  const discount = wonderDiscount(clanOf(ctx));
  const p = me(ctx.b);
  const price = Math.max(1, mercPrice(p, arm as never, tier as never, discount));
  let n = Math.min(Math.floor(count), Math.floor(purseGold(p) / price));
  if (arm !== "spy" && arm !== "scout") n = Math.min(n, musterVacancy(p));
  if (n <= 0) return 0;
  const ok = await move(ctx, "buyMercs", { type: arm, tier, count: n }, (q) => hireMercenaries(q, arm as never, tier as never, n, discount));
  return ok ? n : 0;
}

/** Bank all loose gold the Counting House has room for. */
export async function bankAllGold(ctx: Ctx): Promise<number> {
  const p = me(ctx.b);
  const amount = Math.floor(Math.min(p.gold, shelterCapacity(p, "counting_house") - p.bankedGold));
  if (amount <= 0) return 0;
  return (await move(ctx, "bank", { amount }, (q) => bankGold(q, amount))) ? amount : 0;
}

/** Vault all loose goods of one kind the store has room for. */
export async function bankAll(ctx: Ctx, r: Resource): Promise<number> {
  const p = me(ctx.b);
  const amount = Math.floor(Math.min(p.resources[r], shelterCapacity(p, STORAGE_BUILDING[r]) - bankedRes(p)[r]));
  if (amount <= 0) return 0;
  return (await move(ctx, "bankRes", { what: r, amount }, (q) => bankResource(q, r, amount))) ? amount : 0;
}

export const mendWalls = (ctx: Ctx): Promise<boolean> => move(ctx, "repairWalls", {}, (p) => repairWalls(p));
export const mendBuilding = (ctx: Ctx, id: BuildingId): Promise<boolean> =>
  move(ctx, "repairBuilding", { id }, (p) => repairBuilding(p, id));

/**
 * Buy goods: from the Bazaar when it has them at a fair price, otherwise from
 * the fence. Returns whether anything was bought. The market belongs to the
 * world, so the briefing is stale afterwards.
 */
export async function buy(ctx: Ctx, resource: Resource, amount: number): Promise<boolean> {
  const want = Math.floor(amount);
  if (want <= 0) return false;
  const board = ctx.b.market.board[resource];
  // The markets take loose gold only, and housekeeping keeps the gold in the
  // vault: bring out what this purchase could cost before trying it.
  const p = me(ctx.b);
  const mayCost = want * Math.max(board.price ?? 0, BLACK_MARKET.BUY_PRICE);
  const out = Math.floor(Math.min(p.bankedGold, Math.max(0, mayCost - p.gold)));
  if (out > 0) await move(ctx, "bank", { amount: -out }, (q) => bankGold(q, -out));
  if (board.price !== null && board.supply > 0) {
    if (await ctx.act.ok("marketBuy", { resource, amount: Math.min(want, board.supply) })) return true;
  }
  return ctx.act.ok("blackMarketBuy", { resource, amount: want });
}
