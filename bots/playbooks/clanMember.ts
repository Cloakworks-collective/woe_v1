// CLAN MEMBER — playbooks 53–65. What any bot under a banner does: answer
// orders, pay into the works, help clanmates, and take its part in a war
// without throwing its own regulars away.
//
// Three small protocols live here, and the leader's playbooks (clanLeader.ts)
// and the offence playbooks use the same ones:
//
//   A PLANNED REVENGE  The holder posts `clanAsk {kind: "support", targetId,
//                      atTick: T}`. Supporters land their softening at T; the
//                      holder strikes at T + 1. Both sides keep an appointment.
//                      Asks already posted are in the kv store under
//                      "announced" as `{ targetId, askId, atTick }[]`.
//   SHELLING A WORK    A `strike` order whose `what` names a clan work
//                      (storage|hall|wonder|beacon) is the leader's order to
//                      bombard that work. `targetId`, if given, is any member
//                      of the clan that owns it.
//   A CLAN REVENGE     A `strike` order whose `what` is "clan-revenge" names
//                      the member who delivers one of the clan's revenges.

import { raidingHalt } from "./offence";
import { AID_SCORE_BAND, CHURN, CLAN_WORK_MAX, CLAN_WORKS, SPYING, TICKS_PER_HOUR, WAR, covertOp, type ClanWork } from "../../lib/constants";
import {
  bankGold,
  bankResource,
  bankedRes,
  buildClanBuilding,
  buildingCost,
  clanBuildFunding,
  crewGear,
  level,
  mercPrice,
  nextWorkCost,
  receivableNow,
  repairCost,
  scoutMinimumTurns,
  shareable,
  spyMinimumTurns,
  storageCap,
  withdrawTax,
  wonderDiscount,
  worksLevel,
  type Clan,
  type ClanResource,
  type CovertRecord,
} from "../../lib/engine";
import { depositRoom, giftRoom, revengeLimit } from "../directives";
import { helpAgainst } from "../ledger";
import type { Briefing, Ctx, PlaybookResult } from "../types";
import {
  ARMS,
  DAY,
  atWar,
  dayOf,
  enemies,
  foodReserve,
  freeBeds,
  gold,
  goldReserve,
  isAlly,
  isClanmate,
  isEnemy,
  ladderRow,
  me,
  RESOURCES,
  revengesAgainst,
  settlersPerDay,
  stock,
  tick,
  underTruce,
  warRevengesAgainst,
} from "../view";
import { bankAll, bankAllGold, clanOf, hire, mendWalls, move, screenRoom } from "./common";
import { did, int, NO, play, text } from "./kit";

// ── Thresholds (placeholders the owner will tune) ───────────────────────────

/** The smallest deposit worth a command. */
const MIN_DEPOSIT = 100;
/** Gold given for a request that names no amount. */
const AID_DEFAULT_GOLD = 5_000;
/** The smallest gift worth a command. */
const MIN_GIFT = 100;
/** Requests whose dice have been rolled that a bot remembers. */
const ASKS_REMEMBERED = 80;
/** A bot does not ask the clan for less gold than this. */
const ASK_MIN_GOLD = 2_000;
/** Reports shared with the clan in one login. */
const REPORTS_SHARED_PER_LOGIN = 5;
/** Ticks before the same ruler is scouted again (six hours). */
const SCOUT_FRESH_TICKS = 36;
/** Scouts sent on one mission, at most: the most any realm needs before its watch. */
const SCOUTS_SENT = 25;
/** Spies sent on one mission, at most and at least. */
const SPIES_SENT = 40;
const SPIES_AT_LEAST = 3;
/** How far ahead a holder asks for the softening: 6–10 hours, so clanmates see it at their next login. */
const SUPPORT_LEAD_TICKS = [36, 60] as const;
/** With less notice than this (one hour) nobody would see the call; the holder strikes alone. */
const SUPPORT_NOTICE_MIN = 6;
/** Ticks the strike is kept clear of the end of the revenge window. */
const SUPPORT_MARGIN = 2;
/** Ticks before a grudge target is softened again (a day). */
const GRUDGE_SOFTEN_EVERY = DAY;
/** A bot calls a clan a drain when it has given this many times what it still holds. */
const DRAINED_GIVEN_TIMES_HELD = 2;
/** Beds one Hearthstead adds (as playbook 4 counts them). */
const BEDS_PER_HEARTHSTEAD = 10;

/** Under a "press" order the rules strike only a garrison this thin: 0 None, 1 Weak. */
const PRESS_TROOPS_AT_MOST = 1;

/** `what` on a strike order that hands a member one of the clan's revenges. */
export const CLAN_REVENGE = "clan-revenge";
/** What clan works are paid in. */
export const WORK_RES = ["gold", "wood", "stone", "ore"] as const;

/**
 * The order the works are raised in. The Hall comes first, to a full roster
 * of 16 as soon as Storage can hold its price: the clan clock's floor is men,
 * and only members bring them. Storage leads each step, because its
 * capacity caps what can be pooled for the next: Hall 3 needs Storage 3 to
 * hold its price, Hall 4 needs Storage 6, and the Wonder is locked behind
 * Storage 4, 7 and 10.
 */
export const WORKS_PLAN: readonly (readonly [ClanWork, number])[] = [
  ["storage", 1],
  ["hall", 2],
  ["storage", 3],
  ["hall", 3],
  ["storage", 6],
  ["hall", 4], // a full roster of 16 first: the clan clock needs the men
  ["wonder", 1],
  ["beacon", 1],
  ["storage", 7],
  ["wonder", 2],
  ["beacon", 2],
  ["storage", 10],
  ["wonder", 3],
  ["beacon", 3],
];

/** The work the plan raises next, or null when everything stands. */
export function nextWork(clan: Clan): ClanWork | null {
  const step = WORKS_PLAN.find(([w, lvl]) => worksLevel(clan, w) < lvl);
  if (!step) return null;
  const work = step[0];
  if (work === "storage" || worksLevel(clan, "storage") >= CLAN_WORK_MAX.storage) return work;
  try {
    // Storage first where the pool could not hold the price.
    const cost = nextWorkCost(clan, work);
    return cost.gold > storageCap(clan, "gold") || cost.each > storageCap(clan, "wood") ? "storage" : work;
  } catch {
    return "storage"; // locked behind a Storage level
  }
}

/** What the next level of a work costs, or null when it cannot be raised. */
export function workCost(clan: Clan, work: ClanWork): { gold: number; each: number } | null {
  try {
    return nextWorkCost(clan, work);
  } catch {
    return null;
  }
}

// ── Reading the hall ────────────────────────────────────────────────────────

