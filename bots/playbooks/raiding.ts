// RAIDING — playbook 80. How a bot makes its living.
//
// Every bot raids. Its character sets how many attacks it makes in a game day
// (a goal and a ceiling) and nothing else about it. One login's round:
//
//   1. Stand down completely under the opening peace or the bot's own shield,
//      under a clan order to stand down or shelter, while its own side holds
//      the victory clock, when the age has a winner, and with four revenges
//      open against it. Standing down is not attacking and not resting.
//   2. No Ranger's Lodge, or no scouts: get them, and attack nobody this login.
//   3. Go round the victims it already lives off, then, while it holds fewer
//      than three, the best new candidate from the ladder (intel.ts,
//      `candidates`). A fourth is taken only when none of the three could be
//      hit and the day's goal is not met.
//   4. For each: scout the goods, then the army, thriftily, inside the day's
//      50 scouting turns. Raid when the goods outside are worth the fight and
//      the rehearsal (or, with no count of their army, the ladder's label)
//      says the fight is won without ruinous losses. These are real fights.
//      Each is raided once before anyone is raided twice.
//   5. Before a blow that will be fought, rest to full if the army is tired.
//      After every blow, buy back the sellswords it killed.
//   6. When they lay down arms, follow with castle attacks for the gold while
//      action turns and the day's ceiling allow, if the bot owns the gear.
//   7. Carry the loot indoors.
//
// One login makes about the day's remaining attacks divided by the logins
// left (offence.ts, `loginShare`). The day's count, the victim book and the
// scouting spend live in directives.ts, where the hard caps are checked for
// every playbook and every brain alike.

import { leavesSavings } from "./economy";
import { TRAINING_COSTS, covertOp } from "../../lib/constants";
import { covertCap, level } from "../../lib/engine";
import {
  POOR_RAID_GOODS,
  VICTIMS_AT_MOST,
  angryAt,
  attackGoal,
  attacksLeftToday,
  attacksToday,
  isVictim,
  noteDryLook,
  paidLittle,
  scoutTurnsLeft,
  victims,
} from "../directives";
import type { Ctx, Playbook, PlaybookResult } from "../types";
import { RESOURCES, gold, goldReserve, inPeace, ladderRow, me } from "../view";
import { assign, bankAll, bankAllGold, nextCost, raise, trainSpecialists } from "./common";
import { RAID_OPS, SCOUT_FRESH_TICKS, canScout, outOfReach, picture, rememberReports, scoutFor, scoutsWanted } from "./intel";
import { did, NO, play, text } from "./kit";
import {
  POOR_CASTLE_FOLLOW_UP,
  RAID_MIN_GOODS,
  blowsLeftThisLogin,
  blowsThisLogin,
  hasCastleGear,
  hasTurns,
  judge,
  mayProvoke,
  quarries,
  raidingHalt,
  rehearse,
  rehireScreen,
  restForFight,
  strike,
  weakOnSight,
} from "./offence";
import { holdingShield } from "./setup";

// ── Thresholds (placeholders for the owner to tune) ─────────────────────────

/** Scouts a bot must hold before it raids at all. */
export const RAID_SCOUTS = 12;
/** Scouts trained in one login while it is getting ready, or topping up for a larger target. */
const SCOUT_BATCH = 15;
/** The Lodge is raised toward this level, where the scouts can count an army (Map Army). */
const RAID_LODGE_LEVEL = 5;
/** A Lodge level past the first is bought only when the purse holds this many times its price in gold. */
const LODGE_GOLD_MULTIPLE = 3;
/** How much the rules want the round while the day's goal is not met. */
const WANT_BELOW_GOAL = 68;
/** ...and between the goal and the ceiling. */
const WANT_TO_CEILING = 42;
/** ...and when all it can do is get its Lodge and scouts. */
const WANT_TO_PREPARE = 50;
/** Share of the gold outside a vault that one castle attack on a ruler who yields is counted on to carry (the game gives 25% to 35%). */
const CASTLE_YIELD_TAKE = 0.25;
/** With no survey of their gold, each castle attack is expected to carry this share of the one before. */
const CASTLE_NEXT_SHARE = 0.7;

const nameOf = (ctx: Ctx, id: string): string => ladderRow(ctx.b, id)?.name ?? "an unknown ruler";

// ── Getting ready: the Lodge and the scouts ─────────────────────────────────

