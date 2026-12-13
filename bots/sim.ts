// THE SANDBOX RUN (spec/ai_bots.md, "Models and cost": "run the same bots in
// a sandbox world on different models and compare their scores").
//
// Founds N bots in the in-memory game and plays days of an age in seconds:
// the world is advanced tick by tick, and each bot's session runs when its
// own next login falls due — on the same scheduler, the same playbooks and the
// same directives the live service uses. At the end it prints what the owner
// needs to compare models and tune thresholds.
//
//   pnpm bots:sim -- --bots 30 --clans 2 --clan-size 6 --days 5 --seed 1
//
//   --bots N         AI rulers to found                       (default 30)
//   --clans N        bot clans                                (default 2)
//   --clan-size N    bots sworn to each bot clan              (default 6)
//   --days N         game days to play; a day is 144 ticks    (default 5)
//   --seed N         the run's seed                           (default 1)
//   --guide-share X  share of bots that are guide agents      (default 0.2)
//   --llm            use the models named in the environment (OPENROUTER_API_KEY,
//                    BOT_PRIMARY_MODEL, BOT_CHEAP_MODEL). Off by default: the
//                    run uses the rules alone and touches no network.
//   --aggressors N   scripted "human" empires that attack a random bot a few
//                    times a game day and take their revenges     (default 0)
//   --recruiters N   scripted human clan leaders who invite free-agent bots
//                    and give a deposit and a posture order a day (default 0)
//   --follow NAME    also print that bot's session log, one line a login
//   --events [N]     also print every battle in order, at most N  (N default 200)
//   --json           print the result as JSON instead of tables
//
// Besides the scores it measures what the bots' wars cost and earn: attacks by
// mode, loot, losses, revenges open, victims, grudges, stamina, covert work,
// the economy over time, and the clans. Battles are collected as the run goes,
// because the world keeps only its newest 300.
//
// A run on the rules is deterministic for its seed: the clock, Math.random and
// the ids the game mints are all driven from the seed for the length of the
// run and put back afterwards. With --llm the models' answers are not.

import nodeCrypto from "node:crypto";
import { syncBuiltinESMExports } from "node:module";
import { CLAN_FOUNDING_GOLD, RESOURCE_BUILDING_IDS, TICKS_PER_HOUR, TURNS_PER_DAY, TURN_MINUTES, covertOp } from "../lib/constants";
import {
  bankedRes,
  civilians,
  foodUpkeepPerTurn,
  growthBreakdown,
  holdsRevenge,
  level,
  mercTotal,
  productionRates,
  purseGold,
  rankingScore,
  regularTroops,
  totalPopulation,
  vacantHousing,
  type AttackMode,
  type BattleReport,
  type CovertRecord,
  type Player,
} from "../lib/engine";
import { seedWorld } from "../lib/server/world";
import { activeWorldId } from "../lib/server/store";
import { readLogsNow } from "../lib/server/logs";
import { Actions } from "./actions";
import { makeBrains, type Brains } from "./brains";
import { brainConfig } from "./config";
import { Store } from "./db";
import { foundMissing } from "./founder";
import type { CommandReply, FoundReply } from "./game/client";
import { SandboxGame } from "./game/sandbox";
import { runSession } from "./session";
import type { BotKind, BotRow, Temper } from "./types";
import { buildingCost } from "../lib/engine/costs";
import { START } from "../lib/constants/balance";
import type { BuildingId } from "../lib/constants/buildings";

const TICK_MS = TURN_MINUTES * 60_000;
/** Where every run's virtual clock starts. Fixed, so a seed means one run. */
const START_MS = Date.UTC(2026, 0, 1);

export interface SimOptions {
  bots: number;
  clans: number;
  clanSize: number;
  days: number;
  seed: number;
  guideShare: number;
  /** Scripted human empires that attack the bots. */
  aggressors: number;
  /** Scripted human clan leaders who recruit the bots and give them orders. */
  recruiters: number;
  /** A bot's name: its session log is kept in the result. */
  follow?: string;
  /** How many battles, oldest first, are kept in the result as a list. */
  events: number;
  /** Null = the rules alone. */
  brains?: (db: Store, now: () => number) => Brains;
  /** Called at the end of each game day, for a progress line. */
  onDay?: (day: number, tick: number, world: import("../lib/server/store").World) => void;
  /** Called after every turn — for harnesses that follow the victory clocks. */
  onTick?: (turn: number, tick: number, world: import("../lib/server/store").World) => void;
}

export const SIM_DEFAULTS: SimOptions = { bots: 30, clans: 2, clanSize: 6, days: 5, seed: 1, guideShare: 0.2, aggressors: 0, recruiters: 0, events: 0 };

export interface BotStat {
  botId: string;
  name: string;
  race: string;
  temper: Temper;
  kind: BotKind;
  clan: string | null;
  score: number;
  population: number;
  regulars: number;
  sessions: number;
  actions: number;
  starved: boolean;
}

/** Averages over one group of bots. */
export interface GroupRow {
  group: string;
  bots: number;
  score: number;
  population: number;
  regulars: number;
  sessions: number;
  actions: number;
}

export interface SimResult {
  options: Omit<SimOptions, "brains" | "onDay">;
  ticks: number;
  /** Set when the age was won before the run ended; the run stops there. */
  wonAtTick: number | null;
  byTemper: GroupRow[];
  byKind: GroupRow[];
  /** The ten highest scores, best first. */
  top: BotStat[];
  perBot: BotStat[];
  /** Bots that were starving at the end of any tick. */
  starved: number;
  warsDeclared: number;
  sessions: number;
  /** Sessions by the brain that decided them. */
  brains: Record<string, number>;
  /** Sessions that threw. Should be zero. */
  sessionErrors: string[];
  commands: { sent: number; accepted: number; refusedByGame: number; refusedByDirective: number; overBudget: number };
  /** The commonest refusals, most frequent first, for tuning. */
  directiveReasons: [string, number][];
  gameReasons: [string, number][];

  /** Game days played: `ticks` / 144. Every "per bot per day" figure divides by this. */
  days: number;
  /** The bots' wars, by character and for all of them. Sums, not rates: see `WarRow`. */
  war: { byTemper: WarRow[]; overall: WarRow };
  /** The same sums for each bot. */
  perBotWar: (WarRow & { botId: string })[];
  /** Every battle of the run, whoever fought it. Loot taken equals loot lost. */
  battles: { total: number; byBots: number; byHumans: number; goldTaken: number; goldLost: number; goodsTaken: number; goodsLost: number };
  economy: { timeline: EconomyRow[]; firstDrillYard: FirstBuilt; firstRangersLodge: FirstBuilt };
  clans: ClanRow[];
  aggressors: AggressorRow[];
  recruiters: RecruiterRow[];
  /** The most AI rulers any human clan held at the end. The game allows two. */
  mostBotsInAHumanClan: number;
  /** Things that should not happen, or that the owner will want to look at. */
  oddities: Oddity[];
  /** The first `options.events` battles, oldest first. */
  events: BattleEvent[];
  /** The followed bot's sessions, oldest first; null when none was asked for. */
  followed: { name: string; sessions: FollowLine[] } | null;
}

/**
 * What a group of bots did in war over the run. Every count is a SUM over the
 * group's bots and the whole run unless its comment says otherwise; divide by
 * `botDays` for the figure per bot per game day.
 */
export interface WarRow {
  group: string;
  bots: number;
  /** bots × game days played. */
  botDays: number;
  attacks: number;
  /** "siege" is the castle attack. */
  byMode: Record<AttackMode, number>;
  /** Raids, castle attacks and revenges the defender stood and fought. */
  fought: number;
  /** Those in which the defender laid down arms instead. */
  yielded: number;
  /** Of the fights: carried by the bot, lost, and neither. */
  won: number;
  lost: number;
  drawn: number;
  /** Attacks of any mode made ON these bots. */
  suffered: number;
  goldTaken: number;
  goodsTaken: number;
  goldLost: number;
  goodsLost: number;
  regularsLostAttacking: number;
  regularsLostDefending: number;
  /** Sellswords killed, plus those paid off because their regulars died. */
  sellswordsLostAttacking: number;
  sellswordsLostDefending: number;
  /** Accepted `buyMercs` commands, and the fall in the purse across them. */
  sellswordHires: number;
  sellswordGold: number;
  /** Revenges open against a bot, read once a game hour: mean, and the most seen. */
  revengesOpenAvg: number;
  revengesOpenMax: number;
  /** Share of those hourly readings at which a bot had four or more open. */
  shareOfTimeAt4Plus: number;
  /** Attacks launched by a bot that had four or more open at that moment. */
  attacksAt4Plus: number;
  /** Distinct rulers a bot attacked: mean per bot per day, and mean per bot over the run. */
  victimsPerBotDay: number;
  victimsPerBotRun: number;
  /** Attacks by who they fell on. */
  onHumans: number;
  onBots: number;
  onPassive: number;
  /** Attacks on a bot sworn to the same bot clan. */
  sameClan: number;
  /** Ledger rows seen past the bot's help mark and retaliation mark, at any hourly reading and at the end. */
  pastHelpEver: number;
  pastRetaliateEver: number;
  pastHelpAtEnd: number;
  pastRetaliateAtEnd: number;
  /** Attacks on a ruler who was past the attacker's retaliation mark at that moment. */
  retaliationAttacks: number;
  /** Mean stamina at which the group's attacks were launched (0 when it made none). */
  staminaAtLaunch: number;
  /** Mean stamina over the hourly readings. */
  staminaAvg: number;
  scoutMissions: number;
  spyMissions: number;
  covertTurns: number;
  spiesCaught: number;
  /** Bots in the group that made no attack at all. */
  neverAttacked: number;
}