type ClanView = NonNullable<Briefing["clan"]>;
export type Order = ClanView["orders"][number];
type Ask = ClanView["asks"][number];

export const myId = (ctx: Ctx): string => ctx.b.empire.id;
const isWork = (v: unknown): v is ClanWork => (CLAN_WORKS as readonly string[]).includes(String(v));
const isClanRes = (v: unknown): v is ClanResource => v === "gold" || (RESOURCES as readonly string[]).includes(String(v));

/** Orders addressed to this bot, from someone else, that it has not finished with. */
function openOrders(ctx: Ctx): Order[] {
  return (ctx.b.clan?.orders ?? []).filter(
    (o) => o.mine && o.byId !== myId(ctx) && o.myAnswer !== "done" && o.myAnswer !== "declined",
  );
}
const worksStrike = (o: Order): boolean => o.kind === "strike" && isWork(o.what);
const clanRevengeStrike = (o: Order): boolean => o.kind === "strike" && o.what === CLAN_REVENGE;

const answer = (ctx: Ctx, o: Order, a: "accepted" | "declined" | "done"): Promise<boolean> =>
  o.myAnswer === a ? Promise.resolve(true) : ctx.act.ok("clanOrderAnswer", { orderId: o.id, answer: a });

/** A small list kept in the kv store, newest last, trimmed to `keep`. */
function remember(ctx: Ctx, key: string, value: string, keep = ASKS_REMEMBERED): void {
  const list = ctx.db.get<string[]>(ctx.bot.botId, key, []);
  if (!list.includes(value)) ctx.db.set(ctx.bot.botId, key, [...list, value].slice(-keep));
}
const remembers = (ctx: Ctx, key: string, value: string): boolean => ctx.db.get<string[]>(ctx.bot.botId, key, []).includes(value);

// ── Posture ─────────────────────────────────────────────────────────────────

/** The stances a posture order may set (POSTURES in lib/clanOrders.ts). */
export type Stance = "stand_down" | "shelter" | "press";
const STANCES: readonly string[] = ["stand_down", "shelter", "press"];

/**
 * The standing posture, kept in the kv store under "posture" for the war and
 * offence playbooks to read. `ordered` marks one the leadership set, which an
 * LLM's own choice does not override.
 */
export interface Posture {
  what: Stance;
  untilTick: number;
  ordered?: boolean;
}

/**
 * Write the standing posture. The stamina playbook keeps its own last decision
 * under the same key (`{ posture, tick }`), so the two are merged, not replaced.
 */
function setPosture(ctx: Ctx, p: Posture): void {
  const kept = ctx.db.get<Record<string, unknown> | null>(ctx.bot.botId, "posture", null) ?? {};
  ctx.db.set(ctx.bot.botId, "posture", { ...kept, ordered: false, ...p });
}

/**
 * The posture in force, or null when none stands. A posture order still
 * standing in the hall is read first, newest first, so the leadership's word
 * holds even if the stored copy was written over.
 */
export function posture(ctx: Ctx): Posture | null {
  const o = (ctx.b.clan?.orders ?? [])
    .filter((x) => x.kind === "posture" && x.mine && x.byId !== ctx.b.empire.id && STANCES.includes(x.what ?? ""))
    .sort((x, y) => y.issuedAtTick - x.issuedAtTick)[0];
  if (o) return { what: o.what as Stance, untilTick: o.expiresAtTick, ordered: true };
  const p = ctx.db.get<Posture | null>(ctx.bot.botId, "posture", null);
  return p && STANCES.includes(p.what) && p.untilTick > tick(ctx.b) ? p : null;
}

/** Too many revenges already stand against the bot. */
const overLimit = (ctx: Ctx): boolean => revengesAgainst(ctx.b) >= revengeLimit(ctx);

/**
 * The bot starts no attack: it is at its revenge limit, or its posture is
 * stand_down or shelter. Other playbooks (offence, stamina) read this.
 */
export const standingDown = (ctx: Ctx): boolean => overLimit(ctx) || ["stand_down", "shelter"].includes(posture(ctx)?.what ?? "");
/** Hiding as well: shelter goods, keep the screen full, stay tired. */
export const sheltering = (ctx: Ctx): boolean => overLimit(ctx) || posture(ctx)?.what === "shelter";
/** Told to press the attack on enemy members, where the directives allow. */
export const pressing = (ctx: Ctx): boolean => !overLimit(ctx) && posture(ctx)?.what === "press";

// ── Reparations ─────────────────────────────────────────────────────────────

/** The tick this clan's last reparation ends, or 0 when it owes none. */
export function reparationsUntil(ctx: Ctx): number {
  const ends = (clanOf(ctx)?.warHistory ?? []).filter((r) => !r.won).map((r) => r.atTick + WAR.TRIBUTE_HOURS * TICKS_PER_HOUR);
  return Math.max(0, ...ends.filter((t) => t > tick(ctx.b)));
}

// ── Giving ──────────────────────────────────────────────────────────────────

const looseOf = (ctx: Ctx, what: ClanResource): number => (what === "gold" ? me(ctx.b).gold : me(ctx.b).resources[what]);
const heldOf = (ctx: Ctx, what: ClanResource): number => (what === "gold" ? gold(ctx.b) : stock(ctx.b, what));
const reserveOf = (ctx: Ctx, what: ClanResource): number =>
  what === "food" ? foodReserve(ctx.b) : what === "gold" ? goldReserve(ctx.b) : 0;

/**
 * Only loose goods can be deposited or given, and housekeeping vaults
 * everything. Bring out what is missing. Returns how much is now loose, up to
 * `amount`.
 */
async function loosen(ctx: Ctx, what: ClanResource, amount: number): Promise<number> {
  const p = me(ctx.b);
  const short = Math.ceil(amount - looseOf(ctx, what));
  const take = Math.min(short, Math.floor(what === "gold" ? p.bankedGold : bankedRes(p)[what]));
  if (take > 0) {
    if (what === "gold") await move(ctx, "bank", { amount: -take }, (q) => bankGold(q, -take));
    else await move(ctx, "bankRes", { what, amount: -take }, (q) => bankResource(q, what, -take));
  }
  return Math.min(amount, Math.floor(looseOf(ctx, what)));
}

/**
 * Deposit into Clan Storage. `ordered` marks a deposit a bot clan's leader
 * ordered, which the directives do not ration by the daily cap (they allow
 * half of what is held above the reserve). Returns how much went in.
 */
