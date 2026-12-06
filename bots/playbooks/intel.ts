// INTELLIGENCE — playbooks 32–38. Who is worth striking, what they hold, and
// the spies who soften them first.
//
// Two rules of the game shape everything here:
//   · a scout is never caught, so scouting costs only spy turns;
//   · a spy sent with three times the minimum turns is never caught either,
//     and a caught spy names the bot and opens a revenge against it. So spies
//     go with triple turns unless an LLM says otherwise.
//
// Whom a bot may pick as a NEW victim is decided here (`candidates`): a ruler
// 1 to 20 ranks below it on the ladder, not struck by anyone in the last 20
// turns, whose army is not two bands above its own. Only when nobody below
// qualifies does it look 1 to 5 ranks above. Rank is the measure of strength;
// the army label and the population refine it.
//
// The helpers at the top are exported: the offence, raiding and clan playbooks
// plan from the same shortlist, the same scout reports and the same missions.

import { freeHands, SPARE_HANDS } from "./economy";
import { ATTACK_REFUSAL_RATIO, MERCENARIES, SCOUTING, SIEGE_COUNTERS, SPYING, TRAINING_COSTS, covertOp } from "../../lib/constants";
import type { BuildingId, CounterType, Race } from "../../lib/constants";
import {
  covertCap,
  level,
  mercPrice,
  newEmpire,
  scoutMinimumTurns,
  scoutsNeeded,
  spyMinimumTurns,
  wonderDiscount,
  type CovertFact,
  type CovertRecord,
  type Player,
} from "../../lib/engine";
import { grudgeAgainst, isVictim, roomForVictim, scoutTurnsLeft, shunned, victims } from "../directives";
import { helpAgainst, retaliateAgainst } from "../ledger";
import type { Briefing, Ctx, Playbook } from "../types";
import {
  DAY,
  atWar,
  enemies,
  foodRunway,
  gold,
  goldReserve,
  inClan,
  isAlly,
  isClanmate,
  isEnemy,
  ladderRow,
  me,
  swornTogether,
  tick,
  underTruce,
} from "../view";
import { clanOf, hire, nextCost, raise, roomToRaise, trainSpecialists } from "./common";
import { canPay } from "./economy";
import { garrisonShort } from "./housekeeping";
import { did, int, NO, play, text } from "./kit";
import { holdingShield } from "./setup";
import { onRulesChange, rebuiltOnRules } from "../../lib/constants/rules";

// ── Thresholds (placeholders for the owner to tune) ─────────────────────────

/** Rulers kept on the shortlist. */
export const SHORTLIST_SIZE = 6;
/** The shortlist is rebuilt when it is older than this many ticks (12 hours). */
const SHORTLIST_STALE_TICKS = 72;
/** A new victim is looked for this many ranks below the bot on the ladder. */
export const RANKS_BELOW = 20;
/** With nobody below worth taking, it looks this many ranks above. */
export const RANKS_ABOVE = 5;
/** A ruler struck by anyone within this many ticks is taken to be looted already. */
export const LOOTED_TICKS = 20;
/** A candidate whose army label is this many bands above the bot's own is left alone. */
export const LABEL_BANDS_TOO_STRONG = 2;
/** A realm with fewer people than this share of the bot's own has nothing worth carrying. */
export const THIN_REALM_SHARE = 0.25;
/** A scout report is trusted for planning for this many ticks (6 hours). */
export const SCOUT_FRESH_TICKS = 36;
/** Just before a strike a report must be this new (1 hour) or the target is read again. */
export const RECON_FRESH_TICKS = 6;
/** Pre-strike recon runs when the bot's own strike is due within this many ticks (2 hours). */
const RECON_LEAD_TICKS = 12;
/** Scouts ride with this multiple of their minimum turns; the game takes turns up to double in place of scouts. */
const SCOUT_TURN_MULTIPLE = 2;
/** A thrifty party rides on the bare minimum of turns, with this share of the scouts a sure report needs. */
const THRIFTY_SCOUT_SHARE = 0.8;
/** What a raider needs to know before a blow, cheapest first: the goods, the gold, the army. */
export const RAID_OPS = ["survey_resources", "survey_gold", "map_army"] as const;
/** Scouts assumed on a target's watch when no report has counted them. */
const ASSUMED_SCOUTS_ON_WATCH = 25;
/** Extra scouts sent over the estimate, for the Lodge, research and Beacon the bot cannot see. */
const WATCH_MARGIN = 1.25;
/** Spies get this multiple of their minimum turns. At the game's maximum (triple) nobody is caught. */
export let SPY_TURN_MULTIPLE = SPYING.PATIENCE.MAX_MULTIPLE;
onRulesChange(() => {
  SPY_TURN_MULTIPLE = SPYING.PATIENCE.MAX_MULTIPLE;
});
/** Spy turns a spy mission leaves in the pool, so a scout can still ride before a strike. */
const SPY_TURN_RESERVE = 20;
/** The same wrecking mission is not repeated on one target inside this many ticks (6 hours). */
const SPY_REPEAT_TICKS = 36;
/** A watch of this many scouts is worth blinding before other missions. */
const BLIND_WATCH_AT = 50;
/** The corps is trained toward this share of each arm's cap. */
const CORPS_SHARE = 0.6;
/** Spies or scouts trained in one login, so the purse is not emptied at once. */
const CORPS_BATCH = 2;
/** The purse must hold this many times a corps purchase before it is made. */
const CORPS_GOLD_MULTIPLE = 3;
/** The Guild and the Lodge are raised no higher than this on the rules alone. */
const CORPS_HOUSE_LEVEL = 5;

// ── Reaching a target ───────────────────────────────────────────────────────

type LadderRow = Briefing["ladder"][number];

/**
 * Why this ruler cannot be touched right now, or null. `how` is what is being
 * sent: scouts only look, so an alliance or a truce does not stop them.
 */
