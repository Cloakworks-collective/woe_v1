// DIRECTIVES — the rules no brain may break (spec/ai_bots.md, "Directives").
//
// They live here, in code, in front of every command, and not in a prompt: an
// LLM cannot argue its way past an `if`. A playbook that trips one has a bug,
// and an LLM that trips one is simply told no.
//
//   1. The population is always fed.
//   2. Engineers are never left unprotected.
//   3. The bot's own regulars are preserved as far as possible.
//   4. A bot is stingy: daily caps on what it gives away and deposits.
//   5. Bots do not break a truce.
//   6. No spam: nothing in the public channel, never twice to someone who has
//      not answered, a few letters a login.
//   7. Raiding has hard caps, the same with or without an LLM: attacks in a
//      day (the character's ceiling), revenges open against the bot (4 in
//      all, 2 of them in a clan war) and victims held at once (4). At 4
//      open revenges the bot makes no attack and does not rest.
//
// Friendly words cannot move a bot off any of these. Anger can loosen exactly
// one: a bot whose grudge against a ruler has passed its retaliation mark may
// risk its own regulars going after that ruler (3), past the revenge limits.
//
// The day's count and the victim book are kept here, below the playbooks, so
// that every playbook and every brain spends from the same budget.

import { MESSAGE_MAX_CHARS, REVENGE_WINDOW_HOURS, TURNS_PER_DAY } from "../lib/constants";
import { charCount, engineerCap, foodUpkeepPerTurn, productionRates, regularTroops, type CovertRecord, type Player } from "../lib/engine";
import { attacksPerDay } from "./character";
import type { Ctx } from "./types";
import {
  DAY,
  dayOf,
  foodReserve,
  goldReserve,
  gold,
  isAlly,
  isClanmate,
  isEnemy,
  ladderRow,
  me,
  revengesAgainst,
  stock,
  swornTogether,
  tick,
  underTruce,
  warRevengesAgainst,
} from "./view";
import { onRulesChange } from "../lib/constants/rules";

/** Letters a bot may write in one login, and lines in its clan's hall. */
export const LETTERS_PER_LOGIN = 3;
export const CLAN_LINES_PER_LOGIN = 2;
/** Revenges that may stand open against a bot. At this many it makes no attack and does not rest. */
export const REVENGES_LIMIT = 4;
/** Of those, how many may be held by members of a clan the bot's clan is at war with. */
export const WAR_REVENGES_LIMIT = 2;
/** Victims a bot takes by choice: it keeps hitting the same few, so few revenges are handed out. */
export const VICTIMS_BY_CHOICE = 3;
/** Victims it may ever hold at once. The fourth is taken only when the first three cannot be hit. */
export const VICTIMS_AT_MOST = 4;
/**
 * Covert turns a bot spends on scouting for loot in one game day. Every scout
 * report is counted against it; the raider's looks stop when it is spent. A
 * look the clan is waiting on (a revenge, a war, a strike it supports) is
 * counted but not stopped.
 */
export const SCOUT_TURNS_PER_DAY = 50;
/** A raid that carries home fewer goods than this paid little. */
export const POOR_RAID_GOODS = 2000;
/** A castle attack that carries home less gold than this paid little. */
export const POOR_SIEGE_GOLD = 5000;
/** This many blows in a row that paid little, and the victim is dropped. */
export const POOR_BLOWS_TO_DROP = 2;
/** A dropped victim is left alone this long (the 18-hour revenge window and an hour over), so its revenge lapses. */
export let SHUN_TICKS = Math.round((REVENGE_WINDOW_HOURS + 1) * (TURNS_PER_DAY / 24));
onRulesChange(() => {
  SHUN_TICKS = Math.round((REVENGE_WINDOW_HOURS + 1) * (TURNS_PER_DAY / 24));
});
/** A victim not struck for this long (two days) is forgotten and its place freed. */
export const VICTIM_STALE_TICKS = 2 * DAY;
/** This many looks in a row that find nothing worth carrying outside a victim's stores, and it is dropped. */
export const DRY_LOOKS_TO_DROP = 3;
/** Blows remembered for each victim. */
const BLOWS_KEPT = 4;
/** Report ids the day's count remembers, so no report is counted twice. */
const SEEN_KEPT = 300;

