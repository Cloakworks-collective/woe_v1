// OFFENCE — playbooks 39–48. Raids, sieges, bombardments and revenges.
//
// The rules of the game every playbook here plans around:
//   · every attack opens the victim's 18-hour revenge on the bot;
//   · a revenge cannot be surrendered to or sallied against, and hits harder;
//   · a defender who is tired or badly outweighed lays down arms to anything
//     else, and then nobody dies. In war that makes an overwhelming raid a bad
//     trade: no kills for the tally, and a revenge handed over;
//   · sellswords die before regulars, so a revenge kills most regulars when
//     it lands just after another blow has killed the screen.
//
// Every bot raids for its living; character only sets how many attacks it
// makes in a day. The raiding round (playbook 80, raiding.ts) is where most of
// them are made. Raids, castle attacks and experience hunts here spend from
// the same day's count and the same per-login share, so the ceiling holds
// whichever playbook runs. No bot starts a fight under the opening peace or
// its shield, under an order to stand down, while its own side holds the
// victory clock, or with four revenges open against it. With an LLM up, the
// LLM names the target and the playbook does as asked, within those caps.

import { ACTION_TURNS, BOMBARD_ORDER, SORTIE, SPYING, STAMINA, TOWN_AIMS, TREBUCHET_ORDER, ranked } from "../../lib/constants";
import type { CounterType } from "../../lib/constants";
import {
  crewGear,
  matchupMultiplier,
  mercPrice,
  regularsLost,
  repairSiege,
  resolveBattle,
  restAffordablePoints,
  restFoodCost,
  restTroops,
  setArcherOrder,
  setBombardOrder,
  setTownAim,
  setTrebuchetOrder,
  wonderDiscount,
  type Player,
} from "../../lib/engine";
import {
  REVENGES_LIMIT,
  angryAt,
  atRevengeLimit,
  attacksLeftToday,
  noteBlow,
  paidLittle,
  revengeBar,
  roomForVictim,
  victims,
} from "../directives";
import { retaliateAgainst } from "../ledger";
import type { Ctx, Playbook, PlaybookResult } from "../types";
import {
  ARMS,
  DAY,
  RESOURCES,
  atWar,
  clockRunning,
  gold,
  goldReserve,
  inPeace,
  isEnemy,
  ladderRow,
  me,
  regulars,
  revengesAgainst,
  stock,
  tick,
} from "../view";
import { fillScreen, rest } from "./army";
import { standingDown as clanStandingDown } from "./clanMember";
import { bankAll, bankAllGold, clanOf, hire, move, screenRoom } from "./common";
import {
  SCOUT_FRESH_TICKS,
  candidates,
  canScout,
  headsAtMost,
  headsLikely,
  outOfReach,
  picture,
  rememberReports,
  sabotage,
  scoutFor,
  shareReport,
  shortlist,
  standIn,
} from "./intel";
import { did, int, NO, play, text } from "./kit";
import { holdingShield } from "./setup";

// ── Thresholds (placeholders for the owner to tune) ─────────────────────────

/** Goods outside a target's stores below which a raid is not worth the fight. */
export const RAID_MIN_GOODS = 5000;
/** Gold outside a target's vault below which a castle attack is not worth the fight. */
export const SIEGE_MIN_GOLD = 20000;
/** Share of its own regulars one raid may be forecast to cost. Above this the losses are ruinous and the raid is called off. */
export const RUINOUS_LOSS_SHARE = 0.15;
/** Logins a bot makes in a game day. One login makes about the day's remaining attacks divided by the logins left. */
export const LOGINS_PER_DAY = 4;
/** The army is rested to full before a blow when its stamina is below this. */
export const REST_BELOW_STAMINA = 80;
/** Share of the bot's gold that may go on buying back sellswords after a blow. */
export const REHIRE_GOLD_SHARE = 0.5;
/** A follow-up castle attack expected to carry less gold than this is not made. */
export const POOR_CASTLE_FOLLOW_UP = 5000;
/** A revenge is clearly favourable when it is forecast to kill this many regulars for each of the bot's own lost. */
const REVENGE_KILL_RATIO = 2;
/** ...and at least this many regulars in all. */
const REVENGE_MIN_KILLS = 2;
/** With no scout report, a raid goes in when the bot's regulars outnumber the label estimate (the middle of the target's ladder band) by this much. */
export const BLIND_HEADS_ADVANTAGE = 1.5;
/** A revenge cannot be yielded to, so with no report it asks for a wider margin. */
const BLIND_REVENGE_ADVANTAGE = 2;
/** A revenge operation asks for the softening this far ahead (8 hours), so clanmates see it at their next login. */
const OP_LEAD_TICKS = 48;
/** With less than this left of the window (1 hour) there is no time to call for support. */
const OP_MIN_LEAD_TICKS = 6;
/** The revenge strike is planned to land at least this many ticks before the window closes. */
const OP_MARGIN_TICKS = 3;
/** A win must pay at least this multiple of experience to be worth hunting (the game pays 2 to 3 above 1.25 times the bot's score). */
const HUNT_MIN_MULTIPLE = 2;
/** The bot's regulars must outnumber a garrison by this much before it bombards one that may sally. */
const BOMBARD_GUARD_RATIO = 1.5;
/** A campaign not finished in this many ticks (a day) is dropped. */
const CAMPAIGN_MAX_TICKS = DAY;
/** A revenge verdict is reconsidered after this many ticks (3 hours). */
const TRIAGE_FRESH_TICKS = 18;
/** Strikes remembered for the after-battle reckoning. */
const STRIKES_KEPT = 12;

const REVENGE_STRIKE = "revenge-strike";
type FightMode = "raid" | "siege" | "revenge";
type AttackMode = FightMode | "bombard";

const nameOf = (ctx: Ctx, id: string): string => ladderRow(ctx.b, id)?.name ?? "an unknown ruler";

// ── What an attack costs in revenges ────────────────────────────────────────

/** Revenges the bot may still let others open against it. */
export const revengeBudget = (ctx: Ctx): number => REVENGES_LIMIT - revengesAgainst(ctx.b);

/** Whether the revenge limits would let the bot strike this ruler (directives.ts, `revengeBar`). */
export const mayProvoke = (ctx: Ctx, targetId: string): boolean => revengeBar(ctx, targetId) === null;

export const hasTurns = (ctx: Ctx): boolean => me(ctx.b).turnsAvailable >= ACTION_TURNS.ATTACK_COST;

/**
 * The standing posture the clan-member playbooks keep (war posture, playbook
 * 59): an order in the hall, or the bot's own. While it says to stand down or
 * to shelter, the bot starts no fights.
 */