export function outOfReach(ctx: Ctx, targetId: string, how: "army" | "spy" | "scout"): string | null {
  const row = ladderRow(ctx.b, targetId);
  if (!row) return "no such ruler on the ladder";
  if (row.you) return "that is the bot itself";
  if (isClanmate(ctx.b, targetId)) return "a clanmate";
  if (swornTogether(ctx.b, targetId)) return "sworn to the same banner";
  if (row.shielded) return "under a shield";
  if (row.onVacation) return "away from the world";
  if (how !== "scout") {
    if (isAlly(ctx.b, targetId)) return "an ally";
    if (underTruce(ctx.b, targetId)) return "under a truce";
  }
  return null;
}

/** The ladder's army words, weakest first, and the most of a realm each can mean. */
const LABELS = ["None", "Weak", "Moderate", "Strong", "Heavy"];
const LABEL_SHARE_AT_MOST = [0.05, 0.15, 0.3, 0.5, 1];
export const labelRank = (label: string): number => Math.max(0, LABELS.indexOf(label));

/** The most soldiers a ruler can have, read off the public ladder alone. */
export function headsAtMost(row: LadderRow): number {
  return Math.ceil(row.population * LABEL_SHARE_AT_MOST[labelRank(row.troops)]);
}

/** The label estimate: the soldiers a ruler most likely has, taken as the middle of its label's band. */
export function headsLikely(row: LadderRow): number {
  const band = labelRank(row.troops);
  const low = band === 0 ? 0 : LABEL_SHARE_AT_MOST[band - 1];
  return Math.ceil((row.population * (low + LABEL_SHARE_AT_MOST[band])) / 2);
}

// ── The shortlist ───────────────────────────────────────────────────────────

export interface Target {
  id: string;
  name: string;
  rank: number;
  /** Their score over the bot's. */
  ratio: number;
  troops: string;
  population: number;
  enemy: boolean;
  /** The bot holds an open revenge on them. */
  revenge: boolean;
  /** The bot is already living off them. */
  victim: boolean;
  grudge: number;
  /** Why they are on the list, in a few words. */
  why: string;
  weight: number;
}

/**
 * Rulers the bot could take as a NEW victim, best first. From 1 to RANKS_BELOW
 * ranks below it; from 1 to RANKS_ABOVE ranks above only when nobody below
 * qualifies. Left out: anyone it cannot reach, anyone struck within
 * LOOTED_TICKS, an army label LABEL_BANDS_TOO_STRONG bands above its own, a
 * realm too thin to carry anything, and a victim it has dropped. Among those
 * left, the weaker army comes first and then the larger realm.
 */
export function candidates(ctx: Ctx): LadderRow[] {
  const mine = ladderRow(ctx.b, ctx.b.empire.id);
  if (!mine) return [];
  const now = tick(ctx.b);
  const myLabel = labelRank(mine.troops);
  const held = new Set(victims(ctx).map((v) => v.id));
  const fits = (row: LadderRow): boolean =>
    !outOfReach(ctx, row.id, "army") &&
    !held.has(row.id) &&
    !shunned(ctx, row.id) &&
    !(row.lastAttackedTick !== null && now - row.lastAttackedTick < LOOTED_TICKS) &&
    labelRank(row.troops) - myLabel < LABEL_BANDS_TOO_STRONG &&
    row.population >= mine.population * THIN_REALM_SHARE &&
    // The game's own captains refuse a ruler this far above.
    row.score / Math.max(1, mine.score) < ATTACK_REFUSAL_RATIO;
  const best = (a: LadderRow, b: LadderRow) => labelRank(a.troops) - labelRank(b.troops) || b.population - a.population;
  const below = ctx.b.ladder.filter((r) => r.rank > mine.rank && r.rank <= mine.rank + RANKS_BELOW && fits(r));
  if (below.length) return below.sort(best);
  return ctx.b.ladder.filter((r) => r.rank < mine.rank && r.rank >= mine.rank - RANKS_ABOVE && fits(r)).sort(best);
}

/**
 * Rulers worth striking, best first: those the bot has cause against (a war,
 * a held revenge, a grudge, a victim it already lives off) and the candidates
 * for a new victim. A held revenge reaches anyone, as the game allows.
 */
export function shortlist(ctx: Ctx, limit = SHORTLIST_SIZE): Target[] {
  const mine = Math.max(1, ctx.b.empire.score);
  const myLabel = labelRank(ladderRow(ctx.b, ctx.b.empire.id)?.troops ?? "Moderate");
  const fresh = candidates(ctx).map((r) => r.id);
  const out: Target[] = [];
  for (const row of ctx.b.ladder) {
    if (outOfReach(ctx, row.id, "army")) continue;
    const ratio = row.score / mine;
    if (!row.iHoldRevenge && ratio >= ATTACK_REFUSAL_RATIO) continue;
    const enemy = isEnemy(ctx.b, row.id);
    const grudge = grudgeAgainst(ctx, row.id);
    const victim = isVictim(ctx, row.id);
    const place = fresh.indexOf(row.id);
    if (!enemy && !row.iHoldRevenge && !victim && grudge <= ctx.char.grudgeHelpAt && place < 0) continue;
    const reasons: string[] = [];
    let weight = 5 * (myLabel - labelRank(row.troops)) + (place >= 0 ? Math.max(0, 10 - place) : 0);
    if (enemy) (weight += 100), reasons.push("at war");
    if (row.iHoldRevenge) (weight += 60), reasons.push("revenge held");
    if (grudge > ctx.char.grudgeRetaliateAt) (weight += 40), reasons.push(`grudge ${grudge}`);
    else if (grudge > ctx.char.grudgeHelpAt) (weight += 15), reasons.push(`grudge ${grudge}`);
    if (victim) (weight += 30), reasons.push("a victim already");
    if (!reasons.length) reasons.push(row.rank > (ladderRow(ctx.b, ctx.b.empire.id)?.rank ?? 0) ? "ranked below" : "ranked just above");
    out.push({
      id: row.id,
      name: row.name,
      rank: row.rank,
      ratio,
      troops: row.troops,
      population: row.population,
      enemy,
      revenge: row.iHoldRevenge,
      victim,
      grudge,
      why: reasons.join(", "),
      weight,
    });
  }
  return out.sort((a, b) => b.weight - a.weight).slice(0, limit);
}