/** One row of the economy's timeline: means over the bots unless said otherwise. */
export interface EconomyRow {
  day: number;
  civilians: number;
  regulars: number;
  sellswords: number;
  /** Mean level of the four producers (Grange, Sawyer's Mill, Mason's Quarry, Deepvein Mine). */
  producerLevel: number;
  wallLevel: number;
  /** Settlers a day before the cap of free beds, and its four parts. */
  settlers: number;
  base: number;
  safety: number;
  prosperity: number;
  walls: number;
  freeBeds: number;
  /** Loose plus banked. */
  gold: number;
  goods: number;
  /** All the bots' loose gold (goods) over all their gold (goods): what a raider can reach. */
  goldOutside: number;
  goodsOutside: number;
  /** Food per tick. */
  foodGrown: number;
  foodEaten: number;
  /** What the town's buildings beyond the starting set cost to raise — gold,
   *  and wood + stone + ore together. The baseline for the late joiner's
   *  endowment (spec/ages.md §13): what a steady player has SPENT by this day. */
  builtGold: number;
  builtGoods: number;
}

export interface FirstBuilt {
  /** Bots that had one by the end. */
  bots: number;
  /** The median game day those bots first had it; null when none did. */
  medianDay: number | null;
}

export interface ClanRow {
  name: string;
  /** A bot clan, or one founded by a scripted recruiter. */
  kind: "bot" | "human";
  members: number;
  hall: number;
  storage: number;
  wonder: number;
  /** Wars open at the end, and wars settled during the run. */
  warsOpen: number;
  warsEnded: number;
}

export interface AggressorRow {
  name: string;
  /** Attacks that landed (revenges apart), and those the game refused. */
  attacks: number;
  refused: number;
  /** Why the game refused, commonest first. */
  refusals: [string, number][];
  /** Times it was due to attack and no bot was out from under its shield. */
  noTarget: number;
  won: number;
  lost: number;
  yielded: number;
  revengesTaken: number;
  goldTaken: number;
  goodsTaken: number;
  regularsLost: number;
  /** What the bots did about it. */
  botsAttacked: number;
  /** Bots whose ledger ever showed a grudge against it, and the highest count seen. */
  botsWithGrudge: number;
  highestGrudge: number;
  botsPastHelp: number;
  botsPastRetaliate: number;
  /** Revenges the bots took on it, and their unprovoked attacks on it. */
  revengesByBots: number;
  attacksByBots: number;
  /** Of those unprovoked attacks: made by a bot past its retaliation mark for this ruler. */
  retaliationsByBots: number;
}

export interface RecruiterRow {
  name: string;
  clan: string;
  invitesSent: number;
  invitesRefused: number;
  /** AI rulers in the clan at the end. */
  botsJoined: number;
  bots: string[];
  ordersGiven: number;
  /** Each bot member's answer to each order, by the order's kind. */
  answers: Record<string, { accepted: number; declined: number; done: number; unanswered: number }>;
  /** What the bots put into the clan's storage. */
  goldDeposited: number;
  goodsDeposited: number;
}

export interface Oddity {
  what: string;
  count: number;
  names: string[];
}

export interface BattleEvent {
  /** The world's tick, and the run's game day (1 = the first). */
  tick: number;
  day: number;
  attacker: string;
  defender: string;
  mode: AttackMode;
  outcome: "won" | "lost" | "drawn" | "yielded" | "bombarded";
  gold: number;
  goods: number;
  attackerRegularsLost: number;
  defenderRegularsLost: number;
}

export interface FollowLine {
  tick: number;
  day: number;
  mode: string;
  brain: string;
  actions: number;
  summary: string;
}