export async function deposit(ctx: Ctx, what: ClanResource, amount: number, ordered: boolean): Promise<number> {
  const c = ctx.b.clan;
  if (!c || c.works.storage.level < 1) return 0;
  const room = ordered ? Math.floor((heldOf(ctx, what) - reserveOf(ctx, what)) * 0.5) : depositRoom(ctx, what);
  let n = Math.floor(Math.min(amount, room, c.storage[what].cap - c.storage[what].held));
  if (n < 1) return 0;
  n = await loosen(ctx, what, n);
  if (n < 1 || !(await ctx.act.ok("clanDeposit", { what, amount: n }, { ordered }))) return 0;
  await ctx.refresh();
  return n;
}

/**
 * Carry out a deposit order, over several logins if one cannot cover it.
 * Answers the order: done when the whole amount is in, accepted until then.
 */
export async function obeyDeposit(ctx: Ctx, o: Order): Promise<string | null> {
  const c = ctx.b.clan;
  if (!c || !isClanRes(o.what) || !o.amount) return (await answer(ctx, o, "declined")) ? "declined an order it could not read" : null;
  const given = ctx.db.get<Record<string, number>>(ctx.bot.botId, "orderGiven", {});
  const before = given[o.id] ?? 0;
  // In a bot clan the leader's quota is not rationed; a human leader gets the ordinary cap.
  const n = before < o.amount ? await deposit(ctx, o.what, o.amount - before, c.isBotClan) : 0;
  const live = new Set(c.orders.map((x) => x.id));
  ctx.db.set(ctx.bot.botId, "orderGiven", {
    ...Object.fromEntries(Object.entries(given).filter(([id]) => live.has(id))),
    [o.id]: before + n,
  });
  // A deposit that cannot be made at all (no Storage yet, or Storage full) is
  // declined, so the leader knows; one only slowed by the daily cap stays
  // accepted and is paid over the next logins.
  const blocked = c.works.storage.level < 1 || c.storage[o.what].held >= c.storage[o.what].cap;
  await answer(ctx, o, before + n >= o.amount ? "done" : blocked && n === 0 ? "declined" : "accepted");
  return n > 0 ? `deposited ${n} ${o.what} as ordered` : null;
}

/** Whether two scores are close enough for aid to pass (the game's ±30% band). */
const inAidBand = (a: number, b: number): boolean => {
  const sa = Math.max(1, a);
  const sb = Math.max(1, b);
  return sb >= sa * (1 - AID_SCORE_BAND) && sb <= sa * (1 + AID_SCORE_BAND);
};

/** Give goods to a clanmate or an ally, within the bot's cap and the game's limits. Returns what was sent. */
export async function give(ctx: Ctx, toId: string, what: ClanResource, amount: number): Promise<number> {
  const c = ctx.b.clan;
  const rec = clanOf(ctx);
  if (!c || !rec) return 0;
  const mate = isClanmate(ctx.b, toId);
  if (!mate && !isAlly(ctx.b, toId)) return 0; // strangers get nothing
  const theirs = mate ? c.members.find((m) => m.id === toId)?.score : ladderRow(ctx.b, toId)?.score;
  if (theirs === undefined || !inAidBand(ctx.b.empire.score, theirs)) return 0;
  // The ledger: nobody gives or takes more than three times the other way.
  const ledger = mate ? Math.min(c.mine[what].giftable, receivableNow(rec, toId, what)) : Infinity;
  let n = Math.floor(Math.min(amount, giftRoom(ctx, what), ledger));
  if (n < MIN_GIFT) return 0;
  n = await loosen(ctx, what, n);
  if (n < MIN_GIFT || !(await ctx.act.ok("clanGift", { toId, what, amount: n }))) return 0;
  await ctx.refresh();
  return n;
}

// ── Covert work ─────────────────────────────────────────────────────────────
//
// Minimal private versions of scouting and sabotage, enough for support work.
// The intel playbooks hold the fuller ones.

/** The scouting missions worth sharing before a strike, best first. */
const SCOUT_PREFERENCE = ["map_defences", "map_army", "survey_gold", "survey_resources"] as const;
/** The softening spies do before a clanmate's blow, in order of preference. */
const SOFTENING = ["sabotage_walls", "sabotage_battlements", "assassinate_scouts"] as const;

const agentsOf = (ctx: Ctx, arm: "spy" | "scout"): number => {
  const a = me(ctx.b).army;
  return arm === "spy" ? a.spies + a.mercenaries.spies : a.scouts + a.mercenaries.scouts;
};

/** Whether the game, and the directives, would let a covert party at this ruler. */
function reachable(ctx: Ctx, targetId: string): boolean {
  const row = ladderRow(ctx.b, targetId);
  if (!row || row.you || row.shielded || row.onVacation) return false;
  return !isClanmate(ctx.b, targetId) && !isAlly(ctx.b, targetId) && !underTruce(ctx.b, targetId);
}

const lastScouted = (ctx: Ctx, targetId: string): number => ctx.db.get<Record<string, number>>(ctx.bot.botId, "scouted", {})[targetId] ?? -Infinity;
const scoutedLately = (ctx: Ctx, targetId: string): boolean => tick(ctx.b) - lastScouted(ctx, targetId) < SCOUT_FRESH_TICKS;
const canScout = (ctx: Ctx): boolean => level(me(ctx.b), "rangers_lodge") >= 1 && agentsOf(ctx, "scout") > 0;

/** Send scouts for the best report the Lodge allows. Scouts are never caught. Returns the report. */
async function scout(ctx: Ctx, targetId: string): Promise<CovertRecord | null> {
  if (!reachable(ctx, targetId)) return null;
  const p = me(ctx.b);
  const op = SCOUT_PREFERENCE.map((id) => covertOp(id)).find((o) => o && level(p, "rangers_lodge") >= o.level);
  if (!op) return null;
  let agents = Math.min(agentsOf(ctx, "scout"), SCOUTS_SENT);
  while (agents > 0 && scoutMinimumTurns(op, agents, p) > p.spyTurnsAvailable) agents--;
  if (agents < 1) return null;
  const turns = scoutMinimumTurns(op, agents, p);
  if (!(await ctx.act.ok("covert", { targetId, op: op.id, agents, turns }))) return null;
  await ctx.refresh();
  const seen = ctx.db.get<Record<string, number>>(ctx.bot.botId, "scouted", {});
  const now = tick(ctx.b);
  ctx.db.set(ctx.bot.botId, "scouted", {
    ...Object.fromEntries(Object.entries(seen).filter(([, t]) => now - t < DAY)),
    [targetId]: now,
  });
  const rec = (me(ctx.b).covertLog ?? []).find((r) => r.targetId === targetId && r.opId === op.id && shareable(r));
  return rec?.outcome === "report" ? rec : null;
}