// ── Scout reports ───────────────────────────────────────────────────────────

/** One scout report on one ruler, as it was told. */
export interface Sighting {
  op: string;
  tick: number;
  reliability: number;
  facts: CovertFact[];
  /** The game's id for the report, for sharing it with the clan. Empty when it came from the ledger. */
  reportId: string;
}

type Sightings = Record<string, Sighting>;
const intelKey = (targetId: string) => `intel:${targetId}`;

const isScoutReport = (c: CovertRecord): boolean => c.arm === "scout" && c.side !== "suffered" && c.outcome === "report";

/** Every scout report in this briefing: the bot's own and those the clan shared. */
function reportsInBriefing(ctx: Ctx): CovertRecord[] {
  const own = (ctx.b.covert as CovertRecord[]).filter(isScoutReport);
  const shared = (ctx.b.clan?.sharedReports ?? []).map((s) => s.record as CovertRecord).filter(isScoutReport);
  return [...own, ...shared];
}

/** The last scout report on a ruler that housekeeping filed in the ledger, or null. */
export function lastScoutReport(ctx: Ctx, targetId: string): Sighting | null {
  const row = ctx.db.ledgerRow(ctx.bot.botId, targetId);
  const s = row?.lastScout as { op?: string; reliability?: number | null; facts?: CovertFact[] } | null | undefined;
  if (!row || !s?.op) return null;
  return { op: s.op, tick: row.lastScoutTick, reliability: s.reliability ?? SCOUTING.MIN_RELIABILITY, facts: s.facts ?? [], reportId: "" };
}

/**
 * The newest report of each mission the bot knows of on one ruler: what it
 * has remembered, the ledger's last report, and anything in this briefing.
 */
export function sightings(ctx: Ctx, targetId: string): Sightings {
  const out: Sightings = { ...ctx.db.get<Sightings>(ctx.bot.botId, intelKey(targetId), {}) };
  const add = (s: Sighting) => {
    if (!out[s.op] || out[s.op].tick <= s.tick) out[s.op] = s;
  };
  const filed = lastScoutReport(ctx, targetId);
  if (filed) add(filed);
  for (const c of reportsInBriefing(ctx)) {
    if (c.targetId !== targetId) continue;
    add({ op: c.opId, tick: c.tick, reliability: c.reliability ?? SCOUTING.MIN_RELIABILITY, facts: c.facts ?? [], reportId: c.id });
  }
  return out;
}

/** Keep every scout report in this briefing, so a later login can still plan from it. */
export function rememberReports(ctx: Ctx): void {
  for (const targetId of new Set(reportsInBriefing(ctx).map((c) => c.targetId))) {
    ctx.db.set(ctx.bot.botId, intelKey(targetId), sightings(ctx, targetId));
  }
}

type Tiers = { light: number; medium: number; heavy: number };

/** What the scouts have told the bot about one ruler. Any part may be missing. */
export interface Picture {
  army?: {
    tick: number;
    reliability: number;
    footmen: Tiers;
    archers: Tiers;
    cavalry: Tiers;
    regulars: number;
    sellswords: number;
    stamina: number;
    scouts: number;
  };
  /** Goods lying outside the storehouses: what a raid can carry. */
  goods?: { tick: number; outside: number };
  /** Gold outside the vault: what a castle attack can carry. */
  gold?: { tick: number; reach: number };
  walls?: { tick: number; level: number; soundness: number; counters: Partial<Record<CounterType, number>> };
  orders?: { tick: number; sallies: boolean };
}

/** Every number in a report line, in order. Reports print "12,400" and "62 / 100". */
const numbers = (s: string | undefined): number[] => ((s ?? "").replace(/,/g, "").match(/\d+(\.\d+)?/g) ?? []).map(Number);
const first = (s: string | undefined): number => numbers(s)[0] ?? 0;

/** The bot's picture of a ruler from reports no older than `maxAge` ticks. */
export function picture(ctx: Ctx, targetId: string, maxAge = SCOUT_FRESH_TICKS): Picture {
  const now = tick(ctx.b);
  const seen = sightings(ctx, targetId);
  const fresh = (op: string): Sighting | undefined => (seen[op] && now - seen[op].tick <= maxAge ? seen[op] : undefined);
  const line = (s: Sighting, label: string) => s.facts.find((f) => f.label === label);
  const pic: Picture = {};

  const army = fresh("map_army");
  if (army) {
    const arm = (label: string): Tiers => {
      const [light = 0, medium = 0, heavy = 0] = numbers(line(army, label)?.note);
      return { light, medium, heavy };
    };
    const footmen = arm("Footmen");
    const archers = arm("Archers");
    const cavalry = arm("Cavalry");
    const heads = (t: Tiers) => t.light + t.medium + t.heavy;
    pic.army = {
      tick: army.tick,
      reliability: army.reliability,
      footmen,
      archers,
      cavalry,
      regulars: heads(footmen) + heads(archers) + heads(cavalry),
      sellswords: first(line(army, "Sellswords")?.value),
      stamina: first(line(army, "Stamina")?.value),
      scouts: first(line(army, "Scouts on watch")?.value),
    };
  }

  const goods = fresh("survey_resources");
  if (goods) pic.goods = { tick: goods.tick, outside: goods.facts.reduce((sum, f) => sum + first(f.note), 0) };

  const purse = fresh("survey_gold");
  if (purse) pic.gold = { tick: purse.tick, reach: first(line(purse, "Within a raider's reach")?.value) };

  const walls = fresh("map_defences");
  if (walls) {
    const counters: Partial<Record<CounterType, number>> = {};
    for (const [id, spec] of Object.entries(SIEGE_COUNTERS) as [CounterType, { name: string }][]) {
      const f = line(walls, spec.name);
      if (f) counters[id] = first(f.value);
    }
    pic.walls = {
      tick: walls.tick,
      level: first(line(walls, "Walls")?.value),
      soundness: first(line(walls, "Soundness")?.value) / 100,
      counters,
    };
  }

  const orders = fresh("map_orders");
  if (orders) pic.orders = { tick: orders.tick, sallies: line(orders, "Sally")?.value === "They ride out" };
  return pic;
}

