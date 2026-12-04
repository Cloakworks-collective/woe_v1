// ENDGAME — playbooks 74–79.
//
// Everything here that buys score works from SCORE PER COST, and the score is
// the game's own: each candidate purchase is tried on a copy of the bot's
// record with the game's rule function, and `rankingScore` is asked what the
// copy is worth. Nothing about what scores is restated in this file, so a
// change to the ladder's sum changes what the bots buy with no edit here.

import {
  ACTION_TURNS,
  ARMY_FLOORS,
  ATTACK_REFUSAL_RATIO,
  CIVILIAN_BUILDINGS,
  COUNTED_BUILDING_IDS,
  COUNTER_TYPES,
  MAX_FIELD_LEVEL,
  MILITARY_BUILDINGS,
  RESEARCH_FIELDS,
  researchCost,
} from "../../lib/constants";
import type { BuildingId } from "../../lib/constants";
import {
  build,
  buySiegeCounter,
  crewGear,
  foodUpkeepPerTurn,
  hireMercenaries,
  level,
  mercPrice,
  musterVacancy,
  productionRates,
  purseGold,
  purseRes,
  rankingScore,
  regularTroops,
  repairWalls,
  researchDiscount,
  researchLevel,
  taxIncomePerTurn,
  totalResearchLevels,
  trainScouts,
  trainSiegeEngineers,
  trainSpies,
  trainTroops,
  wonderDiscount,
  type Player,
} from "../../lib/engine";
import { warlike } from "../character";
import { angryAt, depositRoom, revengeLimit } from "../directives";
import type { Ctx } from "../types";
import {
  ARMS,
  clockRunning,
  inClan,
  inPeace,
  isAlly,
  isClanmate,
  me,
  RESOURCES,
  revengesAgainst,
  tick,
  TIERS,
  underTruce,
} from "../view";
import { bankAll, bankAllGold, clanOf, hire, mendWalls, move, raise, research, screenRoom, train, trainSpecialists } from "./common";
import { garrisonShort } from "./housekeeping";
import { did, int, NO, play, steps, text } from "./kit";
import { chestNeed, holding, KINDS, loosen, type Kind } from "./market";

/** What a unit of wood, stone, ore or food counts as in gold when costs are compared. */
export const GOODS_GOLD = 5;
/** What a research point counts as in gold: a scholar's turn that could have been a worker's. */
export const RESEARCH_POINT_GOLD = 2;
/** Troops, agents and crews are priced and bought this many at a time. */
export const TROOP_BATCH = 20;
/** Share of the purse (in gold value) one login may spend on score outside the clock. */
export const PUSH_SPEND_SHARE = 0.15;
/** The same while the bot's own victory clock is running. */
export const CLOCK_SPEND_SHARE = 0.9;
/** Turns of taxes in gold that buying score never dips into: enough to re-hire a screen after a blow. */
export const KEEP_GOLD_TURNS = 6;
/** Purchases of score in one login. */
export const PUSH_BUYS = 6;
export const CLOCK_BUYS = 20;
/** Outside the clock the rules push only from this top share of the ladder, or once anybody's clock is running. */
export const PUSH_TOP_SHARE = 0.25;
/** How much the rules want the ranking push outside the clock: above their floor, below the economy. */
export const PUSH_WANT = 35;
/** Regulars kept above the victory floor, as a share of it, so one lost skirmish does not stop the clock. */
export const FLOOR_MARGIN = 0.05;
/** Regulars trained toward a floor in one login. */
export const FLOOR_TRAIN_PER_LOGIN = 200;
/** Regulars trained toward the clan's floor in one login, by a member whose clan is not yet on the clock. */
export const CLAN_TRAIN_PER_LOGIN = 50;

type Bill = Record<Kind, number>;

export interface ScoreOption {
  kind: "build" | "train" | "hire" | "agents" | "engineers" | "mend" | "engine" | "research";
  /** The building, arm, engine or field. */
  id: string;
  tier?: string;
  count: number;
  /** One plain line, for the session log and an LLM's menu. */
  label: string;
  /** Ranking points gained. Always above zero: what lowers score is never listed. */
  gain: number;
  /** What it takes out of the purse, measured off the record before and after. */
  bill: Bill;
  /** Research points still to be earned, for a research field; otherwise 0. */
  points: number;
  /** The bill and the points as one figure in gold, to rank by. */
  value: number;
  /** Ranking points per gold of value. */
  perCost: number;
  /** False when nothing can be bought now: the field is already being studied, or another is mid-level. */
  ready: boolean;
  /** The bot's record with the purchase made. */
  after: Player;
  buy(ctx: Ctx): Promise<boolean>;
}