/** Scout a ruler and file the report with the clan. Returns a line for the log. */
async function scoutAndShare(ctx: Ctx, targetId: string): Promise<string | null> {
  const rec = await scout(ctx, targetId);
  if (!rec) return null;
  const shared = await ctx.act.ok("clanShareReport", { reportId: rec.id, with: "clan" });
  return `scouted ${rec.targetName}${shared ? " and shared the report" : ""}`;
}

/**
 * One spy mission, with three times the minimum turns so nobody is caught and
 * no revenge is handed out. Returns whether it ran.
 */
async function spyOn(ctx: Ctx, targetId: string, opId: string): Promise<boolean> {
  const p = me(ctx.b);
  const op = covertOp(opId);
  if (!op || level(p, "shadow_guild") < op.level || !reachable(ctx, targetId)) return false;
  const patience = SPYING.PATIENCE.MAX_MULTIPLE;
  let agents = Math.min(agentsOf(ctx, "spy"), SPIES_SENT);
  while (agents >= SPIES_AT_LEAST && spyMinimumTurns(op, agents) * patience > p.spyTurnsAvailable) agents--;
  if (agents < SPIES_AT_LEAST) return false;
  const ok = await ctx.act.ok("covert", { targetId, op: op.id, agents, turns: spyMinimumTurns(op, agents) * patience });
  if (ok) await ctx.refresh();
  return ok;
}

/** Trebuchets with crews to work them, and the turns to march. */
function canBombard(ctx: Ctx): boolean {
  const p = me(ctx.b);
  return p.turnsAvailable >= 10 && !p.starving && crewGear(p.army.siegeGear, p.army.siegeEngineers).trebuchets > 0;
}

/**
 * Land the softening before a clanmate's blow: the wall, the Battlements and
 * the scouts by spies, or, with no spy mission to send, a bombardment. A
 * bombardment hands the target a revenge against this bot, so it is not sent
 * at the revenge limit.
 */
async function soften(ctx: Ctx, targetId: string): Promise<PlaybookResult> {
  if (!reachable(ctx, targetId)) return NO;
  const name = ladderRow(ctx.b, targetId)?.name ?? "the target";
  const ran: string[] = [];
  for (const op of SOFTENING) {
    if (ctx.act.spent) break;
    if (await spyOn(ctx, targetId, op)) ran.push(covertOp(op)?.name ?? op);
  }
  if (ran.length) return did(`softened ${name} for the strike: ${ran.join(", ")}`);
  if (canBombard(ctx) && revengesAgainst(ctx.b) < revengeLimit(ctx) && (await ctx.act.ok("attack", { targetId, mode: "bombard" }))) {
    await ctx.refresh();
    return did(`bombarded ${name} ahead of the strike`);
  }
  return NO;
}

// ── Asking ──────────────────────────────────────────────────────────────────

/**
 * Gold the bot lacks for the things worth asking a clan for: a sellsword
 * screen and a mended wall when blows are coming (they save regulars), and
 * beds for the dawn's settlers.
 */
export function goldShort(ctx: Ctx): { short: number; why: string } {
  const p = me(ctx.b);
  const needs: [string, number][] = [];
  if (revengesAgainst(ctx.b) > 0 || atWar(ctx.b)) {
    const discount = wonderDiscount(clanOf(ctx));
    const screen = ARMS.reduce((s, arm) => s + screenRoom(ctx, arm) * mercPrice(p, arm, "light", discount), 0);
    if (screen > 0) needs.push(["a sellsword screen", screen]);
    const walls = level(p, "walls");
    if (walls > 0 && p.wallIntegrity < 1) needs.push(["the wall's repair", repairCost("walls", walls, p.wallIntegrity).gold]);
  }
  const beds = settlersPerDay(ctx.b) - freeBeds(ctx.b);
  if (beds > 0) {
    const each = buildingCost("hearthstead", level(p, "hearthstead") + 1).gold;
    needs.push(["beds for the dawn's settlers", Math.ceil(beds / BEDS_PER_HEARTHSTEAD) * each]);
  }
  const need = needs.reduce((s, [, g]) => s + g, 0);
  return { short: Math.max(0, Math.ceil(need - gold(ctx.b))), why: needs.map(([w]) => w).join(", ") };
}

const myOpenAsk = (ctx: Ctx, kind: Ask["kind"]): Ask | undefined => ctx.b.clan?.asks.find((a) => a.byId === myId(ctx) && a.kind === kind);

/** Gold this bot may draw from Storage right now. */
const drawable = (ctx: Ctx): number => Math.floor(Math.min(ctx.b.clan?.mine.gold.withdrawable ?? 0, ctx.b.clan?.storage.gold.held ?? 0));

// ── Requests from others ────────────────────────────────────────────────────

/** Requests for goods from clanmates that this bot has not yet decided on. */
function goodsAsks(ctx: Ctx): Ask[] {
  return (ctx.b.clan?.asks ?? []).filter(
    (a) => a.kind === "goods" && a.byId !== myId(ctx) && !(a.answeredBy ?? []).includes(myId(ctx)) && !remembers(ctx, "aidRolled", a.id),
  );
}

/** Calls for support before a clanmate's revenge that this bot has not yet taken up. */
function supportAsks(ctx: Ctx): Ask[] {
  return (ctx.b.clan?.asks ?? []).filter(
    (a) => a.kind === "support" && a.byId !== myId(ctx) && Boolean(a.targetId) && !remembers(ctx, "supported", a.id),
  );
}

/** Rulers past the bot's help mark that it could send spies at today. */
function grudgeTargets(ctx: Ctx) {
  const softened = ctx.db.get<Record<string, number>>(ctx.bot.botId, "grudgeSoftened", {});
  return helpAgainst(ctx).filter(
    (r) => reachable(ctx, r.playerId) && tick(ctx.b) - (softened[r.playerId] ?? -Infinity) >= GRUDGE_SOFTEN_EVERY,
  );
}
const canSpy = (ctx: Ctx): boolean => {
  const op = covertOp(SOFTENING[0]);
  return Boolean(op) && level(me(ctx.b), "shadow_guild") >= op!.level && agentsOf(ctx, "spy") >= SPIES_AT_LEAST;
};

// ── The announcement ────────────────────────────────────────────────────────

export interface Announced {
  targetId: string;
  askId: string;
  atTick: number;
}
/** Revenges already called out, by this playbook or by the revenge operation (44). */
export const announced = (ctx: Ctx): Announced[] => ctx.db.get<Announced[]>(ctx.bot.botId, "announced", []);