/**
 * A stand-in for a ruler the bot cannot see: a realm of their public size and
 * race, filled in with whatever the scouts reported. It exists so the game's
 * own functions (scouts needed, spies needed, a battle) can be run against a
 * target instead of repeating their formulas here. What no report covers is
 * assumed: no troops, a watch of ASSUMED_SCOUTS_ON_WATCH, a wall like the
 * bot's own. With `wary`, every reported count is raised by the report's
 * margin of error.
 */
export function standIn(ctx: Ctx, targetId: string, pic: Picture = picture(ctx, targetId), wary = false): Player {
  const row = ladderRow(ctx.b, targetId);
  const p = newEmpire({ id: targetId, name: row?.name ?? "?", race: (row?.race ?? "human") as Race });
  const own = me(ctx.b);
  const up = wary && pic.army ? 2 - pic.army.reliability : 1;
  const raised = (t: Tiers): Tiers => ({ light: Math.round(t.light * up), medium: Math.round(t.medium * up), heavy: Math.round(t.heavy * up) });
  const none: Tiers = { light: 0, medium: 0, heavy: 0 };
  p.army.footmen = raised(pic.army?.footmen ?? none);
  p.army.archers = raised(pic.army?.archers ?? none);
  p.army.cavalry = raised(pic.army?.cavalry ?? none);
  // A report counts sellswords as one figure. They are stood in the line as
  // light troops, spread over the arms as the regulars are.
  const hired = Math.round((pic.army?.sellswords ?? 0) * up);
  const regulars = Math.max(1, pic.army?.regulars ?? 1);
  const heads = (t: Tiers) => t.light + t.medium + t.heavy;
  const share = (t: Tiers) => (pic.army ? heads(t) / regulars : 1 / 3);
  p.army.mercenaries.footmen.light = Math.round(hired * share(pic.army?.footmen ?? none));
  p.army.mercenaries.archers.light = Math.round(hired * share(pic.army?.archers ?? none));
  p.army.mercenaries.cavalry.light = hired - p.army.mercenaries.footmen.light - p.army.mercenaries.archers.light;
  p.army.stamina = pic.army?.stamina ?? p.army.stamina;
  p.army.scouts = pic.army?.scouts ?? ASSUMED_SCOUTS_ON_WATCH;
  const soldiers = heads(p.army.footmen) + heads(p.army.archers) + heads(p.army.cavalry);
  p.idlePeasants = Math.max(0, (row?.population ?? 0) - soldiers - p.army.scouts);
  p.buildings.walls = pic.walls?.level ?? level(own, "walls");
  p.wallIntegrity = pic.walls?.soundness ?? 1;
  for (const [id, n] of Object.entries(pic.walls?.counters ?? {}) as [CounterType, number][]) p.army.siegeCounters[id] = n;
  p.shieldUntilTick = 0;
  return p;
}

// ── Missions ────────────────────────────────────────────────────────────────

const scoutsHeld = (p: Player): number => p.army.scouts + p.army.mercenaries.scouts;
const spiesHeld = (p: Player): number => p.army.spies + p.army.mercenaries.spies;
const lodge = (ctx: Ctx): number => level(me(ctx.b), "rangers_lodge");
const guild = (ctx: Ctx): number => level(me(ctx.b), "shadow_guild");

/**
 * How a scouting party is sent. `thrifty` is the raider's way: the bare
 * minimum of turns and most of the scouts a sure report needs, for a report
 * that is good enough at about half the turns.
 */
export interface ScoutOpts {
  thrifty?: boolean;
}

/**
 * Scouts to send on a mission and the turns to give them, or null when the bot
 * cannot mount it. A thrifty party, the raider's, is given no more turns than
 * are left of the day's scouting allowance.
 */
function scoutParty(ctx: Ctx, targetId: string, opId: string, opts: ScoutOpts = {}): { agents: number; turns: number } | null {
  const op = covertOp(opId);
  const p = me(ctx.b);
  if (!op || op.arm !== "scout" || lodge(ctx) < op.level || outOfReach(ctx, targetId, "scout")) return null;
  const multiple = opts.thrifty ? 1 : SCOUT_TURN_MULTIPLE;
  // Double turns stand in for scouts, so that need is priced at double turns.
  const sure = Math.ceil(scoutsNeeded(standIn(ctx, targetId), p, multiple - 1) * WATCH_MARGIN);
  const need = opts.thrifty ? Math.ceil(sure * THRIFTY_SCOUT_SHARE) : sure;
  const turnsFor = (n: number) => scoutMinimumTurns(op, n, p) * multiple;
  const pool = opts.thrifty ? Math.min(p.spyTurnsAvailable, scoutTurnsLeft(ctx)) : p.spyTurnsAvailable;
  let agents = Math.min(scoutsHeld(p), need);
  while (agents > 0 && turnsFor(agents) > pool) agents--;
  // Too thin a party comes back with nothing and the turns are lost.
  if (agents < 1 || agents < sure * SCOUTING.MIN_RELIABILITY) return null;
  return { agents, turns: turnsFor(agents) };
}