const lodge = (ctx: Ctx): number => level(me(ctx.b), "rangers_lodge");
const scouts = (ctx: Ctx): number => me(ctx.b).army.scouts + me(ctx.b).army.mercenaries.scouts;
/** Scouts the bot must hold to raid: RAID_SCOUTS, or all its cap allows when that is fewer. */
const scoutsNeededToRaid = (ctx: Ctx): number => Math.max(1, Math.min(RAID_SCOUTS, covertCap(me(ctx.b), "scout")));

/**
 * A bot raids only once it has a Ranger's Lodge and scouts to send from it.
 * Its cap on scouts grows with its people, so once it has started it is not
 * sent back to the beginning for being a scout short: the round tops them up
 * as it goes. It starts again only if the Lodge or every scout is gone.
 */
export function readyToRaid(ctx: Ctx): boolean {
  if (lodge(ctx) < 1 || scouts(ctx) < 1) return false;
  if (scouts(ctx) >= scoutsNeededToRaid(ctx)) return true;
  return ctx.db.get<boolean>(ctx.bot.botId, "raidReady", false);
}

/** The Lodge level at which the scouts can count an army. */
const canCountArmies = (ctx: Ctx): boolean => lodge(ctx) >= (covertOp("map_army")?.level ?? Infinity);

/** One line in the session log, said once however many times the round comes to it. */
const logOnce = (ctx: Ctx, line: string): void => {
  if (!ctx.notes.includes(line)) ctx.log(line);
};

/** The crews scouts may be drawn from when nobody is idle, largest first. Never the farmers: they feed the realm. */
const CREWS = ["lumberjacks", "quarrymen", "miners", "researchers"] as const;
const crew = (ctx: Ctx, role: string): number => (me(ctx.b).workers as unknown as Record<string, number>)[role] ?? 0;
const handsToSpare = (ctx: Ctx): number => me(ctx.b).idlePeasants + CREWS.reduce((n, role) => n + crew(ctx, role), 0);

/** How many scouts the bot could train now toward `target`: by the cap, the hands it can spare and the purse. */
function scoutsTrainable(ctx: Ctx, target: number): number {
  const p = me(ctx.b);
  const price = Math.max(1, TRAINING_COSTS.scout.gold);
  return Math.max(0, Math.min(target - p.army.scouts, covertCap(p, "scout") - p.army.scouts, handsToSpare(ctx), Math.floor(gold(ctx.b) / price), SCOUT_BATCH));
}

/**
 * Train `n` scouts. The army and the works take every idle hand each login,
 * so the men are called off the largest crews when nobody is idle.
 */
async function trainScouts(ctx: Ctx, n: number): Promise<boolean> {
  for (const role of [...CREWS].sort((a, b) => crew(ctx, b) - crew(ctx, a))) {
    const short = n - me(ctx.b).idlePeasants;
    if (short <= 0) break;
    const take = Math.min(short, crew(ctx, role));
    if (take > 0) await assign(ctx, role, -take);
  }
  const count = Math.min(n, me(ctx.b).idlePeasants);
  return count > 0 && (await trainSpecialists(ctx, "scout", count));
}

/** Whether the bot can afford the next step toward being ready. */
function canPrepare(ctx: Ctx): boolean {
  if (lodge(ctx) < 1) {
    const cost = nextCost(ctx, "rangers_lodge");
    // Never out of what is being saved for the Drill Yard: without that yard
    // there is no army to raid with at all.
    return gold(ctx.b) >= (cost.gold ?? 0) && leavesSavings(ctx, cost);
  }
  return scoutsTrainable(ctx, scoutsNeededToRaid(ctx)) > 0;
}

/** Raise the Lodge, then train scouts. Returns what was done; no attack is made in the same login. */
async function prepare(ctx: Ctx): Promise<string[]> {
  const notes: string[] = [];
  if (lodge(ctx) < 1) {
    if (leavesSavings(ctx, nextCost(ctx, "rangers_lodge")) && (await raise(ctx, "rangers_lodge")) > 0) notes.push("raised the Ranger's Lodge");
    else ctx.log("no raiding yet: the Ranger's Lodge cannot be afforded");
  }
  if (lodge(ctx) >= 1 && scouts(ctx) < scoutsNeededToRaid(ctx)) {
    // Enough for the ruler it would look at first, when it can already see one.
    const first = quarries(ctx, true)[0];
    const n = scoutsTrainable(ctx, Math.max(scoutsNeededToRaid(ctx), first ? scoutsWanted(ctx, first) : 0));
    if (n > 0 && (await trainScouts(ctx, n))) notes.push(`trained scouts (${scouts(ctx)} now)`);
    else ctx.log("no raiding yet: no scouts, and none can be trained");
  }
  return notes;
}