/** Revenges this bot holds that the clan has not been told of, with room in the window to plan. */
function unannounced(ctx: Ctx) {
  const now = tick(ctx.b);
  const live = announced(ctx).filter((a) => a.atTick + 1 >= now);
  // The revenge operation (44) may have called it out already: its request
  // stands in the hall, or its strike is in the appointment book.
  const called = new Set([
    ...live.map((a) => a.targetId),
    ...(ctx.b.clan?.asks ?? []).filter((a) => a.byId === myId(ctx) && a.kind === "support").map((a) => a.targetId),
    ...ctx.db.appointments(ctx.bot.botId).filter((a) => a.kind === "revenge-strike").map((a) => String(a.payload.targetId)),
  ]);
  return ctx.b.revenges.held.filter(
    (r) =>
      !called.has(r.playerId) &&
      r.expiresAtTick - SUPPORT_MARGIN - 1 - now >= SUPPORT_NOTICE_MIN &&
      reachable(ctx, r.playerId),
  );
}

// ── War ─────────────────────────────────────────────────────────────────────

const TROOPS_RANK: Record<string, number> = { None: 0, Weak: 1, Moderate: 2, Strong: 3, Heavy: 4 };

/** Members of a clan that could be struck now, the thinnest garrison first. */
export function softTargets(ctx: Ctx, clanId: string) {
  return ctx.b.ladder
    .filter((r) => r.clanId === clanId && reachable(ctx, r.id))
    .sort((a, b) => (TROOPS_RANK[a.troops] ?? 5) - (TROOPS_RANK[b.troops] ?? 5) || a.score - b.score);
}

/**
 * Under a "press" order: an enemy member in a war that is hot, with a garrison
 * thin enough that striking it does not spend the bot's own regulars.
 */
function pressTarget(ctx: Ctx) {
  if (!pressing(ctx) || me(ctx.b).turnsAvailable < 10) return undefined;
  return (ctx.b.clan?.wars ?? [])
    .filter((w) => w.hot && w.truce === "none")
    .flatMap((w) => softTargets(ctx, w.clanId))
    .find((r) => (TROOPS_RANK[r.troops] ?? 5) <= PRESS_TROOPS_AT_MOST);
}

/** Enemy members worth a fresh scout report. */
const toScout = (ctx: Ctx) => enemies(ctx.b).filter((e) => reachable(ctx, e.id) && !scoutedLately(ctx, e.id));

/** Clans this bot may deliver one of its clan's revenges against. */
function deliverable(ctx: Ctx): string[] {
  const held = clanOf(ctx)?.clanRevenges ?? {};
  return (ctx.b.clan?.clanRevenges ?? [])
    .filter((r) => held[r.againstClanId]?.memberSnapshot.includes(myId(ctx)))
    .map((r) => r.againstClanId);
}

/** The enemy clan a works order points at: the target's, or the only war there is. */
function orderedClan(ctx: Ctx, o: Order): string | undefined {
  const wars = ctx.b.clan?.wars ?? [];
  if (o.targetId) return wars.find((w) => w.members.some((m) => m.id === o.targetId))?.clanId;
  return wars.length === 1 ? wars[0].clanId : undefined;
}

// ── Reports ─────────────────────────────────────────────────────────────────

/** The bot's own new reports that the clan would want and does not have. */
function unshared(ctx: Ctx): CovertRecord[] {
  const c = ctx.b.clan;
  if (!c) return [];
  const filed = new Set((clanOf(ctx)?.sharedReports ?? []).map((r) => r.record.id));
  const wanted = new Set([
    ...enemies(ctx.b).map((e) => e.id),
    ...c.revengeBoard.map((r) => r.onId),
    ...ctx.b.revenges.against.map((r) => r.playerId),
  ]);
  return (ctx.b.covert as CovertRecord[]).filter((r) => shareable(r) && r.outcome !== undefined && wanted.has(r.targetId) && !filed.has(r.id));
}

/** Everything this bot has put into the clan against everything it still holds. */
function drained(ctx: Ctx): boolean {
  const given = clanOf(ctx)?.memberLedger[myId(ctx)]?.deposited;
  if (!given) return false;
  const sum = (f: (r: ClanResource) => number) => (["gold", ...RESOURCES] as ClanResource[]).reduce((s, r) => s + f(r), 0);
  return sum((r) => given[r]) > DRAINED_GIVEN_TIMES_HELD * sum((r) => heldOf(ctx, r));
}

/** What the bot would put toward the next work today, within its daily cap. */
function contribution(ctx: Ctx): { what: ClanResource; amount: number }[] {
  const c = ctx.b.clan;
  const rec = clanOf(ctx);
  if (!c || !rec || c.works.storage.level < 1 || goldShort(ctx).short > 0) return [];
  const work = nextWork(rec);
  const cost = work && workCost(rec, work);
  if (!cost) return [];
  return WORK_RES.map((what) => {
    const lacking = (what === "gold" ? cost.gold : cost.each) - c.storage[what].held;
    return { what, amount: Math.floor(Math.min(lacking, depositRoom(ctx, what), c.storage[what].cap - c.storage[what].held)) };
  }).filter((x) => x.amount >= MIN_DEPOSIT);
}

// ── The playbooks ───────────────────────────────────────────────────────────

