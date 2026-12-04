// The bot server's shared vocabulary (spec/ai_bots.md).
//
// One session is: read the briefing → housekeeping → the brain returns INTENTS
// → the action layer carries them out under the directives → memory is updated
// and the next login is set. Both kinds of bot share every part of that except
// the brain, and both brains return the same intents.

import type { Briefing } from "../lib/server/briefing";
import type { Actions } from "./actions";
import type { Store } from "./db";

export type { Briefing };

/** A: the LLM picks playbooks. B: the LLM reads guides and issues commands. */
export type BotKind = "playbook" | "guide";

export type Temper = "friendly" | "neutral" | "angry";

/** Who a bot is: a voice for the LLM and numbers the rules also obey. */
export interface Character {
  temper: Temper;
  /** Fed into every prompt. */
  voice: string;
  /** Attacks from one person before the bot helps others take revenge on them. */
  grudgeHelpAt: number;
  /** Attacks from one person before the bot goes after them itself. */
  grudgeRetaliateAt: number;
  /** Quiet days before a grudge is forgiven. */
  grudgeForgiveDays: number;
  /** A clanmate's request is granted one time in this many. */
  clanmateOneIn: number;
  /** An ally's request is granted one time in this many. */
  allyOneIn: number;
  /** Most of any one resource given away in a day, as a share of what is held. */
  giftShare: number;
  /** Most of any one resource deposited in a day, as a share of what is held. */
  depositShare: number;
  /**
   * Attacks in one game day: [goal, ceiling]. Every bot raids; character only
   * changes how much. The goal is what it tries to reach when it finds
   * opportune targets, the ceiling is never passed.
   */
  attacksPerDay: [number, number];
}

export interface BotRow {
  botId: string;
  token: string;
  name: string;
  race: string;
  kind: BotKind;
  character: Character;
  /** The bot clan this bot is reserved for, if any. */
  spokenFor: string | null;
  /** Leads its bot clan. */
  founder: boolean;
  eraNumber: number;
  playerId: string | null;
  nextLoginMs: number;
  /** The tick of its last briefing, so the next one asks only for what is new. */
  lastTick: number;
  /** A personal offset into the day, so a hundred bots do not wake together. */
  wakeOffsetMin: number;
  retired: boolean;
}

export type Mode = "normal" | "clock" | "appointment";

/** Which brain actually decided this session. */
export type BrainUsed = "llm" | "cheap" | "rules";

/** What a brain asks for. Type A fills `playbook`; type B fills `cmd`. */
export interface Intent {
  playbook?: string;
  params?: Record<string, unknown>;
  cmd?: string;
  args?: Record<string, unknown>;
  why?: string;
}

export interface Decision {
  intents: Intent[];
  letters?: { toId: string; body: string }[];
  /** Left for the rules to follow if the next sessions have no LLM. */
  queue?: QueueItem[];
  /** One sentence learned this session, if anything was. */
  lesson?: string;
  /** What the bot expects to be true later, checked against what happened. */
  expect?: { what: string; byTick: number }[];
  note?: string;
  brain: BrainUsed;
  tokensIn?: number;
  tokensOut?: number;
}

export interface QueueItem {
  kind: "build" | "research" | "train";
  id?: string;
  type?: string;
  tier?: string;
  count?: number;
}

export interface Appointment {
  id: string;
  botId: string;
  atTick: number;
  kind: string;
  payload: Record<string, unknown>;
}

export interface PlaybookResult {
  /** Did it do anything? */
  did: boolean;
  /** One line for the session log, e.g. "raised the Grange to 3". */
  note?: string;
}

export type Tier = "housekeeping" | "chosen" | "operation";

export interface Playbook {
  /** The number in spec/ai_bots.md, 1–79. */
  id: number;
  /** A short stable name: what the brain names, and the guide's file name. */
  key: string;
  title: string;
  group: string;
  tier: Tier;
  /** One sentence for the brain's menu. */
  summary: string;
  /** Leader playbooks run only for the leader of a bot clan. */
  leaderOnly?: boolean;
  /**
   * How much the rules want this now: 0 = not at all, 100 = an emergency.
   * Also what decides whether the LLM is offered it (0 = not on the menu).
   */
  want(ctx: Ctx): number;
  run(ctx: Ctx, params?: Record<string, unknown>): Promise<PlaybookResult>;
}

/** Everything a playbook may touch. */
export interface Ctx {
  /** The current briefing. Call `refresh()` after acting to see the result. */
  b: Briefing;
  bot: BotRow;
  char: Character;
  act: Actions;
  db: Store;
  mode: Mode;
  /** False when this session is running on the rules alone. */
  llmUp: boolean;
  /** The appointment this session was woken for, if any. */
  appointment?: Appointment;
  /** A random number in [0, 1), seeded per session so a run can be replayed. */
  rng(): number;
  refresh(): Promise<void>;
  /** Lines for the session summary. */
  log(line: string): void;
  notes: string[];
}

export const NO: PlaybookResult = { did: false };
export const did = (note: string): PlaybookResult => ({ did: true, note });