/** mulberry32: small, fast, and the same everywhere. */
function rngOf(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function uuidFrom(rng: () => number): `${string}-${string}-${string}-${string}-${string}` {
  const hex = (n: number) => Array.from({ length: n }, () => Math.floor(rng() * 16).toString(16)).join("");
  return `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`;
}

/**
 * Run `fn` with the process's clock and randomness driven from `seed`, and put
 * the real ones back afterwards, whatever happens.
 *
 *   Date          `Date.now()` and `new Date()` read the virtual clock, so the
 *                 game's own wall-clock logic (who is online, when a hold
 *                 began) follows the run and not the machine
 *   Math.random   battles and covert work roll from the seed
 *   randomUUID    the ids the game mints (empires, battles, reports) come from
 *                 the seed too; bots are ordered and seeded by id, so a run
 *                 could not repeat otherwise
 */
async function inVirtualWorld<T>(seed: number, fn: (clock: { now(): number; set(ms: number): void }) => Promise<T>): Promise<T> {
  let nowMs = START_MS;
  const RealDate = Date;
  const realRandom = Math.random;
  const crypto = nodeCrypto as unknown as { randomUUID: typeof nodeCrypto.randomUUID };
  const realUUID = crypto.randomUUID;

  class VirtualDate extends RealDate {
    constructor(...args: unknown[]) {
      if (args.length === 0) super(nowMs);
      else super(...(args as [number]));
    }
    static now(): number {
      return nowMs;
    }
  }
  const dice = rngOf(seed ^ 0x9e3779b9);
  const ids = rngOf(seed ^ 0x85ebca6b);

  globalThis.Date = VirtualDate as DateConstructor;
  Math.random = dice;
  crypto.randomUUID = () => uuidFrom(ids);
  syncBuiltinESMExports(); // make `import { randomUUID } from "node:crypto"` see the swap
  try {
    return await fn({ now: () => nowMs, set: (ms) => (nowMs = ms) });
  } finally {
    globalThis.Date = RealDate;
    Math.random = realRandom;
    crypto.randomUUID = realUUID;
    syncBuiltinESMExports();
  }
}

/** The sandbox, with bot ids from the seed rather than from the system. */
class SeededSandbox extends SandboxGame {
  constructor(
    world: ConstructorParameters<typeof SandboxGame>[0],
    private ids: () => number,
  ) {
    super(world);
  }
  found(body: { name: string; race: string; botId?: string; spokenFor?: string; rotate?: boolean }): Promise<FoundReply> {
    return super.found({ ...body, botId: body.botId ?? uuidFrom(this.ids) });
  }
}

interface Tally {
  sent: number;
  accepted: number;
  refusedByGame: number;
  refusedByDirective: number;
  overBudget: number;
  wars: number;
  directive: Map<string, number>;
  game: Map<string, number>;
}

/** Called around every command a bot issues, so the run can measure across it. */
interface Watch {
  before?(act: Actions, name: string, args: Record<string, unknown>): unknown;
  after?(act: Actions, name: string, args: Record<string, unknown>, reply: CommandReply, before: unknown): void;
}

/**
 * Count every command as it leaves the action layer. A directive's refusal
 * never reaches the game client, and the session report does not carry it, so
 * the count is taken at `Actions.cmd` itself for the length of the run. The
 * same seam lets `watch` read the bot's empire just before a command and just
 * after one the game accepted.
 */
function tallyCommands(tally: Tally, watch: Watch): () => void {
  const original = Actions.prototype.cmd;
  const bump = (m: Map<string, number>, key: string) => m.set(key, (m.get(key) ?? 0) + 1);
  Actions.prototype.cmd = async function (this: Actions, name, args, opts) {
    const before = watch.before?.(this, name, args ?? {});
    const reply = await original.call(this, name, args, opts);
    const why = reply.message ?? "";
    if (reply.ok) {
      tally.sent++;
      tally.accepted++;
      if (name === "clanDeclareWar") tally.wars++;
      watch.after?.(this, name, args ?? {}, reply, before);
    } else if (why.startsWith("directive:")) {
      tally.refusedByDirective++;
      // Numbers differ from one refusal to the next; group by the wording.
      bump(tally.directive, `${name}: ${why.slice(10).trim().replace(/\d[\d,]*/g, "N")}`);
    } else if (why === "session budget spent") {
      tally.overBudget++;
    } else {
      tally.sent++;
      tally.refusedByGame++;
      bump(tally.game, `${name}: ${why.replace(/\d[\d,]*/g, "N").slice(0, 70)}`);
    }
    return reply;
  };
  return () => {
    Actions.prototype.cmd = original;
  };
}

const mean = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

function groupBy(stats: BotStat[], key: (s: BotStat) => string, order: string[]): GroupRow[] {
  return order
    .map((group) => {
      const of = stats.filter((s) => key(s) === group);
      return {
        group,
        bots: of.length,
        score: mean(of.map((s) => s.score)),
        population: mean(of.map((s) => s.population)),
        regulars: mean(of.map((s) => s.regulars)),
        sessions: mean(of.map((s) => s.sessions)),
        actions: mean(of.map((s) => s.actions)),
      };
    })
    .filter((g) => g.bots > 0);
}

const top = (m: Map<string, number>, n: number): [string, number][] => [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n);

// ── Measuring the wars ──────────────────────────────────────────────────────

const GOODS = ["food", "wood", "stone", "ore"] as const;
const goodsIn = (r: Partial<Record<(typeof GOODS)[number], number>> | undefined): number => GOODS.reduce((n, k) => n + (r?.[k] ?? 0), 0);
const MODES: AttackMode[] = ["raid", "siege", "bombard", "revenge"];
/** With this many revenges open against it, a bot should be standing down. */
const STAND_DOWN_AT = 4;
/** The economy's timeline has a row every this many game days, and one for the last. */
const TIMELINE_EVERY_DAYS = 5;

type RulerKind = "bot" | "human" | "passive";

/** What one empire did and suffered, counted as the battles come in. */
interface Acc {
  byMode: Record<AttackMode, number>;
  fought: number;
  yielded: number;
  won: number;
  lost: number;
  drawn: number;
  suffered: number;
  goldTaken: number;
  goodsTaken: number;
  goldLost: number;
  goodsLost: number;
  regLostAttacking: number;
  regLostDefending: number;
  mercLostAttacking: number;
  mercLostDefending: number;
  victims: Set<string>;
  /** "day:ruler", so its size is the sum over days of that day's distinct victims. */
  victimDays: Set<string>;
  on: Record<RulerKind, number>;
  sameClan: number;
  at4Plus: number;
  retaliation: number;
  launchStamina: number;
  launches: number;
  hires: number;
  hireGold: number;
  scout: number;
  spy: number;
  covertTurns: number;
  spiesCaught: number;
  /** The hourly readings. */
  readings: number;
  staminaSum: number;
  revSum: number;
  revMax: number;
  rev4: number;
  pastHelp: Set<string>;
  pastRetaliate: Set<string>;
  pastHelpAtEnd: number;
  pastRetaliateAtEnd: number;
}

const newAcc = (): Acc => ({
  byMode: { raid: 0, siege: 0, bombard: 0, revenge: 0 },
  fought: 0,
  yielded: 0,
  won: 0,
  lost: 0,
  drawn: 0,
  suffered: 0,
  goldTaken: 0,
  goodsTaken: 0,
  goldLost: 0,
  goodsLost: 0,
  regLostAttacking: 0,
  regLostDefending: 0,
  mercLostAttacking: 0,
  mercLostDefending: 0,
  victims: new Set(),
  victimDays: new Set(),
  on: { bot: 0, human: 0, passive: 0 },
  sameClan: 0,
  at4Plus: 0,
  retaliation: 0,
  launchStamina: 0,
  launches: 0,
  hires: 0,
  hireGold: 0,
  scout: 0,
  spy: 0,
  covertTurns: 0,
  spiesCaught: 0,
  readings: 0,
  staminaSum: 0,
  revSum: 0,
  revMax: 0,
  rev4: 0,
  pastHelp: new Set(),
  pastRetaliate: new Set(),
  pastHelpAtEnd: 0,
  pastRetaliateAtEnd: 0,
});

/** What a bot's empire looked like as it gave an order, read by `Meter.before`. */
type Before =
  | { cmd: "attack"; stamina: number; revenges: number; retaliation: boolean }
  | { cmd: "buyMercs"; gold: number }
  | { cmd: "covert"; turns: number }
  | undefined;

/** What the bots did about one scripted outsider. */
interface Answered {
  bots: Set<string>;
  highest: number;
  pastHelp: Set<string>;
  pastRetaliate: Set<string>;
  revenges: number;
  attacks: number;
  retaliations: number;
}

interface Founded {
  row: BotRow;
  playerId: string;
}

/**
 * Everything the run measures beyond the scores. It only reads: the world, the
 * bots' ledgers, and each battle report as it is filed.
 */
class Meter {
  private seen = new Set<string>();
  private accs = new Map<string, Acc>();
  /** The attacker as it gave the order, by the battle that came of it. */
  private launched = new Map<string, Extract<Before, { cmd: "attack" }>>();
  bots: Founded[] = [];
  private botOf = new Map<string, BotRow>();
  /** The scripted outsiders, and what the bots did about each. */
  readonly outsiders = new Map<string, Answered>();
  private names = new Map<string, string>();
  readonly events: BattleEvent[] = [];
  total = 0;
  /** Ticks played so far; a battle's game day is read from it. */
  done = 0;
  readonly timeline: EconomyRow[] = [];
  private firstDrill = new Map<string, number>();
  private firstLodge = new Map<string, number>();
  private startPop = new Map<string, number>();
  private peakPop = new Map<string, number>();
  private hadRegulars = new Set<string>();
  private lostAllRegulars = new Set<string>();
  readonly starved = new Set<string>();

  constructor(
    private game: SandboxGame,
    private db: Store,
    private eventsKept: number,
  ) {}

  private get world() {
    return this.game.world;
  }

  acc(playerId: string): Acc {
    let a = this.accs.get(playerId);
    if (!a) this.accs.set(playerId, (a = newAcc()));
    return a;
  }

  /** Call once the bots are founded, before the first tick. */
  begin(): void {
    this.bots = this.db.bots().flatMap((row) => (row.playerId ? [{ row, playerId: row.playerId }] : []));
    for (const b of this.bots) {
      this.botOf.set(b.playerId, b.row);
      const p = this.world.players[b.playerId];
      if (p) this.startPop.set(b.playerId, totalPopulation(p));
    }
    this.watchEmpires();
    this.economyRow();
  }

  addOutsider(playerId: string): void {
    this.outsiders.set(playerId, { bots: new Set(), highest: 0, pastHelp: new Set(), pastRetaliate: new Set(), revenges: 0, attacks: 0, retaliations: 0 });
  }

  kindOf(playerId: string): RulerKind {
    if (this.botOf.has(playerId)) return "bot";
    return "human";
  }

  private nameOf(playerId: string, fallback: string): string {
    const name = this.world.players[playerId]?.name ?? this.names.get(playerId) ?? fallback;
    this.names.set(playerId, name);
    return name;
  }

  /** Rulers who may take a revenge on `p` now: the same count a bot's briefing gives it. */
  private revengesOn(p: Player): number {
    const tick = this.world.meta.tickNumber;
    let n = 0;
    for (const q of Object.values(this.world.players)) if (q.id !== p.id && holdsRevenge(q, p, tick)) n++;
    return n;
  }

  // ── Around each command ─────────────────────────────────────────────────

  before(act: Actions, name: string, args: Record<string, unknown>): Before {
    if (name !== "attack" && name !== "buyMercs" && name !== "covert") return undefined;
    const bot = act.ctx?.bot;
    const p = bot?.playerId ? this.world.players[bot.playerId] : undefined;
    if (!bot || !p) return undefined;
    if (name === "buyMercs") return { cmd: "buyMercs", gold: purseGold(p) };
    if (name === "covert") return { cmd: "covert", turns: p.spyTurnsAvailable };
    const grudge = this.db.ledgerRow(bot.botId, String(args.targetId ?? ""))?.grudge ?? 0;
    return { cmd: "attack", stamina: p.army.stamina, revenges: this.revengesOn(p), retaliation: grudge > act.ctx.char.grudgeRetaliateAt };
  }

  /** Only called for a command the game accepted. */
  after(act: Actions, name: string, args: Record<string, unknown>, reply: CommandReply, was: Before): void {
    if (!was) return;
    const id = act.ctx.bot.playerId;
    const p = id ? this.world.players[id] : undefined;
    if (!id || !p) return;
    const a = this.acc(id);
    if (was.cmd === "attack") {
      if (reply.battleId) this.launched.set(reply.battleId, was);
    } else if (was.cmd === "buyMercs") {
      // The price is not re-derived: it is whatever left the purse.
      a.hires++;
      a.hireGold += Math.max(0, was.gold - purseGold(p));
    } else {
      const op = String(args.op ?? "");
      if (covertOp(op)?.arm === "spy") a.spy++;
      else a.scout++;
      a.covertTurns += Math.max(0, was.turns - p.spyTurnsAvailable);
      const filed = readLogsNow<CovertRecord>(this.world, activeWorldId(), { kind: "covert", key: p.id, limit: 5 }).find((r) => r.side !== "suffered");
      if (filed && filed.opId === op && filed.tick === this.world.meta.tickNumber) a.spiesCaught += filed.intercepted;
    }
  }

  // ── Battles ─────────────────────────────────────────────────────────────

  /** Read the battles filed since the last call. The world keeps its newest 300, newest first. */
  harvest(): void {
    const fresh: BattleReport[] = [];
    for (const b of readLogsNow<BattleReport>(this.world, activeWorldId(), { kind: "battle_full", light: true, limit: 300 })) {
      if (this.seen.has(b.id)) break;
      fresh.push(b);
    }
    for (const b of fresh.reverse()) {
      this.seen.add(b.id);
      this.battle(b);
    }
  }

  private battle(b: BattleReport): void {
    const day = Math.floor(this.done / TURNS_PER_DAY);
    const A = this.acc(b.attackerId);
    const D = this.acc(b.defenderId);
    const bombard = b.mode === "bombard";
    const yielded = !bombard && b.yielded === true;
    this.total++;

    A.byMode[b.mode]++;
    D.suffered++;
    let outcome: BattleEvent["outcome"] = "bombarded";
    if (yielded) {
      A.yielded++;
      outcome = "yielded";
    } else if (!bombard) {
      A.fought++;
      outcome = b.victor === "attacker" ? "won" : b.victor === "defender" ? "lost" : "drawn";
      A[outcome]++;
    }

    // Whole numbers, so the sums taken and lost agree exactly however they are added.
    const gold = Math.round(b.loot?.gold ?? 0);
    const goods = Math.round(goodsIn(b.loot?.resources));
    A.goldTaken += gold;
    A.goodsTaken += goods;
    D.goldLost += gold;
    D.goodsLost += goods;

    // `regularsKilled.attacker` is what the attacker KILLED: the defender's dead.
    const attackerDead = b.regularsKilled?.defender ?? 0;
    const defenderDead = b.regularsKilled?.attacker ?? 0;
    A.regLostAttacking += attackerDead;
    D.regLostDefending += defenderDead;
    A.mercLostAttacking += (b.attackerLosses?.mercenaries ?? 0) + (b.attackerLosses?.mercenariesDisbanded ?? 0);
    D.mercLostDefending += (b.defenderLosses?.mercenaries ?? 0) + (b.defenderLosses?.mercenariesDisbanded ?? 0);

    A.victims.add(b.defenderId);
    A.victimDays.add(`${day}:${b.defenderId}`);
    A.on[this.kindOf(b.defenderId)]++;
    const attacker = this.botOf.get(b.attackerId);
    const defender = this.botOf.get(b.defenderId);
    if (attacker?.spokenFor && attacker.spokenFor === defender?.spokenFor) A.sameClan++;

    const was = this.launched.get(b.id);
    if (was) {
      this.launched.delete(b.id);
      A.launches++;
      A.launchStamina += was.stamina;
      if (was.revenges >= STAND_DOWN_AT) A.at4Plus++;
      if (was.retaliation) A.retaliation++;
    }

    const outsider = this.outsiders.get(b.defenderId);
    if (outsider && attacker) {
      if (b.mode === "revenge") outsider.revenges++;
      else {
        outsider.attacks++;
        if (was?.retaliation) outsider.retaliations++;
      }
    }

    if (this.events.length < this.eventsKept) {
      this.events.push({
        tick: b.tick,
        day: day + 1,
        attacker: this.nameOf(b.attackerId, b.attackerName),
        defender: this.nameOf(b.defenderId, b.defenderName),
        mode: b.mode,
        outcome,
        gold,
        goods,
        attackerRegularsLost: attackerDead,
        defenderRegularsLost: defenderDead,
      });
    }
  }

  // ── The readings ────────────────────────────────────────────────────────

  /** Call after each tick, with the number of ticks now played. */
  endOfTick(done: number): void {
    this.done = done;
    this.harvest();
    this.watchEmpires();
    if (done % TICKS_PER_HOUR === 0) this.hourly();
    if (done % (TIMELINE_EVERY_DAYS * TURNS_PER_DAY) === 0) this.economyRow();
  }

  /** Every tick: first buildings, populations, and who has starved or lost its army. */
  private watchEmpires(): void {
    const day = this.done / TURNS_PER_DAY;
    for (const { playerId } of this.bots) {
      const p = this.world.players[playerId];
      if (!p) continue;
      if (p.starving) this.starved.add(playerId);
      const pop = totalPopulation(p);
      if (pop > (this.peakPop.get(playerId) ?? 0)) this.peakPop.set(playerId, pop);
      if (regularTroops(p) > 0) this.hadRegulars.add(playerId);
      else if (this.hadRegulars.has(playerId)) this.lostAllRegulars.add(playerId);
      if (!this.firstDrill.has(playerId) && level(p, "drill_yard") > 0) this.firstDrill.set(playerId, day);
      if (!this.firstLodge.has(playerId) && level(p, "rangers_lodge") > 0) this.firstLodge.set(playerId, day);
    }
  }

  /** Once a game hour: revenges open, stamina, and each bot's ledger against its marks. */
  private hourly(): void {
    for (const { row, playerId } of this.bots) {
      const p = this.world.players[playerId];
      if (!p) continue;
      const a = this.acc(playerId);
      const open = this.revengesOn(p);
      a.readings++;
      a.revSum += open;
      a.revMax = Math.max(a.revMax, open);
      if (open >= STAND_DOWN_AT) a.rev4++;
      a.staminaSum += p.army.stamina;
      // The marks are read from the store, since an admin may have edited them.
      const char = this.db.bot(row.botId)?.character ?? row.character;
      for (const r of this.db.ledger(row.botId)) {
        if (r.grudge > char.grudgeHelpAt) a.pastHelp.add(r.playerId);
        if (r.grudge > char.grudgeRetaliateAt) a.pastRetaliate.add(r.playerId);
        const outsider = this.outsiders.get(r.playerId);
        if (outsider && r.grudge > 0) {
          outsider.bots.add(row.botId);
          outsider.highest = Math.max(outsider.highest, r.grudge);
          if (r.grudge > char.grudgeHelpAt) outsider.pastHelp.add(row.botId);
          if (r.grudge > char.grudgeRetaliateAt) outsider.pastRetaliate.add(row.botId);
        }
      }
    }
  }

  private economyRow(): void {
    const day = this.done / TURNS_PER_DAY;
    if (this.timeline.some((r) => r.day === day)) return;
    const ps = this.bots.flatMap(({ playerId }) => (this.world.players[playerId] ? [this.world.players[playerId]] : []));
    const avg = (f: (p: Player) => number) => mean(ps.map(f));
    const sum = (f: (p: Player) => number) => ps.reduce((n, p) => n + f(p), 0);
    const growth = ps.map(growthBreakdown);
    const looseGold = sum((p) => p.gold);
    const allGold = sum(purseGold);
    const looseGoods = sum((p) => goodsIn(p.resources));
    const allGoods = looseGoods + sum((p) => goodsIn(bankedRes(p)));
    this.timeline.push({
      day,
      civilians: avg(civilians),
      regulars: avg(regularTroops),
      sellswords: avg((p) => mercTotal(p.army.mercenaries)),
      producerLevel: avg((p) => mean(RESOURCE_BUILDING_IDS.map((id) => level(p, id)))),
      wallLevel: avg((p) => level(p, "walls")),
      settlers: mean(growth.map((g) => g.total)),
      base: mean(growth.map((g) => g.base)),
      safety: mean(growth.map((g) => g.safety)),
      prosperity: mean(growth.map((g) => g.prosperity)),
      walls: mean(growth.map((g) => g.walls)),
      freeBeds: avg(vacantHousing),
      gold: avg(purseGold),
      goods: ps.length ? allGoods / ps.length : 0,
      goldOutside: allGold > 0 ? looseGold / allGold : 0,
      goodsOutside: allGoods > 0 ? looseGoods / allGoods : 0,
      foodGrown: avg((p) => productionRates(p).food),
      foodEaten: avg(foodUpkeepPerTurn),
      builtGold: avg((p) => builtValue(p).gold),
      builtGoods: avg((p) => builtValue(p).goods),
    });
  }

  // ── The result ──────────────────────────────────────────────────────────

  /** Call once, after the last tick. */
  finish(done: number): void {
    this.done = done;
    this.harvest();
    this.economyRow();
    for (const { row, playerId } of this.bots) {
      const a = this.acc(playerId);
      const char = this.db.bot(row.botId)?.character ?? row.character;
      for (const r of this.db.ledger(row.botId)) {
        if (r.grudge > char.grudgeHelpAt) a.pastHelpAtEnd++;
        if (r.grudge > char.grudgeRetaliateAt) a.pastRetaliateAtEnd++;
      }
    }
  }

  warRow(group: string, of: Founded[]): WarRow {
    const accs = of.map((b) => this.acc(b.playerId));
    const sum = (f: (a: Acc) => number) => accs.reduce((n, a) => n + f(a), 0);
    const days = this.done / TURNS_PER_DAY;
    const botDays = of.length * days;
    const readings = sum((a) => a.readings);
    const launches = sum((a) => a.launches);
    const byMode = Object.fromEntries(MODES.map((m) => [m, sum((a) => a.byMode[m])])) as Record<AttackMode, number>;
    return {
      group,
      bots: of.length,
      botDays,
      attacks: MODES.reduce((n, m) => n + byMode[m], 0),
      byMode,
      fought: sum((a) => a.fought),
      yielded: sum((a) => a.yielded),
      won: sum((a) => a.won),
      lost: sum((a) => a.lost),
      drawn: sum((a) => a.drawn),
      suffered: sum((a) => a.suffered),
      goldTaken: sum((a) => a.goldTaken),
      goodsTaken: sum((a) => a.goodsTaken),
      goldLost: sum((a) => a.goldLost),
      goodsLost: sum((a) => a.goodsLost),
      regularsLostAttacking: sum((a) => a.regLostAttacking),
      regularsLostDefending: sum((a) => a.regLostDefending),
      sellswordsLostAttacking: sum((a) => a.mercLostAttacking),
      sellswordsLostDefending: sum((a) => a.mercLostDefending),
      sellswordHires: sum((a) => a.hires),
      sellswordGold: sum((a) => a.hireGold),
      revengesOpenAvg: readings ? sum((a) => a.revSum) / readings : 0,
      revengesOpenMax: accs.reduce((n, a) => Math.max(n, a.revMax), 0),
      shareOfTimeAt4Plus: readings ? sum((a) => a.rev4) / readings : 0,
      attacksAt4Plus: sum((a) => a.at4Plus),
      victimsPerBotDay: botDays ? sum((a) => a.victimDays.size) / botDays : 0,
      victimsPerBotRun: of.length ? sum((a) => a.victims.size) / of.length : 0,
      onHumans: sum((a) => a.on.human),
      onBots: sum((a) => a.on.bot),
      onPassive: sum((a) => a.on.passive),
      sameClan: sum((a) => a.sameClan),
      pastHelpEver: sum((a) => a.pastHelp.size),
      pastRetaliateEver: sum((a) => a.pastRetaliate.size),
      pastHelpAtEnd: sum((a) => a.pastHelpAtEnd),
      pastRetaliateAtEnd: sum((a) => a.pastRetaliateAtEnd),
      retaliationAttacks: sum((a) => a.retaliation),
      staminaAtLaunch: launches ? sum((a) => a.launchStamina) / launches : 0,
      staminaAvg: readings ? sum((a) => a.staminaSum) / readings : 0,
      scoutMissions: sum((a) => a.scout),
      spyMissions: sum((a) => a.spy),
      covertTurns: sum((a) => a.covertTurns),
      spiesCaught: sum((a) => a.spiesCaught),
      neverAttacked: accs.filter((a) => MODES.every((m) => a.byMode[m] === 0)).length,
    };
  }

  /** Loot and battle counts over every empire, bot or not. */
  battles(): SimResult["battles"] {
    const out = { total: this.total, byBots: 0, byHumans: 0, goldTaken: 0, goldLost: 0, goodsTaken: 0, goodsLost: 0 };
    for (const [id, a] of this.accs) {
      const made = MODES.reduce((n, m) => n + a.byMode[m], 0);
      if (this.botOf.has(id)) out.byBots += made;
      else out.byHumans += made;
      out.goldTaken += a.goldTaken;
      out.goldLost += a.goldLost;
      out.goodsTaken += a.goodsTaken;
      out.goodsLost += a.goodsLost;
    }
    return out;
  }

  firstBuilt(which: "drill_yard" | "rangers_lodge"): FirstBuilt {
    const days = [...(which === "drill_yard" ? this.firstDrill : this.firstLodge).values()].sort((a, b) => a - b);
    if (!days.length) return { bots: 0, medianDay: null };
    const mid = days.length >> 1;
    return { bots: days.length, medianDay: days.length % 2 ? days[mid] : (days[mid - 1] + days[mid]) / 2 };
  }

  /** Bot clans, and the clans the scripted recruiters founded. */
  clans(recruiterClans: Set<string>): ClanRow[] {
    return Object.values(this.world.clans)
      .filter((c) => c.botClan || recruiterClans.has(c.id))
      .map((c) => ({
        name: c.name,
        kind: c.botClan ? ("bot" as const) : ("human" as const),
        members: c.members.length,
        hall: c.buildings.hallLevel,
        storage: c.buildings.storageLevel,
        wonder: c.buildings.wonderLevel,
        warsOpen: c.wars.length,
        warsEnded: (c.warHistory ?? []).length,
      }));
  }

  /** The most AI rulers under any banner that is not a bot clan. */
  mostBotsInAHumanClan(): { most: number; over: string[] } {
    let most = 0;
    const over: string[] = [];
    for (const c of Object.values(this.world.clans)) {
      if (c.botClan) continue;
      const n = c.members.filter((id) => this.world.players[id]?.isAgent).length;
      most = Math.max(most, n);
      if (n > 2) over.push(c.name);
    }
    return { most, over };
  }

  oddities(): Oddity[] {
    const out: Oddity[] = [];
    const add = (what: string, which: (b: Founded, p: Player | undefined, a: Acc) => boolean) => {
      const names = this.bots.filter((b) => which(b, this.world.players[b.playerId], this.acc(b.playerId))).map((b) => b.row.name);
      if (names.length) out.push({ what, count: names.length, names });
    };
    add("starved at some point", (b) => this.starved.has(b.playerId));
    add("ended with fewer people than it began with", (b, p) => !!p && totalPopulation(p) < (this.startPop.get(b.playerId) ?? 0));
    add("ended more than a tenth below its peak population", (b, p) => !!p && totalPopulation(p) < 0.9 * (this.peakPop.get(b.playerId) ?? 0));
    add("lost every regular at some point", (b) => this.lostAllRegulars.has(b.playerId));
    add("never attacked anyone", (_b, _p, a) => MODES.every((m) => a.byMode[m] === 0));
    add(`attacked with ${STAND_DOWN_AT} or more revenges open against it`, (_b, _p, a) => a.at4Plus > 0);
    add("attacked a bot sworn to its own clan", (_b, _p, a) => a.sameClan > 0);
    add("has no empire any more", (_b, p) => !p);
    const { over } = this.mostBotsInAHumanClan();
    if (over.length) out.push({ what: "human clans holding more than two AI rulers", count: over.length, names: over });
    return out;
  }
}

// ── Scripted outsiders ──────────────────────────────────────────────────────
//
// Test fixtures, not players: human-style empires driven by a few lines of
// script, so the bots' war, clan and grudge playbooks have somebody to answer
// without an LLM in the run. Their armies and gold are written straight onto
// the world; only their attacks and clan commands go through the game's rules.

/** Attacks an aggressor makes each game day, at ticks drawn from the seed. */
const AGGRESSOR_ATTACKS_PER_DAY = 3;
/** An aggressor's regulars are kept at this multiple of the average bot's, */
const AGGRESSOR_ARMY_RATIO = 1.5;
/** and never below this many. */
const AGGRESSOR_MIN_REGULARS = 60;
/** Share of an aggressor's attacks that are raids; the rest are castle attacks. */
const AGGRESSOR_RAID_SHARE = 0.67;
/** Gold and food every scripted outsider is kept topped up to, once a day. */
const OUTSIDER_GOLD = 20_000;
const OUTSIDER_FOOD = 50_000;
/** Free-agent bots a recruiter invites each game day. It keeps asking when full, so the cap of two is tested. */
const RECRUITER_INVITES_PER_DAY = 3;
/** What a recruiter's daily deposit order asks of each member. */
const RECRUITER_DEPOSIT = 500;

interface Aggressor {
  id: string;
  name: string;
  /** Ticks of today, counted from the day's first, on which it attacks. */
  due: number[];
  landed: number;
  refused: number;
  refusals: Map<string, number>;
  noTarget: number;
}

interface OrderSeen {
  kind: string;
  answers: Record<string, string>;
  /** AI rulers in the clan while the order stood. */
  asked: Set<string>;
}

interface Recruiter {
  id: string;
  name: string;
  clanId: string;
  /** The tick of today on which it does its day's work. */
  due: number;
  invitesSent: number;
  invitesRefused: number;
  ordersGiven: number;
  orders: Map<string, OrderSeen>;
}

class Outsiders {
  private aggressors: Aggressor[] = [];
  private recruiters: Recruiter[] = [];

  constructor(
    private game: SandboxGame,
    private meter: Meter,
    /** The run's own seeded source: the script takes nothing from Math.random. */
    private rng: () => number,
  ) {}

  private get world() {
    return this.game.world;
  }

  get recruiterClans(): Set<string> {
    return new Set(this.recruiters.map((r) => r.clanId));
  }

  private found(name: string): string {
    const id = this.game.addHuman(name);
    if (!this.world.players[id]) throw new Error(`could not found the scripted empire ${name}`);
    this.meter.addOutsider(id);
    return id;
  }

  /** Found them all. Call after the bots are founded and before `Meter.begin`'s first tick. */
  begin(aggressors: number, recruiters: number): void {
    for (let i = 0; i < aggressors; i++) {
      const name = `Raider ${i + 1}`;
      this.aggressors.push({ id: this.found(name), name, due: [], landed: 0, refused: 0, refusals: new Map(), noTarget: 0 });
    }
    for (let i = 0; i < recruiters; i++) {
      const name = `Recruiter ${i + 1}`;
      const id = this.found(name);
      this.world.players[id].gold += CLAN_FOUNDING_GOLD;
      const banner = `Sandbox Banner ${i + 1}`;
      const made = this.game.as(id, "clanCreate", { name: banner });
      const clanId = this.world.players[id].clanId;
      if (!made.ok || !clanId) throw new Error(`${name} could not found a clan: ${made.message ?? "refused"}`);
      this.recruiters.push({ id, name, clanId, due: 0, invitesSent: 0, invitesRefused: 0, ordersGiven: 0, orders: new Map() });
    }
  }

  private as(id: string, name: string, args: Record<string, unknown>): CommandReply {
    try {
      return this.game.as(id, name, args);
    } catch (e) {
      return { ok: false, message: (e as Error).message };
    }
  }

  private pick<T>(xs: T[]): T {
    return xs[Math.floor(this.rng() * xs.length)];
  }

  /** Keep a fixture fed and paid, so the script never stalls on its own economy. */
  private provide(id: string): Player | undefined {
    const p = this.world.players[id];
    if (!p) return undefined;
    p.gold = Math.max(p.gold, OUTSIDER_GOLD);
    p.resources.food = Math.max(p.resources.food, OUTSIDER_FOOD);
    p.starving = false;
    return p;
  }

  /** Call at the start of each tick, with the ticks played before it. */
  tick(played: number): void {
    const ofDay = played % TURNS_PER_DAY;
    if (ofDay === 0) this.dawn();
    for (const a of this.aggressors) if (a.due.includes(ofDay)) this.strike(a);
    for (const r of this.recruiters) if (r.due === ofDay) this.recruit(r);
    this.meter.harvest();
  }

  /** Once a game day: provisions, a fresh army for the aggressors, and the day's timetable. */
  private dawn(): void {
    const bots = this.meter.bots.flatMap((b) => (this.world.players[b.playerId] ? [this.world.players[b.playerId]] : []));
    const want = Math.max(AGGRESSOR_MIN_REGULARS, Math.round(AGGRESSOR_ARMY_RATIO * mean(bots.map(regularTroops))));
    const weight = mean(bots.map(rankingScore));
    for (const a of this.aggressors) {
      const p = this.provide(a.id);
      if (!p) continue;
      p.army.footmen.light = Math.max(p.army.footmen.light, Math.ceil(want * 0.5));
      p.army.archers.light = Math.max(p.army.archers.light, Math.ceil(want * 0.3));
      p.army.cavalry.light = Math.max(p.army.cavalry.light, Math.ceil(want * 0.2));
      // The game refuses an attack on an empire 1.75 times the attacker's
      // score, and a bot's score is mostly its people. Give the aggressor
      // people until it weighs what the average bot does, so its army can stay
      // near theirs and the bots are not simply outmatched.
      for (let i = 0; i < 500 && rankingScore(p) < weight; i++) p.idlePeasants += 10;
      a.due = Array.from({ length: AGGRESSOR_ATTACKS_PER_DAY }, () => Math.floor(this.rng() * TURNS_PER_DAY));
    }
    for (const r of this.recruiters) {
      this.provide(r.id);
      r.due = Math.floor(this.rng() * TURNS_PER_DAY);
    }
  }

  /** An aggressor's turn: every revenge it holds, then one attack on a bot chosen at random. */
  private strike(a: Aggressor): void {
    const me = this.world.players[a.id];
    if (!me) return;
    const tick = this.world.meta.tickNumber;
    for (const foe of [...new Set(me.recentAttackers.map((r) => r.playerId))]) {
      const them = this.world.players[foe];
      const now = this.world.players[a.id];
      if (them && now && holdsRevenge(now, them, tick)) this.as(a.id, "attack", { targetId: foe, mode: "revenge" });
    }
    // A bot under its newcomer shield cannot be struck, so it is not a target yet.
    const open = this.meter.bots.map((b) => this.world.players[b.playerId]).filter((p): p is Player => !!p && p.shieldUntilTick <= tick && !p.onVacation);
    if (!open.length) {
      a.noTarget++;
      return;
    }
    const target = this.pick(open);
    const mode = this.rng() < AGGRESSOR_RAID_SHARE ? "raid" : "siege";
    const reply = this.as(a.id, "attack", { targetId: target.id, mode });
    if (reply.ok) a.landed++;
    else {
      a.refused++;
      const why = (reply.message ?? "refused").replace(/\d[\d,]*/g, "N").slice(0, 90);
      a.refusals.set(why, (a.refusals.get(why) ?? 0) + 1);
    }
  }

  /** A recruiter's day: invitations to free agents, then a deposit order and a posture order. */
  private recruit(r: Recruiter): void {
    const clan = this.world.clans[r.clanId];
    if (!clan || !this.world.players[r.id]) return;
    const invited = new Set((clan.invites ?? []).map((i) => i.playerId));
    const free = this.meter.bots.map((b) => this.world.players[b.playerId]).filter((p): p is Player => !!p && !p.clanId && !p.spokenFor && !invited.has(p.id));
    for (let i = 0; i < RECRUITER_INVITES_PER_DAY && free.length; i++) {
      const [target] = free.splice(Math.floor(this.rng() * free.length), 1);
      r.invitesSent++;
      if (!this.as(r.id, "clanInvite", { targetId: target.id }).ok) r.invitesRefused++;
    }
    const deposit = this.as(r.id, "clanOrder", { kind: "deposit", toId: "all", what: this.pick(["gold", "food", "wood", "stone", "ore"]), amount: RECRUITER_DEPOSIT });
    const posture = this.as(r.id, "clanOrder", { kind: "posture", toId: "all", what: this.pick(["stand_down", "shelter", "press"]) });
    r.ordersGiven += Number(deposit.ok) + Number(posture.ok);
  }

  /** Call after each tick: an order's answers are read while it still stands. */
  endOfTick(): void {
    for (const r of this.recruiters) {
      const clan = this.world.clans[r.clanId];
      if (!clan) continue;
      const agents = clan.members.filter((id) => this.world.players[id]?.isAgent);
      for (const o of clan.orders ?? []) {
        if (o.byId !== r.id) continue;
        let seen = r.orders.get(o.id);
        if (!seen) r.orders.set(o.id, (seen = { kind: o.kind, answers: {}, asked: new Set() }));
        seen.answers = { ...o.answers };
        for (const id of agents) seen.asked.add(id);
      }
    }
  }

  aggressorRows(): AggressorRow[] {
    return this.aggressors.map((a) => {
      const acc = this.meter.acc(a.id);
      const answered = this.meter.outsiders.get(a.id)!;
      return {
        name: a.name,
        attacks: a.landed,
        refused: a.refused,
        refusals: top(a.refusals, 3),
        noTarget: a.noTarget,
        won: acc.won,
        lost: acc.lost,
        yielded: acc.yielded,
        revengesTaken: acc.byMode.revenge,
        goldTaken: acc.goldTaken,
        goodsTaken: acc.goodsTaken,
        regularsLost: acc.regLostAttacking + acc.regLostDefending,
        botsAttacked: [...acc.victims].filter((id) => this.meter.kindOf(id) === "bot").length,
        botsWithGrudge: answered.bots.size,
        highestGrudge: answered.highest,
        botsPastHelp: answered.pastHelp.size,
        botsPastRetaliate: answered.pastRetaliate.size,
        revengesByBots: answered.revenges,
        attacksByBots: answered.attacks,
        retaliationsByBots: answered.retaliations,
      };
    });
  }

  recruiterRows(): RecruiterRow[] {
    return this.recruiters.map((r) => {
      const clan = this.world.clans[r.clanId];
      const agents = (clan?.members ?? []).filter((id) => this.world.players[id]?.isAgent);
      const answers: RecruiterRow["answers"] = {};
      for (const o of r.orders.values()) {
        const row = (answers[o.kind] ??= { accepted: 0, declined: 0, done: 0, unanswered: 0 });
        for (const id of o.asked) {
          const said = o.answers[id];
          if (said === "accepted" || said === "declined" || said === "done") row[said]++;
          else row.unanswered++;
        }
      }
      let goldDeposited = 0;
      let goodsDeposited = 0;
      for (const [id, entry] of Object.entries(clan?.memberLedger ?? {})) {
        if (this.meter.kindOf(id) !== "bot") continue;
        goldDeposited += entry.deposited.gold ?? 0;
        goodsDeposited += goodsIn(entry.deposited);
      }
      return {
        name: r.name,
        clan: clan?.name ?? "(gone)",
        invitesSent: r.invitesSent,
        invitesRefused: r.invitesRefused,
        botsJoined: agents.length,
        bots: agents.map((id) => this.world.players[id]?.name ?? id),
        ordersGiven: r.ordersGiven,
        answers,
        goldDeposited,
        goodsDeposited,
      };
    });
  }
}

/** Play the run and return what happened. Touches no network unless `opts.brains` does. */
export async function runSim(partial: Partial<SimOptions> = {}): Promise<SimResult> {
  const opts: SimOptions = { ...SIM_DEFAULTS, ...partial };
  if (!(opts.bots >= 1)) throw new Error("--bots must be at least 1");
  if (!(opts.days > 0)) throw new Error("--days must be more than 0");
  if (opts.clanSize < 1 || opts.clanSize > 16) throw new Error("--clan-size must be from 1 to 16");
  if (opts.clans * opts.clanSize > opts.bots) throw new Error("--clans × --clan-size cannot exceed --bots");

  const tally: Tally = { sent: 0, accepted: 0, refusedByGame: 0, refusedByDirective: 0, overBudget: 0, wars: 0, directive: new Map(), game: new Map() };
  if (!Number.isInteger(opts.aggressors) || opts.aggressors < 0) throw new Error("--aggressors must be a whole number");
  if (!Number.isInteger(opts.recruiters) || opts.recruiters < 0) throw new Error("--recruiters must be a whole number");

  const watch: Watch = {};
  const untally = tallyCommands(tally, watch);
  const db = new Store();
  try {
    return await inVirtualWorld(opts.seed, async (clock) => {
      const game = new SeededSandbox(seedWorld(new Date(clock.now())), rngOf(opts.seed ^ 0xc2b2ae35));
      game.plan = { bots: opts.bots, botClans: opts.clans, botClanSize: opts.clanSize };
      const brains: Brains = opts.brains ? opts.brains(db, clock.now) : { brainFor: () => null };
      const deps = { game, db, brainFor: brains.brainFor, summarise: brains.summarise, now: clock.now };

      const founding = await foundMissing(game, db, { guideShare: opts.guideShare, rng: rngOf(opts.seed), now: clock.now });
      if (founding.failed.length) throw new Error(`could not found: ${founding.failed.slice(0, 3).join("; ")}`);

      const meter = new Meter(game, db, Math.max(0, Math.floor(opts.events)));
      watch.before = (act, name, args) => meter.before(act, name, args);
      watch.after = (act, name, args, reply, before) => meter.after(act, name, args, reply, before as Before);
      // The scripted outsiders draw from a stream of their own, so a run with
      // none of them is the same run it was before they existed.
      const outsiders = new Outsiders(game, meter, rngOf(opts.seed ^ 0x27d4eb2f));
      outsiders.begin(opts.aggressors, opts.recruiters);
      meter.begin();

      const wanted = opts.follow?.trim().toLowerCase();
      const followedBot = wanted ? db.bots().find((b) => b.name.toLowerCase() === wanted) : undefined;
      if (wanted && !followedBot) {
        throw new Error(`--follow: no bot is called "${opts.follow}". This seed founded: ${db.bots().map((b) => b.name).sort().join(", ")}`);
      }
      const followLines: FollowLine[] = [];

      const sessions = new Map<string, number>();
      const actions = new Map<string, number>();
      const brainsUsed: Record<string, number> = {};
      const sessionErrors: string[] = [];
      let sessionCount = 0;
      let wonAtTick: number | null = null;

      const ticks = Math.round(opts.days * TURNS_PER_DAY);
      let played = 0;
      for (; played < ticks; played++) {
        const tickStart = START_MS + played * TICK_MS;
        const tickEnd = tickStart + TICK_MS;

        clock.set(tickStart);
        outsiders.tick(played);

        // Every session that falls due inside this tick, soonest first. Each
        // is run at its own moment, and a bot sets its own next login, so the
        // list is read again after every one.
        for (;;) {
          const bot = db.dueBots(tickEnd - 1)[0];
          if (!bot) break;
          const at = Math.max(tickStart, Math.min(bot.nextLoginMs, tickEnd - 1));
          clock.set(at);
          try {
            const report = await runSession(deps, bot);
            sessionCount++;
            sessions.set(bot.botId, (sessions.get(bot.botId) ?? 0) + 1);
            actions.set(bot.botId, (actions.get(bot.botId) ?? 0) + report.actions);
            brainsUsed[report.brain] = (brainsUsed[report.brain] ?? 0) + 1;
            if (bot.botId === followedBot?.botId) {
              // The stored summary is cut to 600 characters; the report's notes are whole.
              followLines.push({
                tick: game.world.meta.tickNumber,
                day: Math.floor(played / TURNS_PER_DAY) + 1,
                mode: db.sessions(bot.botId, 1)[0]?.mode ?? report.end,
                brain: report.brain,
                actions: report.actions,
                summary: report.notes.join("; ") || "nothing to do",
              });
            }
          } catch (e) {
            if (sessionErrors.length < 20) sessionErrors.push(`${bot.name}: ${(e as Error).message}`);
          }
          // A busy tick could file more battles than the world keeps.
          meter.harvest();
          // Whatever happened, the bot must not be due again at this instant.
          const after = db.bot(bot.botId);
          if (after && after.nextLoginMs <= at) {
            after.nextLoginMs = at + 60 * 60_000;
            db.saveBot(after);
          }
        }

        clock.set(tickEnd);
        game.tick(1, tickEnd);
        // `runOneTick` moves the tick number but not the tick's wall-clock
        // stamp (the live server's `runDueTicks` does that); the scheduler
        // turns ticks into times from it, so keep it true.
        game.world.meta.lastTickAt = new Date(tickEnd).toISOString();

        meter.endOfTick(played + 1);
        outsiders.endOfTick();
        opts.onTick?.(played + 1, game.world.meta.tickNumber, game.world);
        if ((played + 1) % TURNS_PER_DAY === 0) opts.onDay?.((played + 1) / TURNS_PER_DAY, game.world.meta.tickNumber, game.world);
        if (game.world.meta.winner) {
          wonAtTick = game.world.meta.tickNumber;
          played++;
          break;
        }
      }

      meter.finish(played);
      const starved = meter.starved;
      const tempers: Temper[] = ["friendly", "neutral", "angry"];
      const crowded = meter.mostBotsInAHumanClan();

      const perBot: BotStat[] = db.bots().map((bot) => {
        const p = bot.playerId ? game.world.players[bot.playerId] : undefined;
        const clan = p?.clanId ? game.world.clans[p.clanId] : undefined;
        return {
          botId: bot.botId,
          name: bot.name,
          race: bot.race,
          temper: bot.character.temper,
          kind: bot.kind,
          clan: clan?.name ?? null,
          score: p ? rankingScore(p) : 0,
          population: p ? totalPopulation(p) : 0,
          regulars: p ? regularTroops(p) : 0,
          sessions: sessions.get(bot.botId) ?? 0,
          actions: actions.get(bot.botId) ?? 0,
          starved: Boolean(bot.playerId && starved.has(bot.playerId)),
        };
      });

      return {
        options: {
          bots: opts.bots,
          clans: opts.clans,
          clanSize: opts.clanSize,
          days: opts.days,
          seed: opts.seed,
          guideShare: opts.guideShare,
          aggressors: opts.aggressors,
          recruiters: opts.recruiters,
          events: opts.events,
          ...(opts.follow ? { follow: opts.follow } : {}),
        },
        ticks: played,
        wonAtTick,
        byTemper: groupBy(perBot, (s) => s.temper, ["friendly", "neutral", "angry"]),
        byKind: groupBy(perBot, (s) => s.kind, ["playbook", "guide"]),
        top: [...perBot].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name)).slice(0, 10),
        perBot,
        starved: perBot.filter((s) => s.starved).length,
        warsDeclared: tally.wars,
        sessions: sessionCount,
        brains: brainsUsed,
        sessionErrors,
        commands: {
          sent: tally.sent,
          accepted: tally.accepted,
          refusedByGame: tally.refusedByGame,
          refusedByDirective: tally.refusedByDirective,
          overBudget: tally.overBudget,
        },
        directiveReasons: top(tally.directive, 6),
        gameReasons: top(tally.game, 6),
        days: played / TURNS_PER_DAY,
        war: {
          byTemper: tempers.map((t) => meter.warRow(t, meter.bots.filter((b) => b.row.character.temper === t))).filter((r) => r.bots > 0),
          overall: meter.warRow("all", meter.bots),
        },
        perBotWar: meter.bots.map((b) => ({ ...meter.warRow(b.row.name, [b]), botId: b.row.botId })),
        battles: meter.battles(),
        economy: { timeline: meter.timeline, firstDrillYard: meter.firstBuilt("drill_yard"), firstRangersLodge: meter.firstBuilt("rangers_lodge") },
        clans: meter.clans(outsiders.recruiterClans),
        aggressors: outsiders.aggressorRows(),
        recruiters: outsiders.recruiterRows(),
        mostBotsInAHumanClan: crowded.most,
        oddities: meter.oddities(),
        events: meter.events,
        followed: followedBot ? { name: followedBot.name, sessions: followLines } : null,
      };
    });
  } finally {
    untally();
    db.close();
  }
}