export const clanMember = [
  play(53, {
    // A judgement, and rare. Never offered on the rules alone, never to a bot
    // sworn to its clan, and never while the clan owes reparations.
    want: (ctx) => {
      const c = ctx.b.clan;
      if (!ctx.llmUp || !c || c.isBotClan || ctx.bot.spokenFor) return 0;
      if (reparationsUntil(ctx) > 0 || ctx.b.you.clanDepartures >= CHURN.MAX_DEPARTURES_PER_ERA - 1) return 0;
      return drained(ctx) ? 20 : 0;
    },
    run: async (ctx, params) => {
      const c = ctx.b.clan;
      if (!c || !ctx.llmUp || params?.confirm !== true || c.isBotClan || reparationsUntil(ctx) > 0) return NO;
      if (!(await ctx.act.ok("clanLeave"))) return NO;
      await ctx.refresh();
      return did(`left ${c.name}; what it gave stays there`);
    },
  }),

  play(54, {
    want: (ctx) => (openOrders(ctx).some((o) => !worksStrike(o) && !clanRevengeStrike(o)) ? 88 : 0),
    run: async (ctx) => {
      const notes: string[] = [];
      for (const o of openOrders(ctx)) {
        if (ctx.act.spent) break;
        // Shelling a work and delivering a clan revenge have playbooks of their own (63, 64).
        if (worksStrike(o) || clanRevengeStrike(o)) continue;
        const note = await obey(ctx, o);
        if (note) notes.push(note);
      }
      return notes.length ? did(notes.join("; ")) : NO;
    },
  }),

  play(55, {
    want: (ctx) => (contribution(ctx).length ? 45 : 0),
    run: async (ctx) => {
      const put: string[] = [];
      for (const { what } of contribution(ctx)) {
        if (ctx.act.spent) break;
        // Measured again each time: the last deposit changed what Storage holds.
        const amount = contribution(ctx).find((x) => x.what === what)?.amount ?? 0;
        const n = await deposit(ctx, what, amount, false);
        if (n > 0) put.push(`${n} ${what}`);
      }
      if (!put.length) return NO;
      const back = ctx.b.clan?.mine.gold.withdrawable ?? 0;
      return did(`deposited ${put.join(", ")} toward the works (may draw back ${back} gold)`);
    },
  }),

  play(56, {
    want: (ctx) => (goodsAsks(ctx).length ? 50 : 0),
    run: async (ctx, params) => {
      const notes: string[] = [];
      // One chance in N, by character. The dice are rolled once for each
      // request and remembered, so a refusal is not asked again every login.
      const grants = (oneIn: number): boolean => Math.floor(ctx.rng() * Math.max(1, oneIn)) === 0;
      const poor = goldShort(ctx).short > 0; // a bot short of gold itself has none to give

      // A request an LLM read in a letter: an ally's, or a clanmate's outside the hall.
      const toId = text(params?.toId);
      if (toId && isClanRes(params?.what) && (isClanmate(ctx.b, toId) || isAlly(ctx.b, toId))) {
        const key = `${toId}:${dayOf(tick(ctx.b))}`;
        if (!remembers(ctx, "aidRolled", key)) {
          remember(ctx, "aidRolled", key);
          const what = params.what;
          if (!(poor && what === "gold") && grants(isClanmate(ctx.b, toId) ? ctx.char.clanmateOneIn : ctx.char.allyOneIn)) {
            const n = await give(ctx, toId, what, int(params?.amount, AID_DEFAULT_GOLD));
            if (n > 0) notes.push(`sent ${n} ${what} to ${ladderRow(ctx.b, toId)?.name ?? "a friend"}`);
          }
        }
      }

      for (const ask of goodsAsks(ctx)) {
        if (ctx.act.spent) break;
        remember(ctx, "aidRolled", ask.id);
        const what = isClanRes(ask.what) ? ask.what : "gold";
        if ((poor && what === "gold") || !grants(ctx.char.clanmateOneIn)) continue;
        const wanted = ask.amount ?? AID_DEFAULT_GOLD;
        const n = await give(ctx, ask.byId, what, wanted);
        if (n <= 0) continue;
        // Marked, so no second clanmate answers the same need; closed when it is met in full.
        await ctx.act.ok("clanAskAnswer", { askId: ask.id, ...(n >= wanted ? { close: "1" } : {}) });
        notes.push(`sent ${n} ${what} to ${ctx.b.clan?.members.find((m) => m.id === ask.byId)?.name ?? "a clanmate"}`);
      }
      return notes.length ? did(notes.join("; ")) : NO;
    },
  }),

  play(57, {
    want: (ctx) => (unshared(ctx).length ? 40 : 0),
    run: async (ctx) => {
      const audience = ctx.b.clan?.allies.length ? "allies" : "clan";
      let n = 0;
      for (const r of unshared(ctx).slice(0, REPORTS_SHARED_PER_LOGIN)) {
        if (ctx.act.spent) break;
        if (await ctx.act.ok("clanShareReport", { reportId: r.id, with: audience })) n++;
      }
      return n ? did(`shared ${n} report${n === 1 ? "" : "s"} with the ${audience === "allies" ? "clan and its allies" : "clan"}`) : NO;
    },
  }),

  play(58, {
    want: (ctx) => {
      if (!atWar(ctx.b)) return 0;
      // A war blow opens a revenge like any raid, so it keeps the raiding
      // round's stand-downs: the shield, four revenges, our own clock.
      if (!raidingHalt(ctx) && (ctx.llmUp || pressTarget(ctx))) return 55;
      // Otherwise the rules only scout.
      return canScout(ctx) && toScout(ctx).length > 0 ? 35 : 0;
    },
    run: async (ctx, params) => {
      // An LLM names the target. On the rules alone the bot attacks only under
      // a "press" order, and then only a garrison too thin to cost it regulars.
      const targetId = ctx.llmUp ? text(params?.targetId) || (pressing(ctx) ? pressTarget(ctx)?.id : undefined) : pressTarget(ctx)?.id;
      const ordered = ctx.llmUp && Boolean(text(params?.targetId));
      if (targetId && !standingDown(ctx) && (ordered || !raidingHalt(ctx)) && isEnemy(ctx.b, targetId) && reachable(ctx, targetId)) {
        const mode = ["raid", "siege", "bombard"].includes(text(params?.mode)) ? text(params?.mode) : "raid";
        if (await ctx.act.ok("attack", { targetId, mode })) {
          const orderId = text(params?.orderId);
          if (orderId) await ctx.act.ok("clanOrderAnswer", { orderId, answer: "done" });
          await ctx.refresh();
          return did(`struck ${ladderRow(ctx.b, targetId)?.name ?? "an enemy"} (${mode}) for the war tally`);
        }
      }
      // What costs no regulars: a fresh report on the enemy the clan knows least about.
      const target = toScout(ctx).sort((a, b) => lastScouted(ctx, a.id) - lastScouted(ctx, b.id) || a.score - b.score)[0];
      const note = target ? await scoutAndShare(ctx, target.id) : null;
      return note ? did(note) : NO;
    },
  }),

  play(59, {
    want: (ctx) => {
      if (overLimit(ctx)) return 85;
      if (sheltering(ctx)) return 45; // keep the goods in and the screen full
      return atWar(ctx.b) && warRevengesAgainst(ctx.b) > 0 ? 40 : 0;
    },
    run: async (ctx, params) => {
      const open = revengesAgainst(ctx.b);
      const now = tick(ctx.b);
      // Below the limit an LLM may choose a posture for the day. It does not
      // override the leadership's, and it lapses if no LLM renews it.
      if (!overLimit(ctx) && !posture(ctx)?.ordered && ctx.llmUp && typeof params?.standDown === "boolean") {
        setPosture(ctx, { what: params.standDown ? "shelter" : "press", untilTick: now + DAY });
      }
      if (!sheltering(ctx)) {
        return standingDown(ctx) ? did(`${open} revenges stand against it: not attacking, as ordered`) : NO;
      }

      // Hiding: shelter everything, a full screen, the wall mended. The army
      // is left tired on purpose: a tired garrison yields to all but a revenge.
      const notes: string[] = [];
      let sheltered = await bankAllGold(ctx);
      for (const r of RESOURCES) sheltered += await bankAll(ctx, r);
      if (sheltered > 0) notes.push("sheltered gold and goods");
      let hired = 0;
      for (const arm of ARMS) hired += await hire(ctx, arm, "light", screenRoom(ctx, arm));
      if (hired > 0) notes.push(`hired ${hired} sellswords as a screen`);
      if (me(ctx.b).wallIntegrity < 1 && (await mendWalls(ctx))) notes.push("mended the wall");
      return did(`${open} revenges stand against it: no attacks, no resting${notes.length ? `; ${notes.join(", ")}` : ""}`);
    },
  }),

  play(60, {
    want: (ctx) => {
      if (supportAsks(ctx).length) return 80;
      return canSpy(ctx) && grudgeTargets(ctx).length ? 35 : 0;
    },
    run: async (ctx, params) => {
      // From the appointment: the softening itself, minutes before the blow.
      const targetId = text(params?.targetId);
      if (targetId) return soften(ctx, targetId);

      const notes: string[] = [];
      const now = tick(ctx.b);
      for (const ask of supportAsks(ctx)) {
        if (ctx.act.spent) break;
        remember(ctx, "supported", ask.id);
        const target = ask.targetId!;
        const holder = ctx.b.clan?.members.find((m) => m.id === ask.byId)?.name ?? "a clanmate";
        if (ask.atTick && ask.atTick >= now) {
          ctx.db.addAppointment({
            id: `support:${ask.id}`,
            botId: ctx.bot.botId,
            atTick: ask.atTick,
            kind: "support-striker",
            payload: { targetId: target, askId: ask.id, strikeTick: ask.atTick + 1 },
          });
          notes.push(`will soften ${ladderRow(ctx.b, target)?.name ?? "the target"} at tick ${ask.atTick} for ${holder}`);
        }
        await ctx.act.ok("clanAskAnswer", { askId: ask.id });
        // What needs no timing is done now: a report for whoever strikes.
        const scouted = scoutedLately(ctx, target) ? null : await scoutAndShare(ctx, target);
        if (scouted) notes.push(scouted);
      }

      // A grudge past the help mark: spies at that ruler, for whoever holds a
      // revenge on them. Spies only, at full patience, so it costs no revenge.
      for (const row of grudgeTargets(ctx)) {
        if (ctx.act.spent || !canSpy(ctx)) break;
        if (!(await spyOn(ctx, row.playerId, SOFTENING[0]))) continue;
        const softened = ctx.db.get<Record<string, number>>(ctx.bot.botId, "grudgeSoftened", {});
        ctx.db.set(ctx.bot.botId, "grudgeSoftened", { ...softened, [row.playerId]: now });
        notes.push(`undermined ${row.name}'s wall (${row.grudge} attacks remembered)`);
      }
      return notes.length ? did(notes.join("; ")) : NO;
    },
  }),

  play(61, {
    want: (ctx) => {
      const c = ctx.b.clan;
      return c && c.members.length > 1 && !standingDown(ctx) && unannounced(ctx).length ? 70 : 0;
    },
    run: async (ctx) => {
      const c = ctx.b.clan;
      if (!c || c.members.length < 2 || standingDown(ctx)) return NO;
      const notes: string[] = [];
      for (const r of unannounced(ctx)) {
        if (ctx.act.spent) break;
        const now = tick(ctx.b);
        // Supporters land at T; this bot strikes at T + 1, inside the window.
        const lead = SUPPORT_LEAD_TICKS[0] + Math.floor(ctx.rng() * (SUPPORT_LEAD_TICKS[1] - SUPPORT_LEAD_TICKS[0] + 1));
        const atTick = Math.min(now + lead, r.expiresAtTick - SUPPORT_MARGIN - 1);
        const reply = await ctx.act.cmd("clanAsk", {
          kind: "support",
          targetId: r.playerId,
          atTick,
          forTicks: atTick - now + SUPPORT_MARGIN,
          text: `I hold a revenge on ${r.name}. Soften them at tick ${atTick}; I strike ten minutes after. The window closes at tick ${r.expiresAtTick}.`,
        });
        if (!reply.ok || !reply.id) break; // three requests at most stand before the clan
        ctx.db.addAppointment({
          id: `revenge:${reply.id}`,
          botId: ctx.bot.botId,
          atTick: atTick + 1,
          kind: "revenge-strike",
          payload: { targetId: r.playerId, askId: reply.id },
        });
        const kept = announced(ctx).filter((a) => a.atTick + 1 >= now && a.targetId !== r.playerId);
        ctx.db.set(ctx.bot.botId, "announced", [...kept, { targetId: r.playerId, askId: reply.id, atTick }]);
        notes.push(`called the clan to soften ${r.name} at tick ${atTick}; striking at ${atTick + 1}`);
      }
      if (notes.length) await ctx.refresh();
      return notes.length ? did(notes.join("; ")) : NO;
    },
  }),

  play(62, {
    want: (ctx) => {
      const c = ctx.b.clan;
      if (!c || c.members.length < 2 || goldShort(ctx).short < ASK_MIN_GOLD) return 0;
      return drawable(ctx) > 0 || !myOpenAsk(ctx, "goods") ? 65 : 0;
    },
    run: async (ctx) => {
      const rec = clanOf(ctx);
      if (!ctx.b.clan || !rec) return NO;
      const notes: string[] = [];
      let { short, why } = goldShort(ctx);
      if (short < ASK_MIN_GOLD) return NO;
      // Storage first: a withdrawal loses far less to the levy than a gift does.
      const draw = Math.min(drawable(ctx), Math.ceil(short / Math.max(0.1, 1 - withdrawTax(rec))));
      if (draw > 0 && (await ctx.act.ok("clanWithdraw", { what: "gold", amount: draw }))) {
        await ctx.refresh();
        notes.push(`drew ${draw} gold from Storage for ${why}`);
        ({ short, why } = goldShort(ctx));
      }
      if (short >= ASK_MIN_GOLD && !myOpenAsk(ctx, "goods")) {
        const asked = await ctx.act.ok("clanAsk", { kind: "goods", what: "gold", amount: short, text: `Gold for ${why}.` });
        if (asked) notes.push(`asked the clan for ${short} gold for ${why}`);
      }
      return notes.length ? did(notes.join("; ")) : NO;
    },
  }),

  play(63, {
    // Only on the leader's own order: each shelling hands that clan two
    // revenges, and they can fall on any member.
    want: (ctx) => (openOrders(ctx).some((o) => worksStrike(o) && o.byId === ctx.b.clan?.leaderId) ? 75 : 0),
    run: async (ctx) => {
      const c = ctx.b.clan;
      if (!c) return NO;
      for (const o of openOrders(ctx).filter((x) => worksStrike(x) && x.byId === c.leaderId)) {
        const clanId = orderedClan(ctx, o);
        const war = c.wars.find((w) => w.clanId === clanId);
        if (!war || war.truce !== "none" || !canBombard(ctx)) {
          // No such war, a truce (bots do not break one), or no crewed trebuchets.
          await answer(ctx, o, "declined");
          continue;
        }
        if (!war.hot) {
          await answer(ctx, o, "accepted"); // their Beacon still burns; try again next login
          continue;
        }
        if (await ctx.act.ok("clanBombard", { clanId: war.clanId, which: o.what })) {
          await answer(ctx, o, "done");
          await ctx.refresh();
          return did(`bombarded the ${o.what} of ${war.name}, as the leader ordered`);
        }
        await answer(ctx, o, "accepted");
      }
      return NO;
    },
  }),

  play(64, {
    want: (ctx) => {
      if (!deliverable(ctx).length || me(ctx.b).turnsAvailable < 10) return 0;
      if (openOrders(ctx).some(clanRevengeStrike)) return 75;
      // Unordered, it is a judgement about the bot's own regulars.
      return ctx.llmUp && !standingDown(ctx) ? 50 : 0;
    },
    run: async (ctx, params) => {
      const clans = deliverable(ctx);
      if (!clans.length) return NO;
      const order = openOrders(ctx).find(clanRevengeStrike);
      if (!order && !ctx.llmUp) return NO;
      const named = order?.targetId ?? text(params?.targetId);
      const inReach = clans.flatMap((id) => softTargets(ctx, id));
      const target = inReach.find((r) => r.id === named) ?? (named ? undefined : inReach[0]);
      if (!target) return NO;
      if (!(await ctx.act.ok("attack", { targetId: target.id, mode: "revenge" }))) return NO;
      if (order) await answer(ctx, order, "done");
      await ctx.refresh();
      return did(`delivered the clan's revenge on ${target.name}`);
    },
  }),

  play(65, {
    want: (ctx) => {
      const until = reparationsUntil(ctx);
      if (!until) return 0;
      const leaving = clanOf(ctx)?.pendingExits?.some((x) => x.id === myId(ctx) && !x.byId);
      return leaving || ctx.db.get<number>(ctx.bot.botId, "reparationsUntil", 0) !== until ? 60 : 0;
    },
    run: async (ctx) => {
      const until = reparationsUntil(ctx);
      if (!until) return NO;
      // Remembered, so leaving and vacation wait until the debt is paid.
      ctx.db.set(ctx.bot.botId, "reparationsUntil", until);
      const leaving = clanOf(ctx)?.pendingExits?.some((x) => x.id === myId(ctx) && !x.byId);
      const stayed = leaving ? await ctx.act.ok("clanStay") : false;
      const hours = Math.ceil((until - tick(ctx.b)) / 6);
      return did(`paying reparations for ${hours} more hours: producing as before, not leaving${stayed ? " (called off its departure)" : ""}`);
    },
  }),
];