export function standingDown(ctx: Ctx): boolean {
  if (clanStandingDown(ctx)) return true;
  const posture = ctx.db.get<{ what?: string; untilTick?: number } | null>(ctx.bot.botId, "posture", null);
  if (!posture || (posture.what !== "stand_down" && posture.what !== "shelter")) return false;
  return typeof posture.untilTick !== "number" || posture.untilTick > tick(ctx.b);
}

/**
 * Why the bot starts no fight now, or null. Raiding stands down completely in
 * each of these cases. There is no order to give the game: standing down is
 * simply not attacking, and at four revenges not resting either.
 */
export function raidingHalt(ctx: Ctx): string | null {
  const p = me(ctx.b);
  if (ctx.b.meta.winner) return "the age has a winner";
  if (inPeace(ctx.b)) return "the era peace holds";
  if (holdingShield(ctx)) return "it keeps its newcomer shield";
  if (p.onVacation) return "it is away from the world";
  if (p.starving) return "a starving army will not march";
  if (atRevengeLimit(ctx)) return `${revengesAgainst(ctx.b)} revenges stand open against it`;
  if (standingDown(ctx)) return "the clan's order is to stand down";
  if (clockRunning(ctx.b)) return "its own side holds the victory clock";
  return null;
}

// ── The day's attacks, shared out over its logins ───────────────────────────

/** Attacks sent in this login so far, by any playbook or command. */
export const blowsThisLogin = (ctx: Ctx): number => ctx.act.done.filter((d) => d.name === "attack" && d.ok).length;

/**
 * The most attacks one login makes: what was left of the day's ceiling when
 * the login began, divided by the logins the day still has.
 */
export function loginShare(ctx: Ctx): number {
  const through = (tick(ctx.b) % DAY) / DAY;
  const loginsLeft = Math.max(1, Math.ceil((1 - through) * LOGINS_PER_DAY));
  return Math.ceil((attacksLeftToday(ctx) + blowsThisLogin(ctx)) / loginsLeft);
}

/** Attacks this login may still make: its share, the day's ceiling and the action turns in hand. */
export function blowsLeftThisLogin(ctx: Ctx): number {
  const byTurns = Math.floor(me(ctx.b).turnsAvailable / ACTION_TURNS.ATTACK_COST);
  return Math.max(0, Math.min(loginShare(ctx) - blowsThisLogin(ctx), attacksLeftToday(ctx), byTurns));
}

/** Whether the bot may start a fight nobody provoked: nothing holds it back, and this login has an attack left. */
export function mayStartFight(ctx: Ctx): boolean {
  return raidingHalt(ctx) === null && blowsLeftThisLogin(ctx) > 0;
}

// ── Forecasting a fight ─────────────────────────────────────────────────────

export interface Forecast {
  /** They would lay down arms: loot halved, nobody dies. Never true of a revenge. */
  yields: boolean;
  wins: boolean;
  myLost: number;
  theirLost: number;
  theirHiredLost: number;
}

const hotWarWith = (ctx: Ctx, targetId: string): boolean =>
  Boolean(ctx.b.clan?.wars.find((w) => w.members.some((m) => m.id === targetId))?.hot);

/**
 * Fight the battle on paper: the game's own resolver, the bot's real army and
 * a stand-in for the target built from the last scout report, with even luck
 * and every reported count raised by the report's margin of error. Null when
 * no fresh report counts their army. `softened` forecasts the blow after
 * clanmates have done their part: the sellsword screen dead and the wall at
 * the breach.
 */
export function rehearse(ctx: Ctx, targetId: string, mode: FightMode, opts: { softened?: boolean } = {}): Forecast | null {
  const pic = picture(ctx, targetId);
  if (!pic.army) return null;
  const foe: Player = standIn(ctx, targetId, pic, true);
  if (opts.softened) {
    for (const arm of ["footmen", "archers", "cavalry"] as const) foe.army.mercenaries[arm] = { light: 0, medium: 0, heavy: 0 };
    foe.wallIntegrity = Math.min(foe.wallIntegrity, SPYING.WALL_FLOOR);
  }
  try {
    const { report } = resolveBattle(me(ctx.b), foe, mode, {
      rng: () => 0.5,
      warBonus: hotWarWith(ctx, targetId),
      battleId: "rehearsal",
      tick: tick(ctx.b),
    });
    return {
      yields: Boolean(report.yielded),
      wins: report.victor === "attacker",
      myLost: regularsLost(report.attackerLosses),
      theirLost: regularsLost(report.defenderLosses),
      theirHiredLost: report.defenderLosses.mercenaries,
    };
  } catch {
    return null; // a stand-in the resolver cannot read is no forecast at all
  }
}

interface Verdict {
  go: boolean;
  why: string;
  forecast: Forecast | null;
}

/**
 * The fixed judgement the rules use in place of an LLM's.
 *   loot  a raid or castle attack: a real fight against a near equal, taken
 *         when it is won without ruinous losses to the bot's regulars
 *         (RUINOUS_LOSS_SHARE). A surrender is welcome, except from an enemy
 *         in a clan war who holds no revenge on the bot yet: no kills for the
 *         tally, and a war revenge given away
 *   kill  a revenge: it must be won and kill well more than it costs
 *   xp    an experience hunt: a real fight, won without ruinous losses (a surrender pays nothing)
 * With no report that counts their army, the ladder's label stands in: the
 * soldiers it most likely means, against the bot's regulars.
 */
export function judge(ctx: Ctx, targetId: string, mode: FightMode, aim: "loot" | "kill" | "xp", opts: { softened?: boolean } = {}): Verdict {
  const f = rehearse(ctx, targetId, mode, opts);
  const say = (go: boolean, why: string): Verdict => ({ go, why, forecast: f });
  if (!f) {
    // A revenge is measured against the most they can have; a raid against the likeliest.
    const row = ladderRow(ctx.b, targetId);
    const heads = row ? (aim === "kill" ? headsAtMost(row) : headsLikely(row)) : Infinity;
    const edge = regulars(ctx.b) / Math.max(1, heads);
    const needed = aim === "kill" ? BLIND_REVENGE_ADVANTAGE : BLIND_HEADS_ADVANTAGE;
    return edge >= needed
      ? say(true, `no report, but the ladder calls their army ${row?.troops ?? "small"} and ours outnumbers it`)
      : say(false, "no fresh scout report, and the ladder does not show them outnumbered");
  }
  const cost = `forecast: kill ${f.theirLost} regulars, lose ${f.myLost}`;
  if (aim === "kill") {
    if (!f.wins) return say(false, `${cost}, and lose the field`);
    if (angryAt(ctx, targetId)) return say(true, `${cost}; the grudge is past bearing`);
    const good = f.theirLost >= REVENGE_MIN_KILLS && f.theirLost >= REVENGE_KILL_RATIO * f.myLost;
    return say(good, cost);
  }
  if (f.yields) {
    if (aim === "xp") return say(false, "they would surrender, which pays no experience");
    const newWarRevenge = isEnemy(ctx.b, targetId) && !ladderRow(ctx.b, targetId)?.holdsRevengeOnMe;
    return newWarRevenge ? say(false, "they would surrender: no kills for the war, and a revenge given away") : say(true, "they would lay down arms");
  }
  if (!f.wins) return say(false, `${cost}, and lose the field`);
  const cap = Math.floor(regulars(ctx.b) * RUINOUS_LOSS_SHARE);
  return f.myLost <= cap ? say(true, cost) : say(false, `${cost}, which is ruinous`);
}