const ALL_BUILDINGS: BuildingId[] = [...CIVILIAN_BUILDINGS, ...MILITARY_BUILDINGS]
  .map((m) => m.id)
  .filter((id) => !COUNTED_BUILDING_IDS.includes(id));

const purse = (p: Player, k: Kind): number => (k === "gold" ? purseGold(p) : purseRes(p, k));
const goldValue = (b: Bill): number => b.gold + GOODS_GOLD * (b.food + b.wood + b.stone + b.ore);
const foodNetOf = (p: Player): number => (productionRates(p).food ?? 0) - foodUpkeepPerTurn(p);
const over = (ctx: Ctx): boolean => Boolean(ctx.b.meta.winner);

/** The options are worked out once per state of the bot's record. `move` replaces the record when it changes. */
const cache = new WeakMap<object, ScoreOption[]>();

/**
 * Every purchase that would raise the bot's ranking score and that it can pay
 * for now, best score per cost first.
 *
 * Each candidate is applied to a copy of the bot's record with the game's own
 * rule function, so a purchase the game would refuse is never listed, and the
 * gain is `rankingScore` after less `rankingScore` before. A purchase that
 * lowers score is dropped (a civilian can score more than the light footman he
 * becomes), and so is one that would leave the realm eating more than it grows.
 */