/** Whether the bot could send this scouting mission at this ruler now. */
export const canScout = (ctx: Ctx, targetId: string, opId: string, opts: ScoutOpts = {}): boolean => scoutParty(ctx, targetId, opId, opts) !== null;

/** Scouts a sure, thrifty report on this ruler would take: what a raider trains toward. */
export function scoutsWanted(ctx: Ctx, targetId: string): number {
  return Math.ceil(scoutsNeeded(standIn(ctx, targetId), me(ctx.b), 0) * WATCH_MARGIN * THRIFTY_SCOUT_SHARE);
}

/**
 * Send one scouting mission. Returns the report, or null when the bot cannot
 * mount it or the scouts came back with nothing. Scouts are never caught.
 */
export async function scout(ctx: Ctx, targetId: string, opId: string, opts: ScoutOpts = {}): Promise<Sighting | null> {
  const party = scoutParty(ctx, targetId, opId, opts);
  if (!party) return null;
  const sentAt = tick(ctx.b);
  const r = await ctx.act.cmd("covert", { targetId, op: opId, agents: party.agents, turns: party.turns });
  if (!r.ok) return null;
  await ctx.refresh();
  rememberReports(ctx);
  const s = sightings(ctx, targetId)[opId];
  return s && s.tick >= sentAt ? s : null;
}

/** The scouting missions a plan may need, most useful first, with the Lodge level each takes. */
export const RECON_OPS = ["map_army", "map_defences", "survey_resources", "survey_gold", "map_orders"] as const;

/**
 * Run each of `ops` the bot has no report of newer than `maxAge`. Returns the
 * missions that brought a report back.
 */
export async function scoutFor(
  ctx: Ctx,
  targetId: string,
  ops: readonly string[] = RECON_OPS,
  maxAge = SCOUT_FRESH_TICKS,
  opts: ScoutOpts = {},
): Promise<Sighting[]> {
  const got: Sighting[] = [];
  for (const op of ops) {
    if (ctx.act.spent) break;
    const have = sightings(ctx, targetId)[op];
    if (have && tick(ctx.b) - have.tick <= maxAge) continue;
    const s = await scout(ctx, targetId, op, opts);
    if (s) got.push(s);
  }
  return got;
}

/** File a report of the bot's own with its clan. */
export async function shareReport(ctx: Ctx, reportId: string): Promise<boolean> {
  if (!reportId || !inClan(ctx.b)) return false;
  return ctx.act.ok("clanShareReport", { reportId, with: "clan" });
}

export interface SpyResult {
  /** The spies went and did their work. */
  done: boolean;
  /** A spy was caught: the target knows who sent them and holds a revenge. */
  exposed: boolean;
  note: string;
}

/** Spies to send on a mission and the turns to give them, or null when the bot cannot mount it. */
function spyParty(
  ctx: Ctx,
  targetId: string,
  opId: string,
  opts: { spies?: number; turnsMultiple?: number; keepTurns?: number } = {},
): { agents: number; turns: number } | null {
  const op = covertOp(opId);
  const p = me(ctx.b);
  if (!op || op.arm !== "spy" || guild(ctx) < op.level || outOfReach(ctx, targetId, "spy")) return null;
  // Patience is the rule. Only an LLM may ask for less, and never for more
  // than the game will take.
  const asked = ctx.llmUp && opts.turnsMultiple ? opts.turnsMultiple : SPY_TURN_MULTIPLE;
  const multiple = Math.max(1, Math.min(SPYING.PATIENCE.MAX_MULTIPLE, asked));
  const pool = p.spyTurnsAvailable - (opts.keepTurns ?? SPY_TURN_RESERVE);
  const turnsFor = (n: number) => Math.ceil(spyMinimumTurns(op, n) * multiple);
  // At triple turns nobody is caught however few go, and every spy adds to the
  // work, so the party is as large as the turns allow.
  let agents = Math.min(spiesHeld(p), opts.spies && opts.spies > 0 ? opts.spies : Infinity);
  while (agents > 0 && turnsFor(agents) > pool) agents--;
  return agents >= 1 ? { agents, turns: turnsFor(agents) } : null;
}

/** Whether the bot could send this spy mission at this ruler now. */
export const canSpy = (ctx: Ctx, targetId: string, opId: string): boolean => spyParty(ctx, targetId, opId) !== null;

/**
 * Send one spy mission with triple the minimum turns, so nobody is caught.
 * Used for sabotage, theft and disruption alike. Returns null when the bot
 * cannot mount it or the game refused the order.
 */
export async function sabotage(
  ctx: Ctx,
  targetId: string,
  opId: string,
  opts: { spies?: number; turnsMultiple?: number; keepTurns?: number } = {},
): Promise<SpyResult | null> {
  const party = spyParty(ctx, targetId, opId, opts);
  if (!party) return null;
  const sentAt = tick(ctx.b);
  const r = await ctx.act.cmd("covert", { targetId, op: opId, agents: party.agents, turns: party.turns });
  if (!r.ok) return null;
  await ctx.refresh();
  const rec = (ctx.b.covert as CovertRecord[]).find(
    (c) => c.arm === "spy" && c.side !== "suffered" && c.opId === opId && c.targetId === targetId && c.tick >= sentAt,
  );
  const note = rec?.detail ?? r.message ?? opId;
  // With no record to read, the reply's own words say whether the spies went.
  const done = rec ? rec.outcome === "done" : !/refused/i.test(note);
  if (done) {
    const work = ctx.db.get<Record<string, number>>(ctx.bot.botId, "spywork", {});
    work[`${targetId}:${opId}`] = tick(ctx.b);
    ctx.db.set(ctx.bot.botId, "spywork", work);
  }
  return { done, exposed: Boolean(rec?.exposed), note };
}