/**
 * Once it is raiding: more scouts when a victim needs a larger party than the
 * bot holds, and a Lodge level toward Map Army when the purse is deep enough.
 */
async function improveCorps(ctx: Ctx, scoutsShort: number): Promise<string | null> {
  if (scoutsShort > 0) {
    const n = scoutsTrainable(ctx, me(ctx.b).army.scouts + scoutsShort);
    if (n > 0 && (await trainScouts(ctx, n))) return `trained more scouts (${scouts(ctx)} now)`;
  }
  if (lodge(ctx) < RAID_LODGE_LEVEL) {
    const price = nextCost(ctx, "rangers_lodge").gold ?? 0;
    if (gold(ctx.b) - goldReserve(ctx.b) >= price * LODGE_GOLD_MULTIPLE && leavesSavings(ctx, nextCost(ctx, "rangers_lodge")) && (await raise(ctx, "rangers_lodge")) > 0) {
      return `raised the Ranger's Lodge to ${lodge(ctx)}`;
    }
  }
  return null;
}

// ── One victim ──────────────────────────────────────────────────────────────

interface Visit {
  notes: string[];
  /** Attacks made on this ruler in this visit. */
  blows: number;
  /** Scouts the bot was short of for a proper look. */
  scoutsShort: number;
  /** Goods the bot reckons are still outside their stores after its raid; null when it cannot say. */
  left: number | null;
}

/**
 * Castle attacks on a ruler who has just laid down arms: a tired or
 * outweighed garrison yields to these too, so they cost no regulars. They go
 * on while action turns and the day's ceiling allow, and stop before a haul
 * too small to be worth the attack.
 */
async function stormWhileTheyYield(ctx: Ctx, targetId: string, visit: Visit): Promise<void> {
  if (!hasCastleGear(ctx)) {
    logOnce(ctx, `no castle attack on ${nameOf(ctx, targetId)}: no ropes, ladders, towers or rams`);
    return;
  }
  await scoutFor(ctx, targetId, ["survey_gold"], SCOUT_FRESH_TICKS, { thrifty: true });
  const surveyed = picture(ctx, targetId).gold?.reach ?? null;
  let reach = surveyed;
  let last: number | null = null;
  while (!ctx.act.spent && hasTurns(ctx) && attacksLeftToday(ctx) > 0 && !raidingHalt(ctx) && mayProvoke(ctx, targetId)) {
    const expected = reach !== null ? reach * CASTLE_YIELD_TAKE : last !== null ? last * CASTLE_NEXT_SHARE : Infinity;
    if (expected < POOR_CASTLE_FOLLOW_UP) break;
    // With a count of their army the storm is rehearsed, and called off if it would be a real fight.
    const forecast = rehearse(ctx, targetId, "siege");
    if (forecast && !forecast.yields) break;
    const r = await strike(ctx, targetId, "siege", forecast);
    if (!r.ok) {
      ctx.log(`castle attack on ${nameOf(ctx, targetId)} refused: ${r.note}`);
      break;
    }
    visit.blows++;
    visit.notes.push(r.note);
    const hired = await rehireScreen(ctx);
    if (hired) visit.notes.push(hired);
    // They fought after all: the wall is not stormed twice.
    if (!r.yielded) break;
    last = r.gold ?? 0;
    if (reach !== null) reach = Math.max(0, reach - last);
  }
}

/**
 * One call on one ruler: a look, one raid, and the castle if they yield.
 * `ordered` means an LLM named the target: the look and the judgement are its
 * own, and only the hard caps hold it back. `outside` is given on a second
 * call in the same login: what the first left outside, so no scout is sent.
 */