// ── Striking ────────────────────────────────────────────────────────────────

interface StrikeNote {
  battleId: string;
  targetId: string;
  name: string;
  mode: AttackMode;
  tick: number;
  expect: { myLost: number; theirLost: number } | null;
  got: { victor: string; yielded: boolean; myLost: number; theirLost: number; lootGold: number } | null;
  settled: boolean;
}

const strikesMade = (ctx: Ctx): StrikeNote[] => ctx.db.get<StrikeNote[]>(ctx.bot.botId, "strikes", []);
const saveStrikes = (ctx: Ctx, list: StrikeNote[]): void => ctx.db.set(ctx.bot.botId, "strikes", list.slice(-STRIKES_KEPT));

export interface StrikeResult {
  ok: boolean;
  note: string;
  battleId?: string;
  /** The bot took the field (a surrender is not a win). */
  won?: boolean;
  /** They laid down arms: nobody died and the loot was halved. */
  yielded?: boolean;
  /** Goods and gold the bot holds more of than before the blow. */
  goods?: number;
  gold?: number;
}

/** Everything the bot holds of the four goods, in the stores and outside them. */
const goodsHeld = (ctx: Ctx): number => RESOURCES.reduce((sum, r) => sum + stock(ctx.b, r), 0);

/**
 * Send one attack and read the result. The directives are checked by the
 * action layer; a refusal comes back as `ok: false` with the reason. What was
 * forecast is kept beside what happened, for the after-battle reckoning.
 */
export async function strike(ctx: Ctx, targetId: string, mode: AttackMode, expect: Forecast | null = null): Promise<StrikeResult> {
  const name = nameOf(ctx, targetId);
  if (!hasTurns(ctx)) return { ok: false, note: "not enough action turns to attack" };
  // The briefing reports looted gold but not looted goods, so the haul is
  // measured on the bot's own stores, before anything is spent from them.
  const before = { goods: goodsHeld(ctx), gold: gold(ctx.b) };
  const r = await ctx.act.cmd("attack", { targetId, mode });
  if (!r.ok) return { ok: false, note: r.message ?? "the attack was refused" };
  await ctx.refresh();
  const haul = { goods: Math.max(0, Math.round(goodsHeld(ctx) - before.goods)), gold: Math.max(0, Math.round(gold(ctx.b) - before.gold)) };
  const battle = ctx.b.battles.find((x) => x.id === r.battleId);
  // A raid or a castle attack is written into the victim book with what it
  // brought home. A victim that has stopped paying is dropped there.
  if (battle && (mode === "raid" || mode === "siege")) {
    noteBlow(ctx, targetId, name, {
      battleId: battle.id,
      tick: battle.tick,
      mode,
      won: battle.victor === "attacker",
      yielded: battle.yielded,
      goods: haul.goods,
      gold: haul.gold,
    });
  }
  const got = battle
    ? { victor: battle.victor, yielded: battle.yielded, myLost: battle.myRegularsLost, theirLost: battle.theirRegularsLost, lootGold: battle.lootGold }
    : null;
  saveStrikes(ctx, [
    ...strikesMade(ctx),
    { battleId: r.battleId ?? "", targetId, name, mode, tick: tick(ctx.b), expect: expect ? { myLost: expect.myLost, theirLost: expect.theirLost } : null, got, settled: false },
  ]);
  const outcome = !got
    ? "sent"
    : mode === "bombard"
      ? `the wall lost ${Math.round((battle?.wallDamage ?? 0) * 100)}%`
      : got.yielded
        ? "they laid down arms"
        : `${got.victor === "attacker" ? "won" : "lost"}, killed ${got.theirLost} regulars, lost ${got.myLost}`;
  const carried = got && (mode === "raid" || mode === "siege") ? `, carried off ${mode === "raid" ? `${haul.goods} goods` : `${haul.gold} gold`}` : "";
  return {
    ok: true,
    battleId: r.battleId,
    note: `${mode} on ${name}: ${outcome}${carried}`,
    won: got ? got.victor === "attacker" && !got.yielded : undefined,
    yielded: got?.yielded,
    goods: haul.goods,
    gold: haul.gold,
  };
}

/**
 * Rest to full stamina with food, when the army is below REST_BELOW_STAMINA.
 * A rested line loses fewer regulars. The rules rest before a blow that will
 * be fought; an LLM must ask for it (`rest: true`) or forbid it (`rest:
 * false`). At four open revenges the directives refuse it: the bot waits.
 * Returns the points gained.
 */
export async function restForFight(ctx: Ctx, params: Record<string, unknown> | undefined): Promise<number> {
  if (ctx.llmUp ? params?.rest !== true : params?.rest === false) return 0;
  const now = me(ctx.b).army.stamina;
  if (now >= REST_BELOW_STAMINA || atRevengeLimit(ctx)) return 0;
  return rest(ctx, STAMINA.MAX - now);
}

/** Buy back the sellswords a blow killed, before the next one: they are what keeps the regulars alive. */
export async function rehireScreen(ctx: Ctx): Promise<string | null> {
  const hired = await fillScreen(ctx, REHIRE_GOLD_SHARE);
  return hired.length ? `re-hired sellswords: ${hired.join(", ")}` : null;
}

/**
 * Whether the bot owns gear that takes men over or through a wall: ropes,
 * ladders, siege towers or rams, with the engineers to work them.
 */
export function hasCastleGear(ctx: Ctx): boolean {
  const p = me(ctx.b);
  const crewed = crewGear(p.army.siegeGear, engineers(p));
  return crewed.ropes + crewed.ladders + crewed.siege_towers + crewed.rams > 0;
}

// ── Besieger's orders ───────────────────────────────────────────────────────