/** Carry out one order, and answer it. Returns a line for the log. */
async function obey(ctx: Ctx, o: Order): Promise<string | null> {
  const c = ctx.b.clan;
  const rec = clanOf(ctx);
  if (!c || !rec) return null;
  const decline = async (why: string) => ((await answer(ctx, o, "declined")) ? `declined an order (${o.kind}): ${why}` : null);
  const now = tick(ctx.b);

  switch (o.kind) {
    case "deposit":
      return obeyDeposit(ctx, o);

    case "build": {
      // Whoever gives the word pays what Storage cannot, from their own purse.
      if (o.toId !== myId(ctx) || !isWork(o.what)) return null;
      if (!c.leadership) return decline("it holds no seat");
      const work = o.what;
      const cost = workCost(rec, work);
      if (!cost || !clanBuildFunding(rec, me(ctx.b), cost).affordable) return decline("the pool and its purse fall short");
      try {
        buildClanBuilding(rec, me(ctx.b), work);
      } catch {
        return decline("the work cannot be raised now");
      }
      if (!(await ctx.act.ok("clanBuild", { which: work }))) return null;
      await answer(ctx, o, "done");
      await ctx.refresh();
      return `raised the clan's ${work} to ${ctx.b.clan?.works[work].level ?? "the next level"}, as ordered`;
    }

    case "scout": {
      if (!o.targetId) return decline("no target named");
      const note = await scoutAndShare(ctx, o.targetId);
      if (!note) return canScout(ctx) ? null : decline("no scouts to send");
      await answer(ctx, o, "done");
      return `${note}, as ordered`;
    }

    case "support": {
      if (!o.targetId) return decline("no target named");
      if (o.atTick && o.atTick >= now) {
        ctx.db.addAppointment({
          id: `support:${o.id}`,
          botId: ctx.bot.botId,
          atTick: o.atTick,
          kind: "support-striker",
          payload: { targetId: o.targetId, orderId: o.id, strikeTick: o.atTick + 1 },
        });
      }
      await answer(ctx, o, "accepted");
      const scouted = scoutedLately(ctx, o.targetId) ? null : await scoutAndShare(ctx, o.targetId);
      return scouted ?? `will support the strike on ${ladderRow(ctx.b, o.targetId)?.name ?? "the target"}`;
    }

    case "strike": {
      if (!o.targetId) return decline("no target named");
      if (o.myAnswer === "accepted") return null; // the appointment is already made
      const holds = ctx.b.revenges.held.some((r) => r.playerId === o.targetId);
      if (standingDown(ctx)) return decline("too many revenges stand against it");
      // A blow that is not a revenge spends regulars: a judgement, so not on the rules alone.
      if (!holds && !ctx.llmUp) return decline("nobody is here to weigh its regulars");
      ctx.db.addAppointment({
        id: `strike:${o.id}`,
        botId: ctx.bot.botId,
        atTick: o.atTick && o.atTick > now ? o.atTick : now + 1,
        kind: holds ? "revenge-strike" : "fight-clan-war",
        payload: { targetId: o.targetId, orderId: o.id },
      });
      await answer(ctx, o, "accepted");
      return `will strike ${ladderRow(ctx.b, o.targetId)?.name ?? "the target"} as ordered`;
    }

    case "posture": {
      // stand_down: no attacks. shelter: no attacks, goods in, screen full
      // (playbook 59 does the sheltering). press: attack enemy members where
      // the directives allow (playbook 58).
      if (!STANCES.includes(o.what ?? "")) return decline("no such posture");
      setPosture(ctx, { what: o.what as Stance, untilTick: o.expiresAtTick, ordered: true });
      await answer(ctx, o, "done");
      return `posture set to ${o.what}, as ordered`;
    }

    case "note":
      await answer(ctx, o, "done"); // read
      return null;
  }
  return null;
}