async function visitRuler(
  ctx: Ctx,
  targetId: string,
  opts: { ordered: boolean; mode: "raid" | "siege"; params?: Record<string, unknown>; outside?: number },
): Promise<Visit> {
  const visit: Visit = { notes: [], blows: 0, scoutsShort: 0, left: null };
  const name = nameOf(ctx, targetId);
  const bar = outOfReach(ctx, targetId, "army");
  if (bar) {
    ctx.log(`${name} is left alone: ${bar}`);
    return visit;
  }
  if (!mayProvoke(ctx, targetId) || !hasTurns(ctx)) return visit;
  // A named target is held to the day's ceiling only; every other blow to this login's share.
  if ((opts.ordered ? attacksLeftToday(ctx) : blowsLeftThisLogin(ctx)) <= 0) return visit;
  const known = victims(ctx).find((v) => v.id === targetId);
  // A victim whose last blow was won or yielded to, and paid, is proven: the
  // bot goes back on that evidence and does not count its army again.
  const lastBlow = known?.blows[known.blows.length - 1];
  const proven = Boolean(lastBlow && (lastBlow.won || lastBlow.yielded) && !paidLittle(lastBlow));
  const holdsRevenge = Boolean(ladderRow(ctx.b, targetId)?.holdsRevengeOnMe);
  if (!known && !holdsRevenge && !angryAt(ctx, targetId) && victims(ctx).length >= VICTIMS_AT_MOST) {
    ctx.log(`${name} is left alone: ${victims(ctx).length} victims are enough`);
    return visit;
  }

  let outside: number | null = opts.outside ?? null;
  if (opts.outside === undefined) {
    // A Lodge too low to count an army leaves only the ladder's label to go
    // by. If that does not show them outnumbered, no scout is spent on them.
    if (!opts.ordered && !proven && !canCountArmies(ctx) && !picture(ctx, targetId).army && !weakOnSight(ctx, targetId)) {
      logOnce(ctx, `no raid on ${name}: the Lodge cannot count their army, and the ladder does not show them outnumbered`);
      return visit;
    }
    // The goods first: the cheapest look, and the one that most often says no.
    if (!canScout(ctx, targetId, "survey_resources", { thrifty: true }) && scoutTurnsLeft(ctx) > 0) {
      visit.scoutsShort = Math.max(0, scoutsWanted(ctx, targetId) - scouts(ctx));
    }
    await scoutFor(ctx, targetId, ["survey_resources"], SCOUT_FRESH_TICKS, { thrifty: true });
    outside = picture(ctx, targetId).goods?.outside ?? null;
    if (!opts.ordered && opts.mode === "raid") {
      if (outside === null) {
        // Nobody is struck for the first time without a look. A proven
        // victim is worth another blow on what the last one brought home.
        if (!proven) {
          ctx.log(`no raid on ${name}: its stores could not be scouted`);
          return visit;
        }
      } else if (outside < RAID_MIN_GOODS) {
        ctx.log(`no raid on ${name}: ${outside} goods outside the stores is not worth the fight`);
        if (known) noteDryLook(ctx, targetId);
        return visit;
      }
    }
    // Then the army, when the Lodge can count one: the dear look, kept for a
    // ruler not yet proven. Without it the ladder's label is the estimate.
    if (!proven) await scoutFor(ctx, targetId, ["map_army"], SCOUT_FRESH_TICKS, { thrifty: true });
  }

  const verdict = judge(ctx, targetId, opts.mode, "loot");
  // With no count of a proven victim's army, the last blow stands in for one.
  const onRecord = proven && verdict.forecast === null;
  if (!opts.ordered && !verdict.go && !onRecord) {
    ctx.log(`${opts.mode} on ${name} called off: ${verdict.why}`);
    return visit;
  }
  // Rest before a blow that will be fought. Nobody rests to accept a surrender.
  if (!verdict.forecast?.yields) {
    const before = me(ctx.b).army.stamina;
    const gained = await restForFight(ctx, { rest: opts.params?.rest !== false });
    if (gained > 0) visit.notes.push(`rested ${before} → ${before + gained}`);
  }
  const r = await strike(ctx, targetId, opts.mode, verdict.forecast);
  if (!r.ok) {
    ctx.log(`${opts.mode} on ${name} refused: ${r.note}`);
    return visit;
  }
  visit.blows++;
  visit.notes.push(r.note);
  // The screen is bought back before anything else: the next blow needs it.
  const hired = await rehireScreen(ctx);
  if (hired) visit.notes.push(hired);
  if (opts.mode === "raid") {
    if (r.yielded) await stormWhileTheyYield(ctx, targetId, visit);
    // A lost fight ends it, and the victim book has dropped them. A haul
    // that paid little is not gone back for in the same login.
    const worthMore = (r.yielded || r.won) && (r.goods ?? 0) >= POOR_RAID_GOODS && isVictim(ctx, targetId);
    visit.left = worthMore && outside !== null ? Math.max(0, outside - (r.goods ?? 0)) : null;
  }
  return visit;
}

// ── The round ───────────────────────────────────────────────────────────────

/**
 * The next ruler to visit: the victims and candidates not yet tried. With
 * `pressed`, the fourth victim is allowed: nothing has been hit this login
 * and the day's goal is not met.
 */