// ── Printing ────────────────────────────────────────────────────────────────

const num = (n: number): string => Math.round(n).toLocaleString("en-US");
const one = (n: number): string => n.toFixed(1);

/** A plain text table: the first column left-aligned, the rest right. */
function table(head: string[], rows: string[][], leftCols = 1): string {
  const width = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
  const line = (cells: string[]) => cells.map((c, i) => (i < leftCols ? c.padEnd(width[i]) : c.padStart(width[i]))).join("  ");
  return [line(head), width.map((w) => "-".repeat(w)).join("  "), ...rows.map(line)].join("\n");
}

const groupTable = (title: string, rows: GroupRow[]): string =>
  table(
    [title, "bots", "avg score", "avg pop", "avg regulars", "sessions/bot", "actions/bot"],
    rows.map((g) => [g.group, String(g.bots), num(g.score), num(g.population), num(g.regulars), one(g.sessions), one(g.actions)]),
  );

export function formatSim(r: SimResult): string {
  const o = r.options;
  const out: string[] = [];
  out.push(
    `Sandbox run · seed ${o.seed} · ${o.bots} bots · ${o.clans} bot clans of ${o.clanSize} · ${o.days} days (${r.ticks} ticks)` +
      (r.wonAtTick !== null ? ` · the age was won at tick ${r.wonAtTick}` : ""),
  );
  out.push(`Brains: ${Object.entries(r.brains).map(([k, v]) => `${k} ${v}`).join(", ") || "none"} · ${r.sessions} sessions`);
  out.push("");
  out.push(groupTable("temper", r.byTemper));
  out.push("");
  out.push(groupTable("kind", r.byKind));
  out.push("");
  out.push("Top ten");
  out.push(
    table(
      ["#", "name", "race", "temper", "kind", "clan", "score", "pop", "regulars"],
      r.top.map((s, i) => [String(i + 1), s.name, s.race, s.temper, s.kind, s.clan ?? "-", num(s.score), num(s.population), num(s.regulars)]),
      6,
    ),
  );
  out.push("");
  const c = r.commands;
  out.push(`Starved at any point:           ${r.starved} of ${o.bots}`);
  out.push(`Wars declared:                  ${r.warsDeclared}`);
  out.push(`Commands refused by directives: ${num(c.refusedByDirective)}`);
  out.push(`Commands sent to the game:      ${num(c.sent)} (${num(c.accepted)} accepted, ${num(c.refusedByGame)} refused by the game)`);
  out.push(`Stopped by the session budget:  ${num(c.overBudget)}`);
  if (r.directiveReasons.length) {
    out.push("");
    out.push("Commonest directive refusals");
    for (const [why, n] of r.directiveReasons) out.push(`  ${String(n).padStart(6)}  ${why}`);
  }
  if (r.gameReasons.length) {
    out.push("");
    out.push("Commonest refusals by the game");
    for (const [why, n] of r.gameReasons) out.push(`  ${String(n).padStart(6)}  ${why}`);
  }
  if (r.sessionErrors.length) {
    out.push("");
    out.push(`SESSIONS THAT THREW (${r.sessionErrors.length} shown)`);
    for (const e of r.sessionErrors) out.push(`  ${e}`);
  }
  out.push(...formatWar(r));
  out.push(...formatEconomy(r));
  out.push(...formatClans(r));
  out.push(...formatOutsiders(r));
  out.push("");
  out.push("Looks wrong");
  if (!r.oddities.length) out.push("  nothing");
  for (const o of r.oddities) {
    const names = o.names.slice(0, 8).join(", ") + (o.names.length > 8 ? `, and ${o.names.length - 8} more` : "");
    out.push(`  ${String(o.count).padStart(4)}  ${o.what}: ${names}`);
  }
  if (r.options.events > 0) out.push(...formatEvents(r));
  if (r.followed) out.push(...formatFollowed(r.followed));
  return out.join("\n");
}