const BANNED_WORDS = /\b(fuck|shit|cunt|nigg|fag|retard|rape|kill yourself|kys)\w*/i;

const n = (v: unknown): number => {
  const x = Math.floor(Number(v));
  return Number.isFinite(x) ? x : 0;
};
const s = (v: unknown): string => String(v ?? "");

export interface Given {
  day: number;
  gift: Record<string, number>;
  deposit: Record<string, number>;
}

export function givenToday(ctx: Ctx): Given {
  const day = dayOf(tick(ctx.b));
  const g = ctx.db.get<Given>(ctx.bot.botId, "given", { day, gift: {}, deposit: {} });
  return g.day === day ? g : { day, gift: {}, deposit: {} };
}

/** What the bot may still give of a resource today, under its character's cap. */
export function giftRoom(ctx: Ctx, what: string): number {
  return roomFor(ctx, what, "gift", ctx.char.giftShare);
}
export function depositRoom(ctx: Ctx, what: string): number {
  return roomFor(ctx, what, "deposit", ctx.char.depositShare);
}

function holding(ctx: Ctx, what: string): number {
  return what === "gold" ? gold(ctx.b) : stock(ctx.b, what as never);
}

function roomFor(ctx: Ctx, what: string, kind: "gift" | "deposit", share: number): number {
  const done = givenToday(ctx)[kind][what] ?? 0;
  // The cap is a share of what the bot held at the start of the day, which is
  // what it holds now plus what it has already parted with.
  const cap = Math.floor((holding(ctx, what) + done) * share);
  const floor = what === "food" ? foodReserve(ctx.b) : what === "gold" ? goldReserve(ctx.b) : 0;
  return Math.max(0, Math.min(cap - done, holding(ctx, what) - floor));
}

/** Record a gift or deposit that went through, against today's cap. */
export function noteGiven(ctx: Ctx, kind: "gift" | "deposit", what: string, amount: number): void {
  const g = givenToday(ctx);
  g[kind][what] = (g[kind][what] ?? 0) + amount;
  ctx.db.set(ctx.bot.botId, "given", g);
}

/** The grudge this bot holds against a ruler, from its own ledger. */
export function grudgeAgainst(ctx: Ctx, playerId: string): number {
  return ctx.db.ledgerRow(ctx.bot.botId, playerId)?.grudge ?? 0;
}

/** Anger has loosened the care for its own regulars, for this one ruler. */
export function angryAt(ctx: Ctx, playerId: string): boolean {
  return grudgeAgainst(ctx, playerId) > ctx.char.grudgeRetaliateAt;
}

/** How many revenges this bot will let stand open against it: the same with or without an LLM. */
export function revengeLimit(_ctx: Ctx): number {
  return REVENGES_LIMIT;
}

/** At the limit: the bot is done for the time being. It makes no attack and does not rest. */
export const atRevengeLimit = (ctx: Ctx): boolean => revengesAgainst(ctx.b) >= REVENGES_LIMIT;

/**
 * Why the revenge limits forbid a blow at this ruler, or null.
 *   · at 4 open revenges, nobody is struck;
 *   · a ruler who already holds a revenge on the bot adds none, so below 4
 *     they may always be struck;
 *   · an enemy member in a clan war is a new war revenge, and 2 is the most;
 *   · anger at a ruler past the retaliation mark sets all of it aside, for
 *     that ruler only.
 */
export function revengeBar(ctx: Ctx, targetId: string): string | null {
  if (angryAt(ctx, targetId)) return null;
  const open = revengesAgainst(ctx.b);
  if (open >= REVENGES_LIMIT) return `${open} revenges already stand against us`;
  if (ladderRow(ctx.b, targetId)?.holdsRevengeOnMe) return null;
  if (isEnemy(ctx.b, targetId) && warRevengesAgainst(ctx.b) >= WAR_REVENGES_LIMIT) {
    return `${warRevengesAgainst(ctx.b)} war revenges already stand against us`;
  }
  return null;
}