export function scoreOptions(ctx: Ctx): ScoreOption[] {
  const key = ctx.b.self as object;
  const hit = cache.get(key);
  if (hit) return hit;

  const p = me(ctx.b);
  const base = rankingScore(p);
  const fed = foodNetOf(p);
  const discount = wonderDiscount(clanOf(ctx));
  const out: ScoreOption[] = [];

  const offer = (
    o: Pick<ScoreOption, "kind" | "id" | "tier" | "count" | "label">,
    apply: (q: Player) => Player,
    buy: ScoreOption["buy"],
    extra: { points?: number; ready?: boolean } = {},
  ): boolean => {
    let after: Player;
    try {
      after = apply(p);
    } catch {
      return false; // the game would refuse it
    }
    const gain = rankingScore(after) - base;
    if (gain <= 0) return true; // it can be done, and is not worth doing
    const net = foodNetOf(after);
    if (net < 0 && net < fed) return true;
    const bill = Object.fromEntries(KINDS.map((k) => [k, Math.max(0, purse(p, k) - purse(after, k))])) as Bill;
    const points = extra.points ?? 0;
    const value = Math.max(1, goldValue(bill) + points * RESEARCH_POINT_GOLD);
    out.push({ ...o, gain, bill, points, value, perCost: gain / value, ready: extra.ready ?? true, after, buy });
    return true;
  };
  /** Try the full batch, then one, so a nearly empty purse or a nearly full cap still gets an offer. */
  const batches = (most: number, f: (n: number) => boolean): void => {
    const n = Math.min(TROOP_BATCH, Math.floor(most));
    if (n >= 1 && !f(n) && n > 1) f(1);
  };

  // Buildings. Today only the Walls score, but that is the game's to say.
  for (const id of ALL_BUILDINGS) {
    offer({ kind: "build", id, count: 1, label: `raise ${id} to ${level(p, id) + 1}` }, (q) => build(q, id, 1).player, async (c) => (await raise(c, id)) > 0);
  }
  if (level(p, "walls") > 0 && p.wallIntegrity < 1) {
    offer({ kind: "mend", id: "walls", count: 1, label: "mend the wall" }, (q) => repairWalls(q).player, (c) => mendWalls(c));
  }

  // Regulars of each arm and tier, with the Muster Halls they would need.
  for (const arm of ARMS) {
    for (const tier of TIERS) {
      batches(p.idlePeasants, (n) =>
        offer(
          { kind: "train", id: arm, tier, count: n, label: `train ${n} ${tier} ${arm}` },
          (q) => {
            const short = n - musterVacancy(q);
            const housed = short > 0 ? build(q, "muster_hall", Math.ceil(short / 10)).player : q;
            return trainTroops(housed, arm, tier, n, tick(ctx.b)).player;
          },
          async (c) => (await train(c, arm, tier, n)) > 0,
        ),
      );
      // Sellswords score at a discount and cost only gold.
      batches(Math.min(screenRoom(ctx, arm), musterVacancy(p)), (n) =>
        offer(
          { kind: "hire", id: arm, tier, count: n, label: `hire ${n} ${tier} ${arm} sellswords` },
          (q) => hireMercenaries(q, arm, tier, n, discount).player,
          async (c) => (await hire(c, arm, tier, n)) > 0,
        ),
      );
    }
  }

  // Spies, scouts and engine crews: headcount on the ladder, and crews man the Wall Engines.
  for (const [arm, rule] of [["spy", trainSpies], ["scout", trainScouts], ["engineer", trainSiegeEngineers]] as const) {
    batches(p.idlePeasants, (n) =>
      offer(
        { kind: arm === "engineer" ? "engineers" : "agents", id: arm, count: n, label: `train ${n} ${arm === "spy" ? "spies" : `${arm}s`}` },
        (q) => rule(q, n).player,
        (c) => trainSpecialists(c, arm, n),
      ),
    );
  }

  // The Battlements. Wall Engines score only when manned, Hoardings only as far as the wall has room; the rest scores nothing.
  for (const t of COUNTER_TYPES) {
    offer(
      { kind: "engine", id: t, count: 1, label: `buy 1 ${t}` },
      (q) => buySiegeCounter(q, t, 1, discount).player,
      (c) => move(c, "buySiegeCounter", { type: t, count: 1 }, (q) => buySiegeCounter(q, t, 1, wonderDiscount(clanOf(c)))),
    );
  }

  // Research is not bought with goods: it is where the scholars are pointed.
  // The level is granted on the copy to ask what it would be worth, and priced
  // by the research points still to earn.
  if (level(p, "collegium") >= 1) {
    const active = p.research.activeField;
    const midLevel = Boolean(active && researchLevel(p, active) < MAX_FIELD_LEVEL && (p.research.banked[active] ?? 0) > 0);
    const price = researchCost(totalResearchLevels(p) + 1, researchDiscount(clanOf(ctx)));
    for (const f of RESEARCH_FIELDS) {
      if (researchLevel(p, f.id) >= MAX_FIELD_LEVEL) continue;
      offer(
        { kind: "research", id: f.id, count: 1, label: `study ${f.id} to ${researchLevel(p, f.id) + 1}` },
        (q) => {
          const copy = structuredClone(q);
          copy.research.levels[f.id] = researchLevel(copy, f.id) + 1;
          return copy;
        },
        (c) => research(c, f.id),
        // Never switch mid-level: that forfeits half of what is banked.
        { points: Math.max(0, price - (p.research.banked[f.id] ?? 0)), ready: active !== f.id && !midLevel },
      );
    }
  }

  out.sort((a, b) => b.perCost - a.perCost);
  cache.set(key, out);
  return out;
}

/** Gold that buying score leaves in the purse. */
export const goldKeep = (ctx: Ctx): number => Math.ceil(taxIncomePerTurn(me(ctx.b)) * KEEP_GOLD_TURNS);

/**
 * May the bot afford this beyond merely holding the price? It keeps a little
 * gold back, and whatever the war chest has claimed stays claimed.
 */
export function withinMeans(ctx: Ctx, o: ScoreOption): boolean {
  if (o.bill.gold > 0 && purseGold(o.after) < goldKeep(ctx)) return false;
  return KINDS.every((k) => o.bill[k] <= 0 || purse(o.after, k) >= Math.min(holding(ctx, k), chestNeed(ctx, k)));
}

/**
 * Buy score, best per cost first, until `share` of the purse's worth is spent
 * or `most` purchases are made. Returns one line, or null when nothing was bought.
 */