const two = (n: number): string => n.toFixed(2);
const pct = (n: number): string => `${(n * 100).toFixed(1)}%`;
/** Large stocks, in thousands, so the economy's table stays narrow. */
const thousands = (n: number): string => (Math.abs(n) >= 10_000 ? `${num(n / 1000)}k` : num(n));
/** A heading with a blank line above it. */
const heading = (title: string): string[] => ["", title];

/** The bots' wars: one row per character, and one for all of them. */
function formatWar(r: SimResult): string[] {
  const rows = [...r.war.byTemper, r.war.overall];
  // A sum over a group and the run, as the figure for one bot in one game day.
  const per = (w: WarRow, n: number): string => two(w.botDays ? n / w.botDays : 0);
  const share = (n: number, of: number): string => (of ? pct(n / of) : "-");
  const t = (head: string[], cells: (w: WarRow) => string[]): string => table(["temper", "bots", ...head], rows.map((w) => [w.group, String(w.bots), ...cells(w)]));
  const out: string[] = [];
  const b = r.battles;
  out.push(...heading(`Battles: ${num(b.total)} in ${one(r.days)} game days (${num(b.byBots)} begun by bots, ${num(b.byHumans)} by others)`));

  out.push(...heading("Attacks made, per bot per game day"));
  out.push(
    t(["attacks", "raid", "castle", "bombard", "revenge", "fought", "yielded", "won", "lost", "drawn", "suffered"], (w) => [
      per(w, w.attacks),
      per(w, w.byMode.raid),
      per(w, w.byMode.siege),
      per(w, w.byMode.bombard),
      per(w, w.byMode.revenge),
      per(w, w.fought),
      per(w, w.yielded),
      per(w, w.won),
      per(w, w.lost),
      per(w, w.drawn),
      per(w, w.suffered),
    ]),
  );
  out.push("  fought + yielded = attacks less bombardments. yielded: the defender laid down arms. suffered: attacks made on the bot.");

  out.push(...heading("Loot, per bot per game day"));
  out.push(
    t(["gold taken", "goods taken", "gold lost", "goods lost", "net gold", "net goods"], (w) => [
      per(w, w.goldTaken),
      per(w, w.goodsTaken),
      per(w, w.goldLost),
      per(w, w.goodsLost),
      per(w, w.goldTaken - w.goldLost),
      per(w, w.goodsTaken - w.goodsLost),
    ]),
  );
  out.push("  Storehouse loot only; what is stripped from the dead (salvage) is not counted.");

  out.push(...heading("Losses, per bot per game day"));
  out.push(
    t(["regulars (att.)", "regulars (def.)", "sellswords (att.)", "sellswords (def.)", "hires", "gold on hires"], (w) => [
      per(w, w.regularsLostAttacking),
      per(w, w.regularsLostDefending),
      per(w, w.sellswordsLostAttacking),
      per(w, w.sellswordsLostDefending),
      per(w, w.sellswordHires),
      per(w, w.sellswordGold),
    ]),
  );
  out.push("  Lost attacking (att.) and defending (def.). Sellswords: killed, plus those paid off when their regulars died.");
  out.push("  hires: accepted buyMercs commands. gold on hires: the fall in the purse across each of them, measured, not priced.");

  out.push(...heading("Revenges open against a bot, and stamina (read once a game hour)"));
  out.push(
    t(["avg open", "most open", "time at 4+", "attacks made at 4+", "stamina at launch", "avg stamina"], (w) => [
      two(w.revengesOpenAvg),
      String(w.revengesOpenMax),
      pct(w.shareOfTimeAt4Plus),
      String(w.attacksAt4Plus),
      w.attacks ? one(w.staminaAtLaunch) : "-",
      one(w.staminaAvg),
    ]),
  );
  out.push("  attacks made at 4+ is a total for the run and should be 0: with four open a bot stands down.");

  out.push(...heading("Victims"));
  out.push(
    t(["rulers/day", "rulers over run", "on humans", "on bots", "on passive", "on own bot clan"], (w) => [
      two(w.victimsPerBotDay),
      one(w.victimsPerBotRun),
      share(w.onHumans, w.attacks),
      share(w.onBots, w.attacks),
      share(w.onPassive, w.attacks),
      String(w.sameClan),
    ]),
  );
  out.push("  rulers: distinct rulers one bot attacked. on own bot clan is a total for the run and should be 0.");

  out.push(...heading("Grudges (ledger rows, totals for the run)"));
  out.push(
    t(["past help", "past retaliation", "help, at end", "retaliation, at end", "retaliation attacks", "of attacks"], (w) => [
      String(w.pastHelpEver),
      String(w.pastRetaliateEver),
      String(w.pastHelpAtEnd),
      String(w.pastRetaliateAtEnd),
      String(w.retaliationAttacks),
      share(w.retaliationAttacks, w.attacks),
    ]),
  );
  out.push("  past help, past retaliation: rows seen over a bot's mark at any hourly reading; at end: rows still over it.");
  out.push("  retaliation attack: the ruler attacked was past the attacker's retaliation mark as the order was given.");

  out.push(...heading("Covert work"));
  out.push(
    t(["scout missions/day", "spy missions/day", "covert turns/day", "spies caught (run)"], (w) => [
      per(w, w.scoutMissions),
      per(w, w.spyMissions),
      per(w, w.covertTurns),
      String(w.spiesCaught),
    ]),
  );
  return out;
}