// ── The day's count ─────────────────────────────────────────────────────────

/** What the bot has spent of its day: attacks made and covert turns used on scouting. */
interface DayBook {
  day: number;
  attacks: number;
  scoutTurns: number;
  /** Ids of the battles and scout reports already counted. */
  seen: string[];
}

/**
 * The day's book, brought up to date from the briefing. It is counted from
 * the bot's own battle and scout reports, each once by its id, so an attack
 * is counted whichever playbook or brain ordered it.
 */
function dayBook(ctx: Ctx): DayBook {
  const day = dayOf(tick(ctx.b));
  const saved = ctx.db.get<DayBook | null>(ctx.bot.botId, "dayBook", null);
  // A new day starts the counts again. The ids are carried over, so a report
  // the briefing shows twice is still read once.
  const book: DayBook = saved && saved.day === day ? saved : { day, attacks: 0, scoutTurns: 0, seen: saved?.seen ?? [] };
  const seen = new Set(book.seen);
  let changed = saved !== book;
  for (const x of ctx.b.battles) {
    if (!x.iAttacked || seen.has(x.id)) continue;
    seen.add(x.id);
    changed = true;
    if (dayOf(x.tick) === day) book.attacks++;
    // Every raid and castle attack goes into the victim book, whoever ordered it.
    if (x.mode === "raid" || x.mode === "siege") {
      noteBlow(ctx, x.otherId, x.otherName, {
        battleId: x.id,
        tick: x.tick,
        mode: x.mode,
        won: x.victor === "attacker",
        yielded: x.yielded,
        goods: null,
        gold: x.lootGold,
      });
    }
  }
  for (const c of ctx.b.covert as CovertRecord[]) {
    if (c.arm !== "scout" || c.side === "suffered" || seen.has(c.id)) continue;
    seen.add(c.id);
    changed = true;
    if (dayOf(c.tick) === day) book.scoutTurns += Math.max(0, Math.ceil(c.turnsSpent ?? 0));
  }
  if (changed) {
    book.seen = [...seen].slice(-SEEN_KEPT);
    ctx.db.set(ctx.bot.botId, "dayBook", book);
  }
  return book;
}

/** Attacks of every kind the bot has made this game day. */
export function attacksToday(ctx: Ctx): number {
  const book = dayBook(ctx);
  // An attack sent this login whose report the briefing has not shown yet.
  const unread = ctx.act.done.filter((d) => d.name === "attack" && d.ok && d.battleId && !book.seen.includes(d.battleId)).length;
  return book.attacks + unread;
}

/** The day's goal: what the bot tries to reach when it finds opportune targets. */
export const attackGoal = (ctx: Ctx): number => attacksPerDay(ctx.char)[0];
/** The day's ceiling: never passed, whoever asks. */
export const attackCeiling = (ctx: Ctx): number => attacksPerDay(ctx.char)[1];
/** Attacks the bot may still make today. */
export const attacksLeftToday = (ctx: Ctx): number => Math.max(0, attackCeiling(ctx) - attacksToday(ctx));

/** Covert turns already spent on scouting today, and what is left of the day's allowance. */
export const scoutTurnsToday = (ctx: Ctx): number => dayBook(ctx).scoutTurns;
export const scoutTurnsLeft = (ctx: Ctx): number => Math.max(0, SCOUT_TURNS_PER_DAY - scoutTurnsToday(ctx));

// ── The victim book ─────────────────────────────────────────────────────────

/** One raid or castle attack on a victim, and what it brought home. */
export interface Blow {
  battleId: string;
  tick: number;
  mode: string;
  won: boolean;
  yielded: boolean;
  /** Goods carried home; null when nobody measured them (a blow ordered by raw command). */
  goods: number | null;
  gold: number;
}