export async function buyScore(ctx: Ctx, share: number, most: number): Promise<string | null> {
  const p = me(ctx.b);
  let left = share * goldValue(Object.fromEntries(KINDS.map((k) => [k, purse(p, k)])) as Bill);
  const before = rankingScore(p);
  const failed = new Set<string>();
  const bought: string[] = [];
  while (bought.length < most && !ctx.act.spent) {
    const o = scoreOptions(ctx).find((x) => x.ready && !failed.has(x.label) && goldValue(x.bill) <= left && withinMeans(ctx, x));
    if (!o) break;
    if (await o.buy(ctx)) {
      left -= goldValue(o.bill);
      bought.push(o.label);
    } else {
      failed.add(o.label);
    }
  }
  if (!bought.length) return null;
  return `bought score (+${rankingScore(me(ctx.b)) - before}): ${bought.join(", ")}`;
}

// ── Shared steps ────────────────────────────────────────────────────────────

const mendStep = async (ctx: Ctx): Promise<string | null> =>
  level(me(ctx.b), "walls") > 0 && me(ctx.b).wallIntegrity < 1 && (await mendWalls(ctx)) ? "mended the wall" : null;

/** Sellswords the bot could still hire across the three arms. */
const screenGap = (ctx: Ctx): number => ARMS.reduce((n, arm) => n + screenRoom(ctx, arm), 0);

/** A full garrison: the line the peasants need, then the sellsword screen to its cap. */
async function garrisonStep(ctx: Ctx): Promise<string | null> {
  const notes: string[] = [];
  const short = garrisonShort(ctx);
  if (short > 0) {
    const n = await train(ctx, "footman", "light", short);
    if (n > 0) notes.push(`trained ${n} footmen for the garrison`);
  }
  let hired = 0;
  for (const arm of ARMS) {
    const spare = purseGold(me(ctx.b)) - goldKeep(ctx);
    const price = Math.max(1, mercPrice(me(ctx.b), arm, "light", wonderDiscount(clanOf(ctx))));
    hired += await hire(ctx, arm, "light", Math.min(screenRoom(ctx, arm), Math.floor(spare / price)));
  }
  if (hired > 0) notes.push(`hired ${hired} sellswords`);
  return notes.length ? notes.join(", ") : null;
}

/** Nothing left outside the vault for a raider to carry off. */
async function shelterStep(ctx: Ctx): Promise<string | null> {
  let n = await bankAllGold(ctx);
  for (const r of RESOURCES) n += await bankAll(ctx, r);
  return n > 0 ? "sheltered what was loose" : null;
}

const myRow = (ctx: Ctx) => ctx.b.ladder.find((r) => r.you);
const atFirst = (ctx: Ctx): boolean => myRow(ctx)?.rank === 1;
/** A lone ruler who has never joined a clan: the only kind the solo clock runs for. */
const lone = (ctx: Ctx): boolean => !ctx.b.you.everJoinedClan && !inClan(ctx.b);

/** Regulars the lone bot is short of the solo floor, with the margin. */
export const soloFloorShort = (ctx: Ctx): number =>
  Math.max(0, Math.ceil(ARMY_FLOORS.INDIVIDUAL * (1 + FLOOR_MARGIN)) - regularTroops(me(ctx.b)));

/** Regulars this member is short of an even share of the clan's floor. */
export function clanFloorShort(ctx: Ctx): number {
  const clan = ctx.b.clan;
  if (!clan) return 0;
  const share = Math.ceil((ARMY_FLOORS.CLAN * (1 + FLOOR_MARGIN)) / Math.max(1, clan.members.length));
  return Math.max(0, share - regularTroops(me(ctx.b)));
}

/**
 * Train regulars toward a floor. The floor asks for headcount, so the arm and
 * tier are whichever the game's score likes best per cost, even when that is a
 * small loss. At first place it never trains so many that the loss would hand
 * the place to the runner-up, and it never lets the realm eat more than it grows.
 */