const engineers = (p: Player): number => p.army.siegeEngineers + p.army.mercenaries.engineers;
/** Trebuchets the bot can actually man, by the game's own crewing order. */
const crewedTrebuchets = (ctx: Ctx): number => crewGear(me(ctx.b).army.siegeGear, engineers(me(ctx.b))).trebuchets;

interface Orders {
  trebuchet: string;
  bombard: string;
  aim: string;
  archers: string;
}

const ordersNow = (p: Player): Orders => ({
  trebuchet: ranked(p.army.trebuchetOrder, TREBUCHET_ORDER).join(","),
  bombard: ranked(p.army.bombardOrder, BOMBARD_ORDER).join(","),
  aim: p.army.townAim ?? "random",
  archers: p.army.archerOrder ?? "stand",
});

/**
 * The trebuchet lists, town aim and archers' order that suit one target, from
 * the scouts' reading of its Battlements. Null when no report covers them.
 * What the target does not have goes to the back of each list, so no volley
 * is spent on an empty parapet.
 */
function ordersFor(ctx: Ctx, targetId: string, aim?: string): Orders | null {
  const pic = picture(ctx, targetId, DAY);
  if (!pic.walls) return null;
  const has = (c: CounterType) => (pic.walls?.counters[c] ?? 0) > 0;
  const works = (["counter_engine", "springalds", "hoardings"] as const).filter(has);
  const absent = (["counter_engine", "springalds", "hoardings"] as const).filter((c) => !has(c));
  // A castle attack clears the Battlements before the wall. A bombardment
  // silences the catapults that shoot back, then goes for the wall, since the
  // town only burns once the wall is at the breach.
  const duel = works.filter((c) => c === "counter_engine");
  const rest = works.filter((c) => c !== "counter_engine");
  const thinGuard = pic.army ? regulars(ctx.b) < BOMBARD_GUARD_RATIO * (pic.army.regulars + pic.army.sellswords) : false;
  return {
    trebuchet: [...works, "wall", ...absent].join(","),
    bombard: [...duel, "wall", ...rest, ...absent].join(","),
    aim: aim && aim in TOWN_AIMS ? aim : "stores",
    // If they sally at a thin gun line, the archers fall back and take half.
    archers: pic.orders?.sallies && thinGuard ? "fallback" : "stand",
  };
}

/** Set whichever of the four orders differ from what stands. Returns the ones changed. */
async function applyOrders(ctx: Ctx, want: Orders): Promise<string[]> {
  const now = ordersNow(me(ctx.b));
  const changed: string[] = [];
  if (want.trebuchet !== now.trebuchet && (await move(ctx, "setTrebuchetOrder", { order: want.trebuchet }, (p) => setTrebuchetOrder(p, want.trebuchet)))) changed.push("trebuchet list");
  if (want.bombard !== now.bombard && (await move(ctx, "setBombardOrder", { order: want.bombard }, (p) => setBombardOrder(p, want.bombard)))) changed.push("bombardment list");
  if (want.aim !== now.aim && (await move(ctx, "setTownAim", { aim: want.aim }, (p) => setTownAim(p, want.aim)))) changed.push(`town aim ${want.aim}`);
  if (want.archers !== now.archers && (await move(ctx, "setArcherOrder", { order: want.archers }, (p) => setArcherOrder(p, want.archers)))) changed.push(`archers ${want.archers}`);
  return changed;
}

/** Point the engines at a target before marching on it, when the bot has engines and a report to aim by. */
async function aimAt(ctx: Ctx, targetId: string, aim?: string): Promise<void> {
  if (me(ctx.b).army.siegeGear.trebuchets <= 0) return;
  const want = ordersFor(ctx, targetId, aim);
  if (want) await applyOrders(ctx, want);
}

/** The target the engines should be pointed at now: the campaign's, or the bot's next planned strike. */
function orderSubject(ctx: Ctx): string | undefined {
  const camp = campaign(ctx);
  if (camp) return camp.targetId;
  return ctx.db
    .appointments(ctx.bot.botId)
    .map((a) => text(a.payload.targetId))
    .find(Boolean);
}

// ── Unprovoked attacks: picking a target ────────────────────────────────────

/** With no count of their army, whether the ladder's label alone shows fewer men than the bot's regulars. */
export function weakOnSight(ctx: Ctx, targetId: string): boolean {
  const row = ladderRow(ctx.b, targetId);
  return Boolean(row) && regulars(ctx.b) >= BLIND_HEADS_ADVANTAGE * headsLikely(row!);
}

/**
 * The rulers one blow for loot may be aimed at, in order: the victims the bot
 * already lives off, those whose attacks have passed its retaliation mark
 * (the same count and the same limits apply to them), and, while it has room
 * for another victim, the best new candidates.
 */
export function quarries(ctx: Ctx, pressed = false): string[] {
  const out: string[] = [];
  const add = (id: string) => {
    if (!out.includes(id) && !outOfReach(ctx, id, "army")) out.push(id);
  };
  for (const v of victims(ctx)) add(v.id);
  for (const g of retaliateAgainst(ctx)) add(g.playerId);
  if (roomForVictim(ctx, pressed)) for (const row of candidates(ctx).slice(0, 3)) add(row.id);
  return out;
}

/**
 * The best ruler for one kind of unprovoked attack, or undefined.
 * Cheap: it reads reports the bot already has and rehearses nothing.
 */
function prospect(ctx: Ctx, kind: "raid" | "siege" | "hunt"): string | undefined {
  const mine = Math.max(1, ctx.b.empire.score);
  for (const id of quarries(ctx)) {
    const row = ladderRow(ctx.b, id);
    if (!row || row.iHoldRevenge) continue; // a revenge held on them is the better blow
    const pic = picture(ctx, id);
    if (kind === "hunt") {
      if (pic.army && matchupMultiplier(row.score / mine) >= HUNT_MIN_MULTIPLE) return id;
    } else if (kind === "siege") {
      // A wall is never stormed blind: the army and the gold must both be counted.
      if (pic.army && pic.gold && pic.gold.reach >= SIEGE_MIN_GOLD) return id;
    } else {
      if (pic.goods && pic.goods.outside < RAID_MIN_GOODS) continue;
      // With no fresh survey, a victim whose last raid paid is worth another.
      const last = victims(ctx).find((v) => v.id === id)?.blows.slice(-1)[0];
      const pays = Boolean(pic.goods) || Boolean(last && !paidLittle(last));
      if (pays && (pic.army || weakOnSight(ctx, id))) return id;
    }
  }
  return undefined;
}