/** A ruler the bot is living off, with its recent results. */
export interface Victim {
  id: string;
  name: string;
  sinceTick: number;
  /** Newest last. */
  blows: Blow[];
  /** Looks in a row that found nothing worth carrying outside its stores. */
  dry?: number;
  /** Set when the victim stopped paying: left alone from this tick so the revenge lapses. */
  droppedTick?: number;
  droppedWhy?: string;
}

/** Whether a blow paid little: a lost field, or a haul under the mark for its kind. */
export function paidLittle(x: Blow): boolean {
  if (!x.won && !x.yielded) return true;
  return x.mode === "siege" ? x.gold < POOR_SIEGE_GOLD : x.goods !== null && x.goods < POOR_RAID_GOODS;
}

/** Every entry still in force: victims held, and dropped ones still being left alone. */
function victimBook(ctx: Ctx): Victim[] {
  const now = tick(ctx.b);
  const onLadder = (id: string) => ctx.b.ladder.length === 0 || Boolean(ladderRow(ctx.b, id));
  return ctx.db.get<Victim[]>(ctx.bot.botId, "victims", []).filter((v) => {
    if (!onLadder(v.id) || isClanmate(ctx.b, v.id) || isAlly(ctx.b, v.id) || swornTogether(ctx.b, v.id)) return false;
    if (v.droppedTick !== undefined) return now - v.droppedTick <= SHUN_TICKS;
    const last = v.blows[v.blows.length - 1]?.tick ?? v.sinceTick;
    return now - last <= VICTIM_STALE_TICKS;
  });
}

/** The rulers the bot is living off now. */
export const victims = (ctx: Ctx): Victim[] => victimBook(ctx).filter((v) => v.droppedTick === undefined);
export const isVictim = (ctx: Ctx, playerId: string): boolean => victims(ctx).some((v) => v.id === playerId);
/** A victim that stopped paying and is being left alone until its revenge lapses. */
export const shunned = (ctx: Ctx, playerId: string): boolean => victimBook(ctx).some((v) => v.id === playerId && v.droppedTick !== undefined);

/**
 * Whether the bot may take a new victim. By choice it holds 3. The 4th is for
 * a login in which none of the three can be hit (`pressed`). Each new victim
 * is one more revenge, so the open revenges are counted the same way.
 */
export function roomForVictim(ctx: Ctx, pressed = false): boolean {
  const most = pressed ? VICTIMS_AT_MOST : VICTIMS_BY_CHOICE;
  return victims(ctx).length < most && revengesAgainst(ctx.b) < most;
}

/** Stop living off a ruler. It is left alone until the revenge it holds has lapsed. */
export function dropVictim(ctx: Ctx, playerId: string, why: string): void {
  const book = victimBook(ctx);
  const v = book.find((x) => x.id === playerId);
  if (!v || v.droppedTick !== undefined) return;
  v.droppedTick = tick(ctx.b);
  v.droppedWhy = why;
  ctx.db.set(ctx.bot.botId, "victims", book);
}

/**
 * Write one raid or castle attack into the victim book: the ruler becomes a
 * victim if it was not one, and is dropped when it has stopped paying (a lost
 * fight, or POOR_BLOWS_TO_DROP blows in a row with little loot). The same
 * battle noted twice is kept once, with the fuller account. Returns the entry.
 */