function nextRuler(ctx: Ctx, tried: Set<string>, struck: number): string | undefined {
  const fresh = (ids: string[]) => ids.find((id) => !tried.has(id));
  const pick = fresh(quarries(ctx));
  if (pick) return pick;
  const pressed = struck === 0 && attacksToday(ctx) < attackGoal(ctx);
  return pressed ? fresh(quarries(ctx, true)) : undefined;
}

async function round(ctx: Ctx, params: Record<string, unknown> | undefined): Promise<PlaybookResult> {
  rememberReports(ctx);
  const notes: string[] = [];
  const halt = raidingHalt(ctx);
  if (halt) {
    // The peace and the shield are time to get ready in. Every other halt is a wait.
    const quiet = (inPeace(ctx.b) || holdingShield(ctx)) && !ctx.b.meta.winner;
    if (quiet && !readyToRaid(ctx)) notes.push(...(await prepare(ctx)));
    ctx.log(`no raiding: ${halt}`);
    return notes.length ? did(notes.join("; ")) : NO;
  }
  if (!readyToRaid(ctx)) {
    ctx.db.set(ctx.bot.botId, "raidReady", false);
    notes.push(...(await prepare(ctx)));
    return notes.length ? did(`${notes.join("; ")}; no raid before the scouts can look`) : NO;
  }

  ctx.db.set(ctx.bot.botId, "raidReady", true);
  const asked = ctx.llmUp ? text(params?.targetId) : "";
  const mode = ctx.llmUp && text(params?.mode) === "siege" ? "siege" : "raid";
  const tried = new Set<string>();
  const startedWith = blowsThisLogin(ctx);
  let scoutsShort = 0;

  // What each ruler raided this login still has outside, for a second call.
  const more = new Map<string, number>();
  const call = async (targetId: string, ordered: boolean, outside?: number) => {
    const v = await visitRuler(ctx, targetId, { ordered, mode: ordered ? mode : "raid", params, outside });
    notes.push(...v.notes);
    scoutsShort = Math.max(scoutsShort, v.scoutsShort);
    if (v.left !== null && v.left >= RAID_MIN_GOODS) more.set(targetId, v.left);
    else more.delete(targetId);
    return v;
  };
  const open = () => !ctx.act.spent && hasTurns(ctx) && blowsLeftThisLogin(ctx) > 0 && !raidingHalt(ctx);

  if (asked) {
    tried.add(asked);
    await call(asked, true);
  }
  // Once round every victim, and a new one while there is room for it.
  while (open()) {
    const targetId = nextRuler(ctx, tried, blowsThisLogin(ctx) - startedWith);
    if (!targetId) break;
    tried.add(targetId);
    await call(targetId, false);
  }
  // Then back to those with enough still outside, while this login has attacks left.
  while (open() && more.size > 0) {
    const [targetId, outside] = [...more.entries()].sort((a, b) => b[1] - a[1])[0];
    const v = await call(targetId, false, outside);
    if (v.blows === 0) more.delete(targetId);
  }

  // The loot goes indoors before anyone comes for it.
  if (blowsThisLogin(ctx) > startedWith) {
    let banked = await bankAllGold(ctx);
    for (const r of RESOURCES) banked += await bankAll(ctx, r);
    if (banked > 0) notes.push("carried the loot indoors");
  }
  const corps = await improveCorps(ctx, Math.max(scoutsShort, scoutsNeededToRaid(ctx) - scouts(ctx)));
  if (corps) notes.push(corps);
  const made = blowsThisLogin(ctx) - startedWith;
  if (made > 0) notes.push(`${attacksToday(ctx)} attacks today`);
  return notes.length ? did(notes.join("; ")) : NO;
}

export const raiding: Playbook[] = [
  play(80, {
    want: (ctx) => {
      if (raidingHalt(ctx)) {
        const quiet = (inPeace(ctx.b) || holdingShield(ctx)) && !ctx.b.meta.winner;
        return quiet && !readyToRaid(ctx) && canPrepare(ctx) ? WANT_TO_PREPARE : 0;
      }
      if (!readyToRaid(ctx)) return canPrepare(ctx) ? WANT_BELOW_GOAL : 0;
      if (blowsLeftThisLogin(ctx) <= 0) return 0;
      const belowGoal = attacksToday(ctx) < attackGoal(ctx);
      if (!quarries(ctx, belowGoal).length) return 0;
      return belowGoal ? WANT_BELOW_GOAL : WANT_TO_CEILING;
    },
    // params: { targetId?, mode?: "raid" | "siege", rest?: false } — an LLM may name the target; the caps hold.
    run: round,
  }),
];