/** One unprovoked blow for loot or experience, shared by playbooks 39, 40 and 46. */
async function unprovoked(
  ctx: Ctx,
  params: Record<string, unknown> | undefined,
  kind: "raid" | "siege" | "hunt",
): Promise<PlaybookResult> {
  // Raiding stands down for everyone, an LLM included.
  if (raidingHalt(ctx)) return NO;
  rememberReports(ctx);
  const asked = text(params?.targetId);
  const targetId = asked || (mayStartFight(ctx) ? prospect(ctx, kind) : undefined);
  if (!targetId || outOfReach(ctx, targetId, "army") || !mayProvoke(ctx, targetId) || attacksLeftToday(ctx) <= 0) return NO;
  const mode: FightMode = kind === "siege" ? "siege" : "raid";
  const verdict = judge(ctx, targetId, mode, kind === "hunt" ? "xp" : "loot");
  // An LLM that names a target has made the judgement itself.
  if (!(ctx.llmUp && asked) && !verdict.go) {
    ctx.log(`${kind} on ${nameOf(ctx, targetId)} called off: ${verdict.why}`);
    return NO;
  }
  if (mode === "siege") await aimAt(ctx, targetId);
  if (!verdict.forecast?.yields) await restForFight(ctx, params);
  const r = await strike(ctx, targetId, mode, verdict.forecast);
  if (!r.ok) {
    ctx.log(`${kind} on ${nameOf(ctx, targetId)} refused: ${r.note}`);
    return NO;
  }
  const hired = await rehireScreen(ctx);
  return did(hired ? `${r.note}; ${hired}` : r.note);
}

// ── Bombardment ─────────────────────────────────────────────────────────────

/** Whether the bot's guard is enough to bombard this ruler without losing the gun line to a sally. */
function gunLineSafe(ctx: Ctx, targetId: string): boolean {
  const pic = picture(ctx, targetId);
  if (!pic.army) return false;
  if (pic.army.stamina < SORTIE.MIN_STAMINA || pic.orders?.sallies === false) return true;
  return regulars(ctx.b) >= BOMBARD_GUARD_RATIO * (pic.army.regulars + pic.army.sellswords);
}

/** Whom the rules would bombard: a ruler the bot has sworn to go after, or an enemy member in a war. */
function bombardSubject(ctx: Ctx): string | undefined {
  // A bombardment opens a revenge like any attack, so on its own judgement the
  // bot keeps every stand-down the raiding round keeps, four revenges included.
  // Anger lifts the limit only for a direct order or a revenge (spec, Grudges).
  if (crewedTrebuchets(ctx) <= 0 || raidingHalt(ctx) || !hasTurns(ctx)) return undefined;
  return shortlist(ctx, 10).find(
    (t) => (t.enemy || t.grudge > ctx.char.grudgeRetaliateAt) && mayProvoke(ctx, t.id) && gunLineSafe(ctx, t.id),
  )?.id;
}

async function bombard(ctx: Ctx, targetId: string, aim?: string): Promise<StrikeResult> {
  if (crewedTrebuchets(ctx) <= 0) return { ok: false, note: "no manned trebuchets" };
  await aimAt(ctx, targetId, aim);
  return strike(ctx, targetId, "bombard");
}

// ── The full campaign ───────────────────────────────────────────────────────

interface Campaign {
  targetId: string;
  /** 0 bombard the stores open · 1 raid what spills · 2 storm the castle. */
  stage: 0 | 1 | 2;
  startedTick: number;
}

/** The campaign in progress, if it is still young enough to finish. */
function campaign(ctx: Ctx): Campaign | null {
  const c = ctx.db.get<Campaign | null>(ctx.bot.botId, "campaign", null);
  return c && tick(ctx.b) - c.startedTick <= CAMPAIGN_MAX_TICKS ? c : null;
}

/**
 * A campaign is three blows at one ruler. The first opens their revenge and
 * each later one re-arms it, so on the rules alone it is begun only with no
 * other revenge standing against the bot: the directive would stop the second
 * blow otherwise.
 */
function campaignTarget(ctx: Ctx): string | undefined {
  if (!mayStartFight(ctx) || crewedTrebuchets(ctx) <= 0) return undefined;
  if (!ctx.llmUp && revengesAgainst(ctx.b) > 0) return undefined;
  return shortlist(ctx, 10).find((t) => {
    const pic = picture(ctx, t.id);
    return !t.revenge && Boolean(pic.army && pic.walls) && gunLineSafe(ctx, t.id);
  })?.id;
}

async function runCampaign(ctx: Ctx, params: Record<string, unknown> | undefined): Promise<PlaybookResult> {
  if (holdingShield(ctx)) return NO;
  rememberReports(ctx);
  const asked = text(params?.targetId);
  if (!(ctx.llmUp && asked) && raidingHalt(ctx)) return NO;
  let camp = campaign(ctx);
  if (asked && camp?.targetId !== asked) camp = { targetId: asked, stage: 0, startedTick: tick(ctx.b) };
  if (!camp) {
    const targetId = campaignTarget(ctx);
    if (!targetId) return NO;
    camp = { targetId, stage: 0, startedTick: tick(ctx.b) };
  }
  const ordered = ctx.llmUp && Boolean(asked);
  const notes: string[] = [];
  const end = (why?: string): PlaybookResult => {
    ctx.db.set(ctx.bot.botId, "campaign", null);
    if (why) notes.push(why);
    return notes.length ? did(notes.join("; ")) : NO;
  };
  if (outOfReach(ctx, camp.targetId, "army")) return end(`campaign against ${nameOf(ctx, camp.targetId)} dropped: ${outOfReach(ctx, camp.targetId, "army")}`);

  while (!ctx.act.spent && hasTurns(ctx) && mayProvoke(ctx, camp.targetId)) {
    if (camp.stage === 0) {
      if (!ordered && !gunLineSafe(ctx, camp.targetId)) return end("campaign called off: the gun line would not hold a sally");
      const r = await bombard(ctx, camp.targetId, "stores");
      if (!r.ok) break;
      notes.push(r.note);
      camp.stage = 1;
    } else {
      const mode: FightMode = camp.stage === 1 ? "raid" : "siege";
      const verdict = judge(ctx, camp.targetId, mode, "loot");
      if (!ordered && !verdict.go) return end(`campaign called off before the ${mode}: ${verdict.why}`);
      if (mode === "siege") await aimAt(ctx, camp.targetId);
      if (!verdict.forecast?.yields) await restForFight(ctx, params);
      const r = await strike(ctx, camp.targetId, mode, verdict.forecast);
      if (!r.ok) break;
      notes.push(r.note);
      if (camp.stage === 2) return end();
      camp.stage = 2;
    }
    ctx.db.set(ctx.bot.botId, "campaign", camp);
  }
  // Out of turns, budget or leave to strike: the stage is kept for the next login.
  ctx.db.set(ctx.bot.botId, "campaign", camp);
  return notes.length ? did(notes.join("; ")) : NO;
}