/** What a town's buildings beyond the starting set cost to raise, level by
 *  level (counted buildings one by one), at the prices in force. */
function builtValue(p: Player): { gold: number; goods: number } {
  let gold = 0;
  let goods = 0;
  for (const [id, lvl] of Object.entries(p.buildings) as [BuildingId, number][]) {
    const from = (START.BUILDINGS[id] ?? 0) + 1;
    for (let l = from; l <= (lvl ?? 0); l++) {
      const c = buildingCost(id, l);
      gold += c.gold;
      goods += c.wood + c.stone + c.ore;
    }
  }
  return { gold, goods };
}

function formatEconomy(r: SimResult): string[] {
  const out = heading("The economy (averages over the bots)");
  out.push(
    table(
      ["day", "civ", "reg", "merc", "prod", "wall", "sett", "base", "safe", "prosp", "walls", "beds", "gold", "goods", "gold out", "goods out", "grown", "eaten", "built gold", "built goods"],
      r.economy.timeline.map((e) => [
        one(e.day),
        num(e.civilians),
        num(e.regulars),
        num(e.sellswords),
        one(e.producerLevel),
        one(e.wallLevel),
        one(e.settlers),
        one(e.base),
        one(e.safety),
        one(e.prosperity),
        one(e.walls),
        num(e.freeBeds),
        thousands(e.gold),
        thousands(e.goods),
        pct(e.goldOutside),
        pct(e.goodsOutside),
        num(e.foodGrown),
        num(e.foodEaten),
        thousands(e.builtGold),
        thousands(e.builtGoods),
      ]),
    ),
  );
  out.push("  prod: mean level of the four producers. sett: settlers a day, before the cap of free beds (beds); the sum of the");
  out.push("  next four columns. gold, goods: loose plus banked. gold out, goods out: the share lying outside the stores,");
  out.push("  loose / (loose + banked), over all the bots together. grown, eaten: food per tick.");
  const first = (label: string, f: FirstBuilt) =>
    `${label} ${f.medianDay === null ? "no bot built one" : `median day ${one(f.medianDay)} (${f.bots} of ${r.options.bots} bots have one)`}`;
  out.push(first("First Drill Yard:    ", r.economy.firstDrillYard));
  out.push(first("First Ranger's Lodge:", r.economy.firstRangersLodge));
  return out;
}