/** Whether this mission was already run on this ruler a short while ago. */
function ranLately(ctx: Ctx, targetId: string, opId: string): boolean {
  const at = ctx.db.get<Record<string, number>>(ctx.bot.botId, "spywork", {})[`${targetId}:${opId}`];
  return at !== undefined && tick(ctx.b) - at < SPY_REPEAT_TICKS;
}

// ── Whom the bot is working against ─────────────────────────────────────────

export interface Subject {
  id: string;
  /** strike: its own planned strike · revenge: a revenge it holds · grudge: past the retaliation mark ·
   *  help: past the help mark, and a clanmate holds a revenge · war: an enemy member · victim: a ruler it lives off ·
   *  prospect: the neighbour it would take as its next victim. */
  why: "strike" | "revenge" | "grudge" | "help" | "war" | "victim" | "prospect";
}

/** The target of each strike the bot has an appointment for, soonest first. */
function plannedStrikes(ctx: Ctx): { targetId: string; atTick: number }[] {
  return ctx.db
    .appointments(ctx.bot.botId)
    .map((a) => ({ targetId: text(a.payload.targetId), atTick: a.atTick }))
    .filter((a) => a.targetId);
}

/**
 * Rulers the bot has cause to scout or to send spies at, most pressing first.
 * A grudge past the retaliation mark sends spies before any army; a grudge
 * past the help mark softens a ruler only for a clanmate who holds a revenge.
 */
export function subjects(ctx: Ctx): Subject[] {
  const out: Subject[] = [];
  const add = (id: string, why: Subject["why"]) => {
    if (id && !out.some((s) => s.id === id)) out.push({ id, why });
  };
  for (const a of plannedStrikes(ctx)) add(a.targetId, "strike");
  for (const r of ctx.b.revenges.held) add(r.playerId, "revenge");
  for (const r of retaliateAgainst(ctx)) add(r.playerId, "grudge");
  const board = ctx.b.clan?.revengeBoard ?? [];
  for (const r of helpAgainst(ctx)) if (board.some((x) => x.onId === r.playerId)) add(r.playerId, "help");
  for (const e of enemies(ctx.b).sort((a, b) => a.score - b.score)) add(e.id, "war");
  for (const v of victims(ctx)) add(v.id, "victim");
  // A neighbour is looked over only while the bot has room for another victim.
  if (!holdingShield(ctx) && roomForVictim(ctx)) {
    const next = candidates(ctx)[0];
    if (next) add(next.id, "prospect");
  }
  return out;
}

/** The first subject of the given kinds that spies can reach. */
function quarry(ctx: Ctx, kinds: Subject["why"][]): Subject | undefined {
  return subjects(ctx).find((s) => kinds.includes(s.why) && !outOfReach(ctx, s.id, "spy"));
}

/** Which wrecking mission to send at a ruler, or null when none is worth sending. */
function sabotageOp(ctx: Ctx, s: Subject): string | null {
  const pic = picture(ctx, s.id, DAY);
  // Spies cannot take a wall below half its health, so one already there is left.
  const wallWorth = !pic.walls || (pic.walls.level > 0 && pic.walls.soundness > SPYING.WALL_FLOOR + 0.02);
  const engines = !pic.walls || Object.values(pic.walls.counters).some((n) => (n ?? 0) > 0);
  const options: [string, boolean][] = [
    ["sabotage_walls", wallWorth],
    ["sabotage_battlements", engines],
    // His siege train only matters to a bot he keeps attacking.
    ["sabotage_siege", s.why === "grudge"],
  ];
  return options.find(([op, worth]) => worth && !ranLately(ctx, s.id, op) && canSpy(ctx, s.id, op))?.[0] ?? null;
}

/**
 * Which theft to send at a ruler: gold first, then goods, then fire. A victim
 * is never burnt: what its stores hold is what the next raid carries home.
 */
function theftOp(ctx: Ctx, targetId: string): string | null {
  const pic = picture(ctx, targetId, DAY);
  const options: [string, boolean][] = [
    ["steal_gold", !pic.gold || pic.gold.reach > 0],
    ["steal_resources", !pic.goods || pic.goods.outside > 0],
    ["torch_stores", !isVictim(ctx, targetId)],
  ];
  return options.find(([op, worth]) => worth && !ranLately(ctx, targetId, op) && canSpy(ctx, targetId, op))?.[0] ?? null;
}

/** Whose stores the bot may rob without being asked: a ruler it has sworn to go after, an enemy in a war, or a victim it lives off. */
function theftSubject(ctx: Ctx): Subject | undefined {
  return subjects(ctx).find((s) => ["grudge", "war", "victim"].includes(s.why) && !outOfReach(ctx, s.id, "spy") && theftOp(ctx, s.id) !== null);
}

/** Which disruption to send: blind a heavy watch first, then unrest or doubt for an enemy. */
function disruptOp(ctx: Ctx, s: Subject): string | null {
  const watch = picture(ctx, s.id, DAY).army?.scouts ?? 0;
  const hostile = s.why === "grudge" || s.why === "war";
  const options: [string, boolean][] = [
    ["assassinate_scouts", watch >= BLIND_WATCH_AT],
    ["incite_unrest", hostile],
    ["sow_doubt", hostile],
  ];
  return options.find(([op, worth]) => worth && !ranLately(ctx, s.id, op) && canSpy(ctx, s.id, op))?.[0] ?? null;
}

const disruptSubject = (ctx: Ctx): { s: Subject; op: string } | undefined => {
  for (const s of subjects(ctx)) {
    if (s.why === "prospect" || s.why === "victim" || outOfReach(ctx, s.id, "spy")) continue;
    const op = disruptOp(ctx, s);
    if (op) return { s, op };
  }
  return undefined;
};