// ── Revenges ────────────────────────────────────────────────────────────────

type Held = Ctx["b"]["revenges"]["held"][number];

/** Revenges the bot holds and could deliver now, the one closing soonest first. */
function revengesHeld(ctx: Ctx): Held[] {
  return ctx.b.revenges.held.filter((r) => !outOfReach(ctx, r.playerId, "army")).sort((a, b) => a.expiresAtTick - b.expiresAtTick);
}

const heldOn = (ctx: Ctx, targetId: string): Held | undefined => ctx.b.revenges.held.find((r) => r.playerId === targetId);

/** The bot's appointment to strike this ruler, if it has made one. */
const strikePlanned = (ctx: Ctx, targetId: string) =>
  ctx.db.appointments(ctx.bot.botId).find((a) => a.kind === REVENGE_STRIKE && text(a.payload.targetId) === targetId);

interface Triage {
  verdict: "take" | "operate" | "lapse";
  why: string;
  tick: number;
  /** The attack this revenge answers; a new attack from the same ruler is a new decision. */
  sinceTick: number;
}

const triageBook = (ctx: Ctx): Record<string, Triage> => ctx.db.get<Record<string, Triage>>(ctx.bot.botId, "triage", {});

/** The standing verdict on a held revenge, if one was reached lately for this same attack. */
function verdictOn(ctx: Ctx, r: Held): Triage | undefined {
  const v = triageBook(ctx)[r.playerId];
  return v && v.sinceTick === r.sinceTick && tick(ctx.b) - v.tick <= TRIAGE_FRESH_TICKS ? v : undefined;
}

const clanmates = (ctx: Ctx): number => (ctx.b.clan?.members ?? []).filter((m) => m.id !== ctx.b.empire.id).length;

/**
 * The tick clanmates should land their softening blows: OP_LEAD_TICKS ahead
 * when the window allows, sooner when it is closing, and null when there is
 * no time left to call anyone. The revenge itself lands one tick later.
 */
export function softeningTick(now: number, expiresAtTick: number): number | null {
  const room = expiresAtTick - OP_MARGIN_TICKS - 1 - now;
  return room < OP_MIN_LEAD_TICKS ? null : now + Math.min(room, OP_LEAD_TICKS);
}

/** Tidy up after a revenge is delivered or lost: the appointment, the clan's ask, the verdict. */
async function closeRevenge(ctx: Ctx, targetId: string, askId: string): Promise<void> {
  const planned = strikePlanned(ctx, targetId);
  const ask = askId || text(planned?.payload.askId);
  if (planned) ctx.db.finishAppointment(planned.id);
  if (ask && ctx.b.clan?.asks.some((a) => a.id === ask)) await ctx.act.ok("clanAskAnswer", { askId: ask });
  const book = triageBook(ctx);
  delete book[targetId];
  ctx.db.set(ctx.bot.botId, "triage", book);
}

/**
 * Deliver a revenge. `ordered` means the decision is already made (an
 * appointment the clan is counting on, or an LLM naming the target), so the
 * blow goes in whether or not anyone softened the target first. Otherwise it
 * goes in only when the forecast is clearly favourable.
 */
async function takeRevenge(
  ctx: Ctx,
  targetId: string,
  ordered: boolean,
  params: Record<string, unknown> | undefined,
): Promise<PlaybookResult> {
  const name = nameOf(ctx, targetId);
  const askId = text(params?.askId);
  if (!heldOn(ctx, targetId)) {
    await closeRevenge(ctx, targetId, askId);
    ctx.log(`no revenge is open on ${name}`);
    return NO;
  }
  const bar = outOfReach(ctx, targetId, "army");
  if (bar) {
    ctx.log(`revenge on ${name} must wait: ${bar}`);
    return NO;
  }
  const verdict = judge(ctx, targetId, "revenge", "kill");
  if (!ordered && !verdict.go) {
    ctx.log(`revenge on ${name} not taken: ${verdict.why}`);
    return NO;
  }
  await aimAt(ctx, targetId);
  await restForFight(ctx, params);
  const r = await strike(ctx, targetId, "revenge", verdict.forecast);
  if (!r.ok) {
    ctx.log(`revenge on ${name} refused: ${r.note}`);
    return NO;
  }
  await closeRevenge(ctx, targetId, askId);
  return did(r.note);
}

/**
 * The holder's side of a revenge operation: name the tick for the softening,
 * ask the clan for it, and make the appointment to strike one tick later.
 * Then do the softening that costs the bot nothing: a shared scout report,
 * and spies under the wall.
 */
async function openOperation(ctx: Ctx, targetId: string, params: Record<string, unknown> | undefined): Promise<PlaybookResult> {
  const held = heldOn(ctx, targetId);
  if (!held || strikePlanned(ctx, targetId) || clanmates(ctx) === 0 || outOfReach(ctx, targetId, "army")) return NO;
  const now = tick(ctx.b);
  const last = held.expiresAtTick - OP_MARGIN_TICKS - 1;
  const asked = int(params?.atTick);
  const at = ctx.llmUp && asked > now && asked <= last ? asked : softeningTick(now, held.expiresAtTick);
  if (at === null) return NO;
  const name = nameOf(ctx, targetId);
  const body = text(params?.text) || `I hold a revenge on ${name}. Soften them at tick ${at}: wall, Battlements, sellswords. My blow lands at ${at + 1}.`;
  const r = await ctx.act.cmd("clanAsk", { kind: "support", targetId, atTick: at, text: body, forTicks: at - now + 3 });
  if (!r.ok) return NO;
  await ctx.refresh();
  const askId = r.id ?? ctx.b.clan?.asks.find((a) => a.byId === ctx.b.empire.id && a.kind === "support" && a.targetId === targetId)?.id ?? "";
  ctx.db.addAppointment({
    id: `revenge:${ctx.bot.botId}:${targetId}:${held.sinceTick}`,
    botId: ctx.bot.botId,
    atTick: at + 1,
    kind: REVENGE_STRIKE,
    payload: { targetId, askId },
  });
  // The record playbook 61 reads, so one revenge is never called out twice.
  const called = ctx.db.get<{ targetId: string; askId: string; atTick: number }[]>(ctx.bot.botId, "announced", []);
  ctx.db.set(ctx.bot.botId, "announced", [...called.filter((c) => c.atTick + 1 >= now && c.targetId !== targetId), { targetId, askId, atTick: at }]);
  const notes = [`asked the clan to soften ${name} at tick ${at}; revenge set for ${at + 1}`];

  for (const s of await scoutFor(ctx, targetId, ["map_army", "map_defences"])) {
    if (await shareReport(ctx, s.reportId)) notes.push(`shared ${s.op}`);
  }
  const spied = await sabotage(ctx, targetId, "sabotage_walls");
  if (spied?.done) notes.push(spied.note);
  return did(notes.join("; "));
}