export function noteBlow(ctx: Ctx, playerId: string, name: string, blow: Blow): Victim {
  const book = victimBook(ctx);
  let v = book.find((x) => x.id === playerId);
  if (!v) book.push((v = { id: playerId, name, sinceTick: blow.tick, blows: [] }));
  v.name = name;
  const known = v.blows.find((x) => x.battleId === blow.battleId);
  if (known) Object.assign(known, blow, { goods: blow.goods ?? known.goods });
  else v.blows = [...v.blows, blow].sort((a, b) => a.tick - b.tick).slice(-BLOWS_KEPT);
  v.dry = 0;
  if (v.droppedTick === undefined) {
    const last = v.blows[v.blows.length - 1];
    const tail = v.blows.slice(-POOR_BLOWS_TO_DROP);
    if (last && !last.won && !last.yielded) (v.droppedTick = tick(ctx.b)), (v.droppedWhy = "the fight was lost");
    else if (tail.length >= POOR_BLOWS_TO_DROP && tail.every(paidLittle)) (v.droppedTick = tick(ctx.b)), (v.droppedWhy = "it stopped paying");
  }
  ctx.db.set(ctx.bot.botId, "victims", book);
  return v;
}

/**
 * A look at a victim found nothing worth carrying outside its stores. After
 * DRY_LOOKS_TO_DROP such looks in a row it is dropped: it has learnt to keep
 * its goods indoors.
 */
export function noteDryLook(ctx: Ctx, playerId: string): void {
  const book = victimBook(ctx);
  const v = book.find((x) => x.id === playerId && x.droppedTick === undefined);
  if (!v) return;
  v.dry = (v.dry ?? 0) + 1;
  if (v.dry >= DRY_LOOKS_TO_DROP) (v.droppedTick = tick(ctx.b)), (v.droppedWhy = "it keeps its goods indoors");
  ctx.db.set(ctx.bot.botId, "victims", book);
}

interface Counters {
  letters: number;
  clanLines: number;
}

/**
 * Why this command may not be issued, or null. `opts.ordered` marks a deposit
 * a bot clan's leader ordered, or support for a clan strike, which are not
 * rationed by the bot's stinginess (though the reserves still hold).
 */