/** A ruler looked at for loot gets the raider's three missions, sent thriftily; anyone else gets the full reconnaissance. */
const forLoot = (s: Subject): boolean => s.why === "victim" || s.why === "prospect";

/** The ruler most in need of a look, and the missions the bot can send that it has no fresh report of. */
function scoutingDue(ctx: Ctx): { s: Subject; ops: string[] } | undefined {
  for (const s of subjects(ctx)) {
    if (outOfReach(ctx, s.id, "scout")) continue;
    const seen = sightings(ctx, s.id);
    const wanted: readonly string[] = forLoot(s) ? RAID_OPS : RECON_OPS;
    const ops = wanted.filter((op) => !(seen[op] && tick(ctx.b) - seen[op].tick <= SCOUT_FRESH_TICKS) && canScout(ctx, s.id, op, { thrifty: forLoot(s) }));
    if (ops.length) return { s, ops };
  }
  return undefined;
}

/** The bot's own strike that is close enough to read the target one last time. */
function strikeDue(ctx: Ctx): string | undefined {
  const mine = text(ctx.appointment?.payload.targetId);
  if (mine) return mine;
  return plannedStrikes(ctx).find((a) => a.atTick - tick(ctx.b) <= RECON_LEAD_TICKS)?.targetId;
}

const nameOf = (ctx: Ctx, id: string): string => ladderRow(ctx.b, id)?.name ?? "an unknown ruler";

// ── The corps ───────────────────────────────────────────────────────────────

const HOUSES: { id: BuildingId; arm: "scout" | "spy" }[] = [
  { id: "rangers_lodge", arm: "scout" },
  { id: "shadow_guild", arm: "spy" },
];

/** Gold the bot can put into the corps without touching what it needs: a purchase must leave the purse several times over. */
const affordsCorps = (ctx: Ctx, price: number): boolean => gold(ctx.b) - goldReserve(ctx.b) >= price * CORPS_GOLD_MULTIPLE;

/** The house the corps would raise next, if the purse runs to it. */
function houseToRaise(ctx: Ctx): BuildingId | null {
  const p = me(ctx.b);
  for (const h of [...HOUSES].sort((a, b) => level(p, a.id) - level(p, b.id))) {
    if (level(p, h.id) >= CORPS_HOUSE_LEVEL || roomToRaise(ctx, h.id) <= 0) continue;
    const cost = nextCost(ctx, h.id);
    if (canPay(p, cost) && affordsCorps(ctx, cost.gold ?? 0)) return h.id;
  }
  return null;
}

/** How many more of an arm the corps would train now. */
function recruitsWanted(ctx: Ctx, arm: "scout" | "spy"): number {
  const p = me(ctx.b);
  const house = arm === "scout" ? "rangers_lodge" : "shadow_guild";
  if (level(p, house) < 1) return 0;
  const held = arm === "scout" ? p.army.scouts : p.army.spies;
  const short = Math.floor(covertCap(p, arm) * CORPS_SHARE) - held;
  // The men the garrison line needs are not taken for the corps. The works
  // take every idle hand each login, so men at the works count as spare too:
  // they are called back when the corps is trained.
  const atWork = SPARE_HANDS.reduce((n, role) => n + p.workers[role], 0);
  const spare = p.idlePeasants + atWork - garrisonShort(ctx);
  return Math.max(0, Math.min(short, spare, CORPS_BATCH));
}

const CORPS_PRICE = rebuiltOnRules(() => ({ scout: TRAINING_COSTS.scout.gold, spy: TRAINING_COSTS.spy.gold } as const));

// ── The playbooks ───────────────────────────────────────────────────────────