/** Decide one held revenge on the rules: take it alone, take it with the clan's help, or let it lapse. */
function triage(ctx: Ctx, r: Held): Triage {
  const stamp = { tick: tick(ctx.b), sinceTick: r.sinceTick };
  if (!mayProvoke(ctx, r.playerId)) return { verdict: "lapse", why: "too many revenges already stand against the bot", ...stamp };
  const alone = judge(ctx, r.playerId, "revenge", "kill");
  if (alone.go) return { verdict: "take", why: alone.why, ...stamp };
  // Not good enough alone. It may be once clanmates have killed the screen
  // and opened the wall, if there is a clan and time to ask it.
  if (clanmates(ctx) > 0 && softeningTick(tick(ctx.b), r.expiresAtTick) !== null) {
    const helped = judge(ctx, r.playerId, "revenge", "kill", { softened: true });
    if (helped.forecast && helped.go) return { verdict: "operate", why: `after softening, ${helped.why}`, ...stamp };
  }
  return { verdict: "lapse", why: alone.why, ...stamp };
}

async function runTriage(ctx: Ctx): Promise<PlaybookResult> {
  rememberReports(ctx);
  const notes: string[] = [];
  const book = triageBook(ctx);
  // Verdicts on revenges that have closed are dropped.
  for (const id of Object.keys(book)) if (!heldOn(ctx, id)) delete book[id];

  for (const r of revengesHeld(ctx)) {
    if (ctx.act.spent) break;
    if (strikePlanned(ctx, r.playerId) || verdictOn(ctx, r)) continue;
    // A revenge is weighed on a count of their army where the bot can get one.
    await scoutFor(ctx, r.playerId, ["map_army", "map_defences"]);
    const held = heldOn(ctx, r.playerId) ?? r;
    const v = triage(ctx, held);
    book[r.playerId] = v;
    ctx.db.set(ctx.bot.botId, "triage", book);
    notes.push(`revenge on ${r.name}: ${v.verdict} (${v.why})`);
    // With an LLM up the verdict is advice for it. On the rules alone nobody
    // else will act on it this login, so the bot does.
    if (ctx.llmUp) continue;
    const done = v.verdict === "take" ? await takeRevenge(ctx, r.playerId, false, undefined) : v.verdict === "operate" ? await openOperation(ctx, r.playerId, undefined) : NO;
    if (done.did && done.note) notes.push(done.note);
  }
  // A revenge delivered above is no longer held; its verdict goes with it.
  ctx.db.set(ctx.bot.botId, "triage", Object.fromEntries(Object.entries(book).filter(([id]) => heldOn(ctx, id))));
  return notes.length ? did(notes.join("; ")) : NO;
}

/** The revenge the rules would deliver now: one triage has cleared, with no operation already planned around it. */
function revengeToTake(ctx: Ctx): Held | undefined {
  return revengesHeld(ctx).find((r) => !strikePlanned(ctx, r.playerId) && verdictOn(ctx, r)?.verdict === "take" && mayProvoke(ctx, r.playerId));
}

/** The revenge worth calling the clan in for. */
function revengeToOperate(ctx: Ctx): Held | undefined {
  if (clanmates(ctx) === 0) return undefined;
  return revengesHeld(ctx).find((r) => {
    if (strikePlanned(ctx, r.playerId) || !mayProvoke(ctx, r.playerId)) return false;
    if (softeningTick(tick(ctx.b), r.expiresAtTick) === null) return false;
    return ctx.llmUp ? verdictOn(ctx, r)?.verdict !== "lapse" : verdictOn(ctx, r)?.verdict === "operate";
  });
}

// ── After the battle ────────────────────────────────────────────────────────

/** Attacks in this briefing that the strike log does not know: ones an LLM ordered by command. */
const unloggedAttacks = (ctx: Ctx) => ctx.b.battles.filter((x) => x.iAttacked && !strikesMade(ctx).some((s) => s.battleId === x.id));

async function afterBattle(ctx: Ctx, params: Record<string, unknown> | undefined): Promise<PlaybookResult> {
  const notes: string[] = [];

  // The reckoning: what happened against what was forecast.
  const log = strikesMade(ctx);
  for (const x of unloggedAttacks(ctx)) {
    log.push({
      battleId: x.id,
      targetId: x.otherId,
      name: x.otherName,
      mode: x.mode as AttackMode,
      tick: x.tick,
      expect: null,
      got: { victor: x.victor, yielded: x.yielded, myLost: x.myRegularsLost, theirLost: x.theirRegularsLost, lootGold: x.lootGold },
      settled: false,
    });
  }
  for (const s of log.filter((x) => !x.settled)) {
    s.settled = true;
    if (!s.got) continue;
    const line =
      s.mode === "bombard"
        ? `bombarded ${s.name}`
        : s.got.yielded
          ? `${s.mode} on ${s.name}: they laid down arms`
          : `${s.mode} on ${s.name}: killed ${s.got.theirLost} regulars, lost ${s.got.myLost}`;
    const against = s.expect ? ` (forecast ${s.expect.theirLost} and ${s.expect.myLost})` : "";
    notes.push(line + against);
    // Kept on the ruler's ledger row, where the next plan against them will read it.
    const row = ctx.db.ledgerRow(ctx.bot.botId, s.targetId);
    if (row) ctx.db.saveLedger({ ...row, note: `${line}${against}, tick ${s.tick}`.slice(0, 200), updatedTick: tick(ctx.b) });
  }
  saveStrikes(ctx, log);

  // Engines first: a battered train is no use to the next blow.
  const army = me(ctx.b).army;
  for (const [type, integrity] of Object.entries(army.siegeGearIntegrity)) {
    if (integrity < 1 && (await move(ctx, "repairSiege", { type }, (p) => repairSiege(p, type as never)))) notes.push(`mended ${type}`);
  }
  // The loot goes indoors before anyone comes for it.
  let banked = await bankAllGold(ctx);
  for (const r of RESOURCES) banked += await bankAll(ctx, r);
  if (banked > 0) notes.push("banked the loot");
  // The screen is re-hired from gold above the reserve: sellswords die first.
  for (const arm of ARMS) {
    const p = me(ctx.b);
    const price = Math.max(1, mercPrice(p, arm as never, "light" as never, wonderDiscount(clanOf(ctx))));
    const n = Math.min(screenRoom(ctx, arm), Math.floor((gold(ctx.b) - goldReserve(ctx.b)) / price));
    if (n > 0) {
      const hired = await hire(ctx, arm, "light", n);
      if (hired > 0) notes.push(`re-hired ${hired} ${arm} sellswords`);
    }
  }
  // Resting is a judgement, and a tired army is a shield against everything
  // but a revenge. Only an LLM orders it here.
  if (ctx.llmUp && params?.rest === true) {
    const p = me(ctx.b);
    const points = Math.min(STAMINA.MAX - p.army.stamina, restAffordablePoints(p));
    if (points > 0 && (await move(ctx, "rest", { points }, (q) => restTroops(q, points)))) notes.push(`rested ${points} stamina`);
  }
  return notes.length ? did(notes.join("; ")) : NO;
}