export function forbids(
  ctx: Ctx,
  name: string,
  args: Record<string, unknown>,
  counters: Counters,
  opts: { ordered?: boolean } = {},
): string | null {
  const b = ctx.b;
  const p: Player = me(b);

  // ── 1. Fed ────────────────────────────────────────────────────────────────
  const partsWithFood =
    (name === "marketPost" && s(args.resource) === "food") ||
    (name === "blackMarketSell" && s(args.resource) === "food") ||
    ((name === "clanDeposit" || name === "clanGift") && s(args.what) === "food");
  if (partsWithFood && stock(b, "food") - n(args.amount) < foodReserve(b)) {
    return "directive: the granary reserve is not for sale";
  }
  if (name === "rest") {
    // Resting is paid in food; it may not eat the reserve.
    if (stock(b, "food") < foodReserve(b)) return "directive: no food to spare for resting";
    // At the limit the bot waits. Its stamina comes back by itself, and a
    // tired garrison lays down arms to everything but a revenge.
    if (atRevengeLimit(ctx)) return `directive: ${revengesAgainst(b)} revenges stand against us, so the army waits and does not rest`;
  }
  const leavingFarm =
    (name === "recallWorkers" && s(args.role) === "farmers" && n(args.count) > 0) ||
    (name === "assignWorkers" && s(args.role) === "farmers" && n(args.count) < 0);
  if (leavingFarm) {
    const leaving = Math.abs(n(args.count));
    const made = productionRates(p).food ?? 0;
    const perFarmer = made / Math.max(1, p.workers.farmers);
    const after = made - leaving * perFarmer - foodUpkeepPerTurn(p);
    if (after < 0 && stock(b, "food") < foodReserve(b) * 2) return "directive: those farmers feed the realm";
  }

  // ── 2. Engineers ──────────────────────────────────────────────────────────
  if (name === "dischargeTroops" && n(args.count) > 0) {
    const after = regularTroops(p) - n(args.count);
    const room = Math.floor(after * (engineerCap(p) / Math.max(1, regularTroops(p))));
    if (p.army.siegeEngineers > room) return "directive: the engineers would be left unguarded";
  }

  // ── 3. Regulars, and 5. truces ────────────────────────────────────────────
  if (name === "attack") {
    const target = s(args.targetId);
    if (isClanmate(b, target) || isAlly(b, target) || swornTogether(b, target)) return "directive: that is a friend";
    if (underTruce(b, target)) return "directive: bots do not break a truce";
    const bar = revengeBar(ctx, target);
    if (bar) return `directive: ${bar}`;
    // A revenge the bot holds is the one blow the day's ceiling and the
    // victim cap do not stop: its window closes, and a clan may have timed
    // its support to it. It is still counted.
    if (s(args.mode) !== "revenge") {
      if (attacksLeftToday(ctx) <= 0) return `directive: ${attacksToday(ctx)} attacks already made today`;
      // Anger lifts the revenge limits for one ruler, never the cap of four
      // victims: a fifth is never taken (spec, Raiding).
      const known = isVictim(ctx, target) || Boolean(ladderRow(b, target)?.holdsRevengeOnMe);
      if (!known && victims(ctx).length >= VICTIMS_AT_MOST) return `directive: ${victims(ctx).length} victims are enough`;
    }
  }
  if (name === "covert") {
    const target = s(args.targetId);
    if (isClanmate(b, target) || isAlly(b, target) || swornTogether(b, target)) return "directive: that is a friend";
    if (underTruce(b, target)) return "directive: bots do not break a truce";
  }
  if (name === "clanBombard") {
    if (s(args.breakTruce) === "1" || args.breakTruce === true) return "directive: bots do not break a truce";
    if (b.clan?.wars.some((w) => w.clanId === s(args.clanId) && w.truce !== "none")) {
      return "directive: bots do not break a truce";
    }
  }
  if (name === "clanDeclareWar" || name === "clanKick" || name === "clanTransferLead" || name === "clanAllyEnd") {
    if (!(b.clan?.isBotClan && b.clan.leadership)) return "directive: not this bot's to decide";
  }
  if (name === "clanLeave" && !ctx.llmUp) return "directive: leaving a clan is a judgement, and nobody is here to make it";
  if (name === "vacation" && !ctx.llmUp && (args.away === true || s(args.away) === "true")) {
    return "directive: stepping out of the age is a judgement";
  }

  // ── 4. Stingy ─────────────────────────────────────────────────────────────
  if (name === "clanGift") {
    const what = s(args.what);
    const amount = n(args.amount);
    const room = opts.ordered ? holding(ctx, what) - (what === "food" ? foodReserve(b) : what === "gold" ? goldReserve(b) : 0) : giftRoom(ctx, what);
    if (amount <= 0 || amount > room) return `directive: at most ${Math.max(0, room)} ${what} may be given today`;
  }
  if (name === "clanDeposit") {
    const what = s(args.what);
    const amount = n(args.amount);
    const room = opts.ordered
      ? Math.floor((holding(ctx, what) - (what === "food" ? foodReserve(b) : what === "gold" ? goldReserve(b) : 0)) * 0.5)
      : depositRoom(ctx, what);
    if (amount <= 0 || amount > room) return `directive: at most ${Math.max(0, room)} ${what} may be deposited today`;
  }

  // ── 6. Talk ───────────────────────────────────────────────────────────────
  if (name === "chat") {
    const channel = s(args.channel);
    const body = s(args.body);
    if (!body.trim()) return "directive: nothing to say";
    if (charCount(body) > MESSAGE_MAX_CHARS) return "directive: too long";
    if (BANNED_WORDS.test(body)) return "directive: not in those words";
    if (channel === "clan") {
      if (counters.clanLines >= CLAN_LINES_PER_LOGIN) return "directive: enough said in the hall this login";
    } else if (channel.startsWith("dm:")) {
      const to = channel.slice(3);
      if (counters.letters >= LETTERS_PER_LOGIN) return "directive: enough letters this login";
      if (b.blocked.includes(to)) return "directive: that ruler is blocked";
      const thread = b.letters.find((l) => l.withId === to);
      if (thread?.lastFromMe) return "directive: they have not answered the last letter";
    } else {
      return "directive: bots do not post in the public channel";
    }
  }
  return null;
}