export async function trainRegulars(ctx: Ctx, need: number, most: number): Promise<number> {
  const p = me(ctx.b);
  const base = rankingScore(p);
  const fed = foodNetOf(p);
  let best: { arm: string; tier: string; gain: number; rank: number; eats: number } | null = null;
  for (const arm of ARMS) {
    for (const tier of TIERS) {
      try {
        const housed = musterVacancy(p) < 1 ? build(p, "muster_hall", 1).player : p;
        const after = trainTroops(housed, arm, tier, 1, tick(ctx.b)).player;
        const gain = rankingScore(after) - base;
        const cost = Math.max(1, goldValue(Object.fromEntries(KINDS.map((k) => [k, Math.max(0, purse(p, k) - purse(after, k))])) as Bill));
        const rank = gain > 0 ? gain / cost : gain; // the cheapest score, or failing that the smallest loss
        if (!best || rank > best.rank) best = { arm, tier, gain, rank, eats: fed - foodNetOf(after) };
      } catch {
        // not trainable now
      }
    }
  }
  if (!best) return 0;
  let n = Math.min(need, most, p.idlePeasants);
  if (best.gain < 0 && atFirst(ctx)) {
    const lead = base - (ctx.b.ladder.find((r) => r.rank === 2)?.score ?? 0);
    n = Math.min(n, Math.floor(lead / -best.gain) - 1);
  }
  // Each soldier eats; stop where the farms stop.
  if (best.eats > 0) n = Math.min(n, Math.floor(Math.max(0, fed) / best.eats));
  return n > 0 ? train(ctx, best.arm, best.tier, n) : 0;
}

// ── Breaking a clock (78) ───────────────────────────────────────────────────

/** Crewed trebuchets, and the action turns an attack costs. */
const canBombard = (ctx: Ctx): boolean => {
  const p = me(ctx.b);
  const crews = p.army.siegeEngineers + p.army.mercenaries.engineers;
  return p.turnsAvailable >= ACTION_TURNS.ATTACK_COST && crewGear(p.army.siegeGear, crews).trebuchets > 0;
};

/**
 * Rulers whose clock the bot may try to break: the lone ruler on the solo
 * clock, or the members of the clan on the clan clock. Never when the bot's
 * own side holds a clock, never a clanmate, an ally or a truce partner, and
 * nobody shielded, away, or beyond the weight its captains will march against
 * (unless it holds a revenge, which that rule does not bind). Those it holds a
 * revenge on come first, then the highest score.
 */
export function clockTargets(ctx: Ctx) {
  const b = ctx.b;
  if (over(ctx) || clockRunning(b) || inPeace(b)) return [];
  const mine = myRow(ctx)?.score ?? 0;
  const lord = b.clock.overlord.holderId;
  const banner = b.clock.clan.holderId;
  return b.ladder
    .filter((r) => !r.you && ((lord !== null && r.id === lord) || (banner !== null && r.clanId === banner)))
    .filter((r) => !isClanmate(b, r.id) && !isAlly(b, r.id) && !underTruce(b, r.id))
    .filter((r) => !r.shielded && !r.onVacation)
    .filter((r) => r.iHoldRevenge || r.score / Math.max(1, mine) < ATTACK_REFUSAL_RATIO)
    .sort((x, y) => Number(y.iHoldRevenge) - Number(x.iHoldRevenge) || y.score - x.score);
}

// ── The Wonder (76) ─────────────────────────────────────────────────────────

/** What Clan Storage still lacks for the Wonder's next level, or for the Storage level that must come first. */
function wonderShort(ctx: Ctx): Partial<Record<Kind, number>> {
  const clan = ctx.b.clan;
  if (!clan || clan.storage.gold.cap <= 0) return {};
  type Cost = { gold: number; each: number } | null;
  const cost = (clan.works.wonder.nextCost as Cost) ?? (clan.works.wonder.level < 3 ? (clan.works.storage.nextCost as Cost) : null);
  if (!cost) return {};
  const out: Partial<Record<Kind, number>> = {};
  for (const k of ["gold", "wood", "stone", "ore"] as const) {
    const held = clan.storage[k].held;
    const short = Math.min((k === "gold" ? cost.gold : cost.each) - held, clan.storage[k].cap - held);
    if (short > 0) out[k] = short;
  }
  return out;
}

/** What the bot would put toward the Wonder today: what Storage lacks, within its own daily cap. */
function wonderGifts(ctx: Ctx): { what: Kind; amount: number }[] {
  return Object.entries(wonderShort(ctx))
    .map(([what, short]) => ({ what: what as Kind, amount: Math.floor(Math.min(short ?? 0, depositRoom(ctx, what))) }))
    .filter((g) => g.amount > 0);
}

interface EraArchive {
  eraNumber: number;
  line: string;
}