// ── The playbooks ───────────────────────────────────────────────────────────

/**
 * How much the rules want an unprovoked attack of one kind; an LLM is only
 * offered it. All three sit below the raiding round, which makes most of the
 * day's attacks, and spend from the same share of the day.
 */
const wantUnprovoked = (ctx: Ctx, kind: "raid" | "siege" | "hunt", onRules: number): number =>
  mayStartFight(ctx) && prospect(ctx, kind) ? (ctx.llmUp ? 30 : onRules) : 0;

export const offence: Playbook[] = [
  play(39, {
    want: (ctx) => wantUnprovoked(ctx, "raid", 40),
    run: (ctx, params) => unprovoked(ctx, params, "raid"),
  }),

  play(40, {
    want: (ctx) => wantUnprovoked(ctx, "siege", 38),
    run: (ctx, params) => unprovoked(ctx, params, "siege"),
  }),

  play(41, {
    want: (ctx) => {
      if (crewedTrebuchets(ctx) <= 0) return 0;
      if (ctx.llmUp) return mayStartFight(ctx) && shortlist(ctx, 1).length ? 30 : 0;
      return bombardSubject(ctx) ? 46 : 0;
    },
    run: async (ctx, params) => {
      if (holdingShield(ctx)) return NO;
      rememberReports(ctx);
      const asked = text(params?.targetId);
      if (!(ctx.llmUp && asked) && raidingHalt(ctx)) return NO;
      const targetId = asked || bombardSubject(ctx);
      if (!targetId || outOfReach(ctx, targetId, "army") || !mayProvoke(ctx, targetId)) return NO;
      // On the rules alone the guns are not set up in front of a garrison that can ride them down.
      if (!(ctx.llmUp && asked) && !gunLineSafe(ctx, targetId)) return NO;
      const r = await bombard(ctx, targetId, text(params?.aim) || undefined);
      if (!r.ok) ctx.log(`bombardment of ${nameOf(ctx, targetId)} refused: ${r.note}`);
      return r.ok ? did(r.note) : NO;
    },
  }),

  play(42, {
    want: (ctx) => {
      // A campaign already under way stands down like any raid: every blow in
      // it opens a revenge.
      if (raidingHalt(ctx)) return 0;
      const camp = campaign(ctx);
      if (camp) return hasTurns(ctx) && mayProvoke(ctx, camp.targetId) && !outOfReach(ctx, camp.targetId, "army") ? 56 : 0;
      return campaignTarget(ctx) ? (ctx.llmUp ? 28 : 42) : 0;
    },
    run: runCampaign,
  }),

  play(43, {
    want: (ctx) => {
      if (!hasTurns(ctx)) return 0;
      if (ctx.llmUp) return revengesHeld(ctx).some((r) => !strikePlanned(ctx, r.playerId) && mayProvoke(ctx, r.playerId)) ? 50 : 0;
      return revengeToTake(ctx) ? 62 : 0;
    },
    run: async (ctx, params) => {
      rememberReports(ctx);
      const asked = text(params?.targetId);
      const targetId = asked || revengeToTake(ctx)?.playerId;
      if (!targetId) return NO;
      // The appointment the session woke the bot for: the clan timed its
      // softening to this blow, so it lands even if nobody came.
      const appointed = ctx.appointment?.kind === REVENGE_STRIKE && text(ctx.appointment.payload.targetId) === targetId;
      return takeRevenge(ctx, targetId, appointed || (ctx.llmUp && Boolean(asked)), params);
    },
  }),

  play(44, {
    want: (ctx) => (revengeToOperate(ctx) ? (ctx.llmUp ? 40 : 58) : 0),
    run: async (ctx, params) => {
      rememberReports(ctx);
      const targetId = text(params?.targetId) || revengeToOperate(ctx)?.playerId;
      return targetId ? openOperation(ctx, targetId, params) : NO;
    },
  }),

  play(45, {
    want: (ctx) => (revengesHeld(ctx).some((r) => !strikePlanned(ctx, r.playerId) && !verdictOn(ctx, r)) ? (ctx.llmUp ? 50 : 65) : 0),
    run: (ctx) => runTriage(ctx),
  }),

  play(46, {
    // Peacetime only: in a war every revenge handed out is one more blow at the clan.
    want: (ctx) => (atWar(ctx.b) ? 0 : wantUnprovoked(ctx, "hunt", 36)),
    run: async (ctx, params) => (atWar(ctx.b) ? NO : unprovoked(ctx, params, "hunt")),
  }),

  play(47, {
    want: (ctx) => {
      const p = me(ctx.b);
      if (p.army.siegeGear.trebuchets <= 0) return 0;
      const targetId = orderSubject(ctx);
      const want = targetId ? ordersFor(ctx, targetId) : null;
      if (!want) return 0;
      const now = ordersNow(p);
      // The town aim is left out: it is set for the blow, by the blow.
      return want.trebuchet !== now.trebuchet || want.bombard !== now.bombard || want.archers !== now.archers ? 45 : 0;
    },
    run: async (ctx, params) => {
      rememberReports(ctx);
      const targetId = text(params?.targetId) || orderSubject(ctx);
      if (!targetId) return NO;
      // Without a report to aim by, the best to be done is to read the Battlements now.
      if (!ordersFor(ctx, targetId) && canScout(ctx, targetId, "map_defences")) await scoutFor(ctx, targetId, ["map_defences", "map_orders"], SCOUT_FRESH_TICKS);
      const want = ordersFor(ctx, targetId, text(params?.aim) || undefined);
      if (!want) return NO;
      const changed = await applyOrders(ctx, want);
      return changed.length ? did(`orders against ${nameOf(ctx, targetId)}: ${changed.join(", ")}`) : NO;
    },
  }),

  play(48, {
    want: (ctx) => (strikesMade(ctx).some((s) => !s.settled) || unloggedAttacks(ctx).length > 0 ? 72 : 0),
    run: afterBattle,
  }),
];