export const intel: Playbook[] = [
  play(32, {
    want: (ctx) => {
      if (holdingShield(ctx) && !atWar(ctx.b)) return 0;
      const saved = ctx.db.get<{ tick: number } | null>(ctx.bot.botId, "shortlist", null);
      if (saved && tick(ctx.b) - saved.tick < SHORTLIST_STALE_TICKS) return 0;
      return shortlist(ctx, 1).length ? 32 : 0;
    },
    run: async (ctx, params) => {
      rememberReports(ctx);
      const list = shortlist(ctx, Math.max(1, Math.min(20, int(params?.limit, SHORTLIST_SIZE))));
      ctx.db.set(ctx.bot.botId, "shortlist", { tick: tick(ctx.b), targets: list.map((t) => ({ id: t.id, name: t.name, why: t.why })) });
      return list.length ? did(`shortlist: ${list.map((t) => `${t.name} (${t.why})`).join(", ")}`) : NO;
    },
  }),

  play(33, {
    want: (ctx) => {
      const due = scoutingDue(ctx);
      if (!due) return 0;
      // A victim or a prospect is looked over by the raiding round itself; this is the spare look.
      return due.s.why === "strike" || due.s.why === "revenge" ? 66 : forLoot(due.s) ? 36 : 44;
    },
    run: async (ctx, params) => {
      rememberReports(ctx);
      const asked = text(params?.targetId);
      const due = asked ? undefined : scoutingDue(ctx);
      const targetId = asked || due?.s.id;
      if (!targetId) return NO;
      const ops = Array.isArray(params?.ops)
        ? (params.ops as unknown[]).map((o) => text(o)).filter(Boolean)
        : text(params?.op)
          ? [text(params?.op)]
          : (due?.ops ?? RECON_OPS);
      const got = await scoutFor(ctx, targetId, ops, SCOUT_FRESH_TICKS, { thrifty: due ? forLoot(due.s) : false });
      if (!got.length) return NO;
      return did(`scouted ${nameOf(ctx, targetId)}: ${got.map((s) => `${s.op} ${Math.round(s.reliability * 100)}%`).join(", ")}`);
    },
  }),

  play(34, {
    want: (ctx) => {
      const targetId = strikeDue(ctx);
      return targetId && !outOfReach(ctx, targetId, "scout") && canScout(ctx, targetId, "map_army") ? 70 : 0;
    },
    run: async (ctx, params) => {
      rememberReports(ctx);
      const targetId = text(params?.targetId) || strikeDue(ctx);
      if (!targetId) return NO;
      // Army and stamina first: they decide the strike. Then the wall, then the orders.
      const got = await scoutFor(ctx, targetId, ["map_army", "map_defences", "map_orders"], RECON_FRESH_TICKS);
      if (!got.length) return NO;
      let shared = 0;
      for (const s of got) if (await shareReport(ctx, s.reportId)) shared++;
      const a = picture(ctx, targetId, RECON_FRESH_TICKS).army;
      const seen = a ? `${a.regulars} regulars, ${a.sellswords} sellswords, stamina ${a.stamina}` : got.map((s) => s.op).join(", ");
      return did(`recon of ${nameOf(ctx, targetId)}: ${seen}${shared ? `; ${shared} reports shared with the clan` : ""}`);
    },
  }),

  play(35, {
    want: (ctx) => {
      const s = quarry(ctx, ["strike", "revenge", "grudge", "help"]);
      return s && sabotageOp(ctx, s) ? 52 : 0;
    },
    run: async (ctx, params) => {
      const asked = text(params?.targetId);
      const s: Subject | undefined = asked ? { id: asked, why: "prospect" } : quarry(ctx, ["strike", "revenge", "grudge", "help"]);
      if (!s) return NO;
      const op = text(params?.op) || sabotageOp(ctx, s);
      if (!op || !["sabotage_walls", "sabotage_siege", "sabotage_battlements"].includes(op)) return NO;
      const r = await sabotage(ctx, s.id, op, { spies: int(params?.spies), turnsMultiple: Number(params?.turnsMultiple) || undefined });
      return r ? did(r.note) : NO;
    },
  }),

  play(36, {
    want: (ctx) => (theftSubject(ctx) ? 38 : 0),
    run: async (ctx, params) => {
      const targetId = text(params?.targetId) || theftSubject(ctx)?.id;
      if (!targetId) return NO;
      const op = text(params?.op) || theftOp(ctx, targetId);
      if (!op || !["torch_stores", "steal_resources", "steal_gold", "steal_research"].includes(op)) return NO;
      const r = await sabotage(ctx, targetId, op, { spies: int(params?.spies), turnsMultiple: Number(params?.turnsMultiple) || undefined });
      return r ? did(r.note) : NO;
    },
  }),

  play(37, {
    // A point above sabotage: a watch is blinded before the missions it would catch.
    want: (ctx) => (disruptSubject(ctx) ? 53 : 0),
    run: async (ctx, params) => {
      const asked = text(params?.targetId);
      const found = asked ? undefined : disruptSubject(ctx);
      const targetId = asked || found?.s.id;
      if (!targetId) return NO;
      const op = text(params?.op) || found?.op || disruptOp(ctx, { id: targetId, why: "prospect" });
      if (!op || !["incite_unrest", "sow_doubt", "assassinate_scouts"].includes(op)) return NO;
      const r = await sabotage(ctx, targetId, op, { spies: int(params?.spies), turnsMultiple: Number(params?.turnsMultiple) || undefined });
      return r ? did(r.note) : NO;
    },
  }),

  play(38, {
    want: (ctx) => {
      const p = me(ctx.b);
      // Gold goes to food first: no corps while the granary is under a day.
      if (p.starving || foodRunway(ctx.b) < DAY) return 0;
      if (houseToRaise(ctx)) return 40;
      const train = (["scout", "spy"] as const).some((arm) => recruitsWanted(ctx, arm) > 0 && affordsCorps(ctx, CORPS_PRICE[arm]));
      return train ? 40 : 0;
    },
    run: async (ctx, params) => {
      const notes: string[] = [];
      const house = (text(params?.raise) as BuildingId) || houseToRaise(ctx);
      if (house && HOUSES.some((h) => h.id === house) && (await raise(ctx, house)) > 0) notes.push(`${house} to ${level(me(ctx.b), house)}`);
      for (const arm of ["scout", "spy"] as const) {
        const n = recruitsWanted(ctx, arm);
        if (n > 0 && affordsCorps(ctx, CORPS_PRICE[arm] * n)) await freeHands(ctx, n - me(ctx.b).idlePeasants);
        if (n > 0 && affordsCorps(ctx, CORPS_PRICE[arm] * n) && (await trainSpecialists(ctx, arm, n))) notes.push(`trained ${n} ${arm === "scout" ? "scouts" : "spies"}`);
      }
      // Hired agents sit on top of the bot's own. They cost six times as much,
      // so the rules hire only in wartime; an LLM may ask at any time.
      const hires = int(params?.hire);
      if ((atWar(ctx.b) && !ctx.llmUp) || hires > 0) {
        for (const arm of ["scout", "spy"] as const) {
          const p = me(ctx.b);
          const own = arm === "scout" ? p.army.scouts : p.army.spies;
          const hired = arm === "scout" ? p.army.mercenaries.scouts : p.army.mercenaries.spies;
          const price = mercPrice(p, arm as never, "light" as never, wonderDiscount(clanOf(ctx)));
          const room = Math.floor(own * MERCENARIES.CAP_RATIO) - hired;
          const n = Math.min(room, hires > 0 ? hires : CORPS_BATCH);
          if (n > 0 && affordsCorps(ctx, price * n) && (await hire(ctx, arm, "light", n)) > 0) notes.push(`hired ${n} ${arm === "scout" ? "scouts" : "spies"}`);
        }
      }
      return notes.length ? did(notes.join("; ")) : NO;
    },
  }),
];