export const endgame = [
  play(74, {
    want: (ctx) => {
      if (over(ctx) || clockRunning(ctx.b)) return 0; // under the clock this is clock mode's work
      if (!scoreOptions(ctx).some((o) => o.ready && withinMeans(ctx, o))) return 0;
      // Offered to an LLM always; the rules push only when the top is in reach or the race has begun.
      const row = myRow(ctx);
      const nearTop = Boolean(row && row.rank <= Math.max(1, Math.ceil(ctx.b.ladder.length * PUSH_TOP_SHARE)));
      const raceOn = ctx.b.clock.overlord.holderId !== null || ctx.b.clock.clan.holderId !== null;
      return !inPeace(ctx.b) && (nearTop || raceOn) ? PUSH_WANT : 20;
    },
    run: async (ctx, params) => {
      if (over(ctx)) return NO;
      const share = Math.max(0, Math.min(1, Number(params?.share) || (clockRunning(ctx.b) ? CLOCK_SPEND_SHARE : PUSH_SPEND_SHARE)));
      const note = await buyScore(ctx, share, Math.max(1, Math.min(CLOCK_BUYS, int(params?.count, PUSH_BUYS))));
      return note ? did(note) : NO;
    },
  }),

  play(75, {
    want: (ctx) => {
      if (over(ctx) || !atFirst(ctx)) return 0;
      const p = me(ctx.b);
      const broken = level(p, "walls") > 0 && p.wallIntegrity < 1;
      return (lone(ctx) && soloFloorShort(ctx) > 0) || broken || garrisonShort(ctx) > 0 || screenGap(ctx) > 0 ? 80 : 0;
    },
    run: async (ctx) => {
      if (over(ctx) || !atFirst(ctx)) return NO;
      return steps(
        ctx,
        // The solo clock runs only above the floor. A clan's floor is summed across its members (playbook 76).
        async (c) => {
          if (!lone(c)) return null;
          const n = await trainRegulars(c, soloFloorShort(c), FLOOR_TRAIN_PER_LOGIN);
          return n > 0 ? `trained ${n} regulars toward the floor of ${ARMY_FLOORS.INDIVIDUAL}` : null;
        },
        // The streak resets the moment first place is lost: a whole wall and a full garrison keep the score up and raiders out.
        mendStep,
        garrisonStep,
        shelterStep,
      );
    },
  }),

  play(76, {
    want: (ctx) => {
      const clan = ctx.b.clan;
      if (over(ctx) || !clan || ctx.b.clock.clan.mine) return 0;
      const floorMet = clan.regulars >= ARMY_FLOORS.CLAN;
      if (floorMet && ctx.b.clock.clan.wonderReady) return 0;
      const canTrain = !floorMet && clanFloorShort(ctx) > 0 && me(ctx.b).idlePeasants > 0;
      const canMend = clan.isBotClan && clan.leadership && clan.works.wonder.level > 0 && clan.works.wonder.integrity < 1;
      return canTrain || canMend || wonderGifts(ctx).length > 0 ? 45 : 0;
    },
    run: async (ctx) => {
      const clan = ctx.b.clan;
      if (over(ctx) || !clan) return NO;
      const notes: string[] = [];

      // The Wonder gate: goods into Clan Storage, within the bot's daily cap.
      for (const g of wonderGifts(ctx)) {
        if (ctx.act.spent) break;
        if (!(await loosen(ctx, g.what, g.amount))) continue;
        if (await ctx.act.ok("clanDeposit", { what: g.what, amount: g.amount })) notes.push(`deposited ${g.amount} ${g.what}`);
      }
      // A cracked Wonder holds no clock. Mending it is leadership's, and only a bot clan's leadership is a bot's to act as.
      if (clan.isBotClan && clan.leadership && clan.works.wonder.level > 0 && clan.works.wonder.integrity < 1) {
        if (await ctx.act.ok("clanRepair", { which: "wonder" })) notes.push("mended the Wonder");
      }
      if (ctx.act.stale) await ctx.refresh(); // Clan Storage belongs to the clan

      // The regulars gate: this member's even share of the clan's floor.
      if ((ctx.b.clan?.regulars ?? 0) < ARMY_FLOORS.CLAN) {
        const n = await trainRegulars(ctx, clanFloorShort(ctx), CLAN_TRAIN_PER_LOGIN);
        if (n > 0) notes.push(`trained ${n} regulars toward the clan's floor`);
      }
      return notes.length ? did(notes.join("; ")) : NO;
    },
  }),

  play(77, {
    want: (ctx) => (!over(ctx) && clockRunning(ctx.b) ? 90 : 0),
    run: async (ctx) => {
      if (over(ctx) || !clockRunning(ctx.b)) return NO;
      // Nothing here attacks, spies or sells: each would lower score or hand somebody a revenge.
      return steps(
        ctx,
        mendStep,
        garrisonStep,
        async (c) => {
          // The clock stops under the floor, whatever the score.
          if (!c.b.clock.overlord.mine) return null;
          const n = await trainRegulars(c, soloFloorShort(c), FLOOR_TRAIN_PER_LOGIN);
          return n > 0 ? `trained ${n} regulars to stay above the floor` : null;
        },
        (c) => buyScore(c, CLOCK_SPEND_SHARE, CLOCK_BUYS),
        shelterStep,
      );
    },
  }),

  play(78, {
    want: (ctx) => {
      const targets = clockTargets(ctx);
      if (!targets.length || revengesAgainst(ctx.b) >= revengeLimit(ctx)) return 0;
      // Each blow hands out a revenge. Without an LLM to weigh that, only the readiest characters strike.
      if (!ctx.llmUp && !warlike(ctx.char)) return 0;
      const open = canBombard(ctx) || targets.some((t) => t.iHoldRevenge && (ctx.llmUp || angryAt(ctx, t.id)));
      return open ? (ctx.llmUp ? 45 : 55) : 0;
    },
    run: async (ctx, params) => {
      const targets = clockTargets(ctx);
      if (!targets.length || revengesAgainst(ctx.b) >= revengeLimit(ctx)) return NO;
      if (!ctx.llmUp && !warlike(ctx.char)) return NO;
      // A named target counts only if it is on the list: a brain cannot point this at a friend.
      const target = targets.find((t) => t.id === text(params?.targetId)) ?? targets[0];
      // A revenge cannot be surrendered to, so it is what kills regulars and pushes a ruler under the floor. It also
      // risks the bot's own, which is a judgement: the rules take it only against someone the bot is already angry at.
      const revenge = target.iHoldRevenge && (ctx.llmUp ? text(params?.mode) === "revenge" : angryAt(ctx, target.id));
      if (!revenge && !canBombard(ctx)) return NO;
      const mode = revenge ? "revenge" : "bombard";
      const r = await ctx.act.cmd("attack", { targetId: target.id, mode });
      if (!r.ok) return NO;
      await ctx.refresh();
      return did(revenge ? `took revenge on ${target.name} to thin the regulars under the clock` : `bombarded ${target.name}'s wall to break the clock`);
    },
  }),

  play(79, {
    want: (ctx) =>
      over(ctx) && ctx.db.get<EraArchive | null>(ctx.bot.botId, "eraArchive", null)?.eraNumber !== ctx.b.meta.eraNumber ? 100 : 0,
    run: async (ctx) => {
      const winner = ctx.b.meta.winner;
      if (!winner) return NO;
      if (ctx.db.get<EraArchive | null>(ctx.bot.botId, "eraArchive", null)?.eraNumber === ctx.b.meta.eraNumber) return NO;
      const row = myRow(ctx);
      const line =
        `era ${ctx.b.meta.eraNumber} ended at tick ${winner.atTick}: ${winner.name} won as ${winner.kind}; ` +
        `${ctx.bot.name} finished ${row ? `#${row.rank} of ${ctx.b.ladder.length}` : "unranked"} with ${rankingScore(me(ctx.b))} points` +
        `, ${regularTroops(me(ctx.b))} regulars${ctx.b.clan ? `, under ${ctx.b.clan.name}` : ", under no banner"}`;
      // The founder wipes the kv table when the next age opens (`db.clearEra`), so the line goes into the session log too.
      ctx.db.set(ctx.bot.botId, "eraArchive", { eraNumber: ctx.b.meta.eraNumber, line } satisfies EraArchive);
      ctx.log(`archive: ${line}`);
      // Stand down: the ladder is sealed and nothing more is spent this age.
      return did("archived the era and stood down");
    },
  }),
];