function formatClans(r: SimResult): string[] {
  const out = heading("Clans");
  if (!r.clans.length) return [...out, "  none"];
  out.push(
    table(
      ["clan", "kind", "members", "Hall", "Storage", "Wonder", "wars open", "wars ended"],
      r.clans.map((c) => [c.name, c.kind, String(c.members), String(c.hall), String(c.storage), String(c.wonder), String(c.warsOpen), String(c.warsEnded)]),
      2,
    ),
  );
  out.push(`Wars declared by bots: ${r.warsDeclared}`);
  return out;
}

/** What the scripted outsiders did, and what the bots did about them. */
function formatOutsiders(r: SimResult): string[] {
  const out: string[] = [];
  if (r.aggressors.length) {
    out.push(...heading("Scripted aggressors"));
    out.push(
      table(
        ["name", "attacks", "refused", "no target", "won", "lost", "yielded", "revenges", "gold taken", "goods taken", "regulars lost"],
        r.aggressors.map((a) => [a.name, String(a.attacks), String(a.refused), String(a.noTarget), String(a.won), String(a.lost), String(a.yielded), String(a.revengesTaken), num(a.goldTaken), num(a.goodsTaken), num(a.regularsLost)]),
      ),
    );
    out.push("  no target: every bot was still under its newcomer shield. yielded: the bot laid down arms.");
    for (const a of r.aggressors) for (const [why, n] of a.refusals) out.push(`  ${a.name} refused ${n}×: ${why}`);
    out.push(...heading("What the bots did about them (revenges and attacks are the bots' own, on the aggressor)"));
    out.push(
      table(
        ["name", "bots it hit", "bots with a grudge", "top grudge", "past help", "past retaliation", "revenges", "attacks", "as retaliation"],
        r.aggressors.map((a) => [a.name, String(a.botsAttacked), String(a.botsWithGrudge), String(a.highestGrudge), String(a.botsPastHelp), String(a.botsPastRetaliate), String(a.revengesByBots), String(a.attacksByBots), String(a.retaliationsByBots)]),
      ),
    );
  }
  if (r.recruiters.length) {
    out.push(...heading("Scripted recruiters"));
    out.push(
      table(
        ["name", "clan", "invites", "refused", "bots joined", "orders", "gold deposited", "goods deposited"],
        r.recruiters.map((c) => [c.name, c.clan, String(c.invitesSent), String(c.invitesRefused), String(c.botsJoined), String(c.ordersGiven), num(c.goldDeposited), num(c.goodsDeposited)]),
        2,
      ),
    );
    for (const c of r.recruiters) out.push(`  ${c.clan}: ${c.bots.join(", ") || "no AI rulers"}`);
    const kinds = [...new Set(r.recruiters.flatMap((c) => Object.keys(c.answers)))].sort();
    if (kinds.length) {
      out.push("");
      out.push(
        table(
          ["orders answered", "order", "accepted", "declined", "done", "unanswered"],
          r.recruiters.flatMap((c) =>
            kinds.filter((k) => c.answers[k]).map((k) => [c.name, k, String(c.answers[k].accepted), String(c.answers[k].declined), String(c.answers[k].done), String(c.answers[k].unanswered)]),
          ),
          2,
        ),
      );
      out.push("  One count for each AI ruler in the clan while each order stood.");
    }
    out.push(`Most AI rulers in one human clan: ${r.mostBotsInAHumanClan} (the game allows 2)`);
  }
  return out;
}

function formatEvents(r: SimResult): string[] {
  const out = heading(`Battles in order (${r.events.length} of ${num(r.battles.total)} shown)`);
  if (!r.events.length) return [...out, "  none"];
  out.push(
    table(
      ["tick", "day", "attacker", "defender", "mode", "outcome", "gold", "goods", "attacker's dead", "defender's dead"],
      r.events.map((e) => [String(e.tick), String(e.day), e.attacker, e.defender, e.mode === "siege" ? "castle" : e.mode, e.outcome, num(e.gold), num(e.goods), num(e.attackerRegularsLost), num(e.defenderRegularsLost)]),
      6,
    ),
  );
  out.push("  outcome is the attacker's. The dead are regulars.");
  return out;
}

function formatFollowed(f: NonNullable<SimResult["followed"]>): string[] {
  const out = heading(`Sessions of ${f.name} (${f.sessions.length})`);
  for (const s of f.sessions) out.push(`tick ${s.tick} · day ${s.day} · ${s.mode} · ${s.brain} · ${s.actions} actions · ${s.summary}`);
  return out;
}

// ── Command line ────────────────────────────────────────────────────────────

/** Battles listed by `--events` when no number follows it. */
const EVENTS_SHOWN = 200;

export function parseArgs(argv: string[]): { opts: Partial<SimOptions>; llm: boolean; json: boolean } {
  const opts: Partial<SimOptions> = {};
  let llm = false;
  let json = false;
  const keys: Record<string, keyof Pick<SimOptions, "bots" | "clans" | "clanSize" | "days" | "seed" | "guideShare" | "aggressors" | "recruiters">> = {
    "--bots": "bots",
    "--clans": "clans",
    "--clan-size": "clanSize",
    "--days": "days",
    "--seed": "seed",
    "--guide-share": "guideShare",
    "--aggressors": "aggressors",
    "--recruiters": "recruiters",
  };
  for (let i = 0; i < argv.length; i++) {
    const [flag, inline] = argv[i].split("=", 2);
    if (flag === "--") continue;
    if (flag === "--llm") llm = true;
    else if (flag === "--json") json = true;
    else if (flag === "--follow") {
      const name = inline ?? argv[++i];
      if (!name || name.startsWith("--")) throw new Error("--follow needs a bot's name");
      opts.follow = name;
    } else if (flag === "--events") {
      // The number is optional: `--events` alone shows the first 200.
      const given = inline ?? (/^\d+$/.test(argv[i + 1] ?? "") ? argv[++i] : String(EVENTS_SHOWN));
      const n = Number(given);
      if (!Number.isInteger(n) || n < 1) throw new Error("--events needs a whole number of lines");
      opts.events = n;
    } else if (keys[flag]) {
      const n = Number(inline ?? argv[++i]);
      if (!Number.isFinite(n) || n < 0) throw new Error(`${flag} needs a number`);
      opts[keys[flag]] = n;
    } else throw new Error(`unknown flag ${flag}`);
  }
  return { opts, llm, json };
}

async function cli(): Promise<void> {
  const { opts, llm, json } = parseArgs(process.argv.slice(2));
  if (llm) {
    const cfg = brainConfig();
    if (!cfg.openRouterKey) throw new Error("--llm needs OPENROUTER_API_KEY");
    opts.brains = (db, now) => makeBrains(cfg, db, now);
    console.error(`[sim] models: ${cfg.primaryModel} (primary), ${cfg.cheapModel} (cheap)`);
  }
  const started = Date.now();
  const result = await runSim({ ...opts, onDay: json ? undefined : (day, tick) => console.error(`[sim] day ${day} done (tick ${tick})`) });
  console.log(json ? JSON.stringify(result, null, 2) : formatSim(result));
  if (!json) console.error(`[sim] ${((Date.now() - started) / 1000).toFixed(1)}s`);
}

// Run only when started directly (`tsx bots/sim.ts`); a test imports `runSim`.
if (/bots[\\/]sim\.[cm]?[tj]s$/.test(process.argv[1] ?? "")) {
  cli().catch((e) => {
    console.error(`[sim] ${(e as Error).message}`);
    process.exit(1);
  });
}
