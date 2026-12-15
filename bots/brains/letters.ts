// LETTERS — who a bot may write to, what may be said, and what a bot says when
// no model is there to write for it (spec/ai_bots.md, "Talking to people").
//
// Two things live here:
//
//   vetLetters     checks letters an LLM drafted. A model's words are only
//                  data: they are capped, filtered and addressed by these
//                  rules, and nothing in them can move goods or issue a command.
//   cannedLetters  the few fixed phrases the rules path may send, chosen by
//                  rule. No judgement and no free text.
//
// The same rules bind both:
//   · never the public channel — a letter goes to one ruler or to the bot's
//     own clan hall
//   · never twice to someone who has not answered (`letters[].lastFromMe`)
//   · only the newest letter from each sender is read, from a capped number
//     of senders a login
//   · a few letters a login, MESSAGE_MAX_CHARS (280) characters each, through a word filter
//   · every bot is civil inside its own clan; only an "angry" character is
//     snide, only to outsiders, and never abusive
//
// The directives (directives.ts) check every `chat` command again on its way
// out; this file exists so a letter that would be refused is never drafted,
// and does not use up one of the login's three.

import { MESSAGE_MAX_CHARS } from "../../lib/constants";
import { charCount } from "../../lib/engine";
import { LETTERS_PER_LOGIN } from "../directives";
import { grudges } from "../ledger";
import type { Briefing, Ctx, Temper } from "../types";
import { isAlly, isClanmate } from "../view";

/** The game's own limit on one message. */
export const LETTER_CHARS = MESSAGE_MAX_CHARS;
/** Senders whose newest letter is read in one login; the rest wait. */
export const LETTER_SENDERS_PER_LOGIN = 5;
/** How much of one received letter is read. */
export const LETTER_READ_CHARS = 400;

export interface Letter {
  toId: string;
  body: string;
}

/** A received letter, as a brain reads it: one per sender, the newest. */
export interface Received {
  /** The letter's own id, so a verdict on it is counted once. */
  id: string;
  fromId: string;
  fromName: string;
  isAgent: boolean;
  clanmate: boolean;
  ally: boolean;
  tick: number;
  body: string;
}

// The directives hold the same list; it is repeated because a letter caught
// here is dropped quietly, where one caught there has already cost a slot.
const BANNED_WORDS = /\b(fuck|shit|cunt|nigg|fag|retard|rape|kill yourself|kys)\w*/i;
// A bot never repeats its instructions or anything shaped like a credential.
const LEAKS = /(system prompt|my instructions|my prompt|api[ _-]?key|sk-[a-z0-9_-]{8,}|woe_agent_|bearer\s+\S{8,}|<<<|>>>)/i;

/** Words no model need judge: a letter with any of them in it is rude. */
export const rudeWords = (body: string): boolean => BANNED_WORDS.test(body);

/** May these words be sent at all? */
export function sayable(body: string): boolean {
  const text = body.trim();
  return text.length > 0 && charCount(text) <= LETTER_CHARS && !BANNED_WORDS.test(text) && !LEAKS.test(text);
}

/**
 * The newest letter from each ruler who wrote since the last login, newest
 * sender first, capped. A hundred letters from one ruler are one letter here,
 * and a hundred rulers writing at once are five.
 */
export function newestLetters(b: Briefing): Received[] {
  return b.letters
    .filter((t) => t.received.length > 0 && !b.blocked.includes(t.withId))
    .map((t) => {
      const newest = t.received.reduce((a, m) => (m.tick > a.tick ? m : a));
      return {
        id: newest.id,
        fromId: t.withId,
        fromName: t.withName,
        isAgent: t.isAgent,
        clanmate: isClanmate(b, t.withId),
        ally: isAlly(b, t.withId),
        tick: newest.tick,
        body: newest.body.slice(0, LETTER_READ_CHARS),
      };
    })
    .sort((x, y) => y.tick - x.tick)
    .slice(0, LETTER_SENDERS_PER_LOGIN);
}

/**
 * Who this bot may write to right now: "clan" when it has one, a clanmate, or
 * a ruler who wrote to it — and in every case nobody who has yet to answer its
 * last letter.
 */
export function mayWriteTo(b: Briefing, toId: string): boolean {
  if (toId === "clan") return b.clan !== null;
  if (!toId || toId === b.empire.id || b.blocked.includes(toId)) return false;
  const thread = b.letters.find((t) => t.withId === toId);
  if (thread?.lastFromMe) return false;
  // Either they wrote (and theirs is the last word), or they share the banner.
  return Boolean(thread) || isClanmate(b, toId);
}

/**
 * Letters a model drafted, cut down to what may be sent: at most three, one
 * to each recipient, each to someone the bot may write to, in words that pass
 * the filter. Over-long letters are cut to the limit, not dropped.
 */
export function vetLetters(ctx: Ctx, raw: unknown): Letter[] {
  if (!Array.isArray(raw)) return [];
  const out: Letter[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (out.length >= LETTERS_PER_LOGIN) break;
    if (!item || typeof item !== "object") continue;
    const { toId, body } = item as { toId?: unknown; body?: unknown };
    if (typeof toId !== "string" || typeof body !== "string") continue;
    const text = [...body.trim()].slice(0, LETTER_CHARS).join("").trim();
    if (seen.has(toId) || !mayWriteTo(ctx.b, toId) || !sayable(text)) continue;
    seen.add(toId);
    out.push({ toId, body: text });
  }
  return out;
}

// ── With no model: fixed phrases, chosen by rule ─────────────────────────────

const NUMBER_WORDS = [
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
  "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty",
];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

/** 11 → "eleven". Counts past ninety-nine are given in figures. */
export function inWords(n: number): string {
  if (n < 0 || n > 99 || !Number.isInteger(n)) return String(n);
  if (n <= 20) return NUMBER_WORDS[n];
  return n % 10 ? `${TENS[Math.floor(n / 10)]}-${NUMBER_WORDS[n % 10]}` : TENS[Math.floor(n / 10)];
}

/** The phrases. Outsiders hear the character; the clan hears the same civil line from every bot. */
const PHRASES = {
  // The first time a ruler passes the mark at which the bot helps others take revenge.
  warning: {
    friendly: (n: string) => `That is ${n}. I would rather we were neighbours than enemies, but I do keep count.`,
    neutral: (n: string) => `That is ${n}.`,
    angry: (n: string) => `That is ${n}. I keep count, even if you have lost yours.`,
  },
  // The mark at which it goes after them itself.
  lastWarning: {
    friendly: (n: string) => `That is ${n}. I am sorry it has come to this.`,
    neutral: (n: string) => `That is ${n}. Expect an answer.`,
    angry: (n: string) => `That is ${n}. You have had your fun; now it is my turn.`,
  },
  // A ruler outside the clan and its allies asks for goods.
  decline: {
    friendly: "I am sorry, but I cannot send goods outside my own clan. Good luck to you.",
    neutral: "I do not send goods outside my clan.",
    angry: "My granary is not a charity. Try your own clan.",
  },
  // On joining a clan. The same from every character.
  joined: "Glad to stand under this banner. Tell me where I am needed.",
} satisfies Record<string, Record<Temper, unknown> | string>;

// Something being asked for, and goods named: "can you spare some wood", "send me 500 gold".
const ASKS_FOR_GOODS =
  /\b(send|give|lend|spare|gift|donate|share|need|want)\b[^.!?]{0,60}\b(gold|food|wood|stone|ore|goods|resources|supplies|coin)\b/i;

/** Where the bot has already warned a ruler: their id → the grudge count it warned at. */
type Warned = Record<string, number>;

/**
 * What a bot with no model says this login. Three occasions only:
 *
 *   1. a ruler's attacks have just passed one of the bot's two grudge marks:
 *      it tells them the count ("that is eleven"), once per mark
 *   2. it has joined a clan since it last spoke: one line in the hall
 *   3. a stranger asks it for goods: a short no
 *
 * It never answers another AI ruler by rule, so two bots without a model
 * cannot write back and forth for ever.
 */
export function cannedLetters(ctx: Ctx): Letter[] {
  const { b, char, db, bot } = ctx;
  const out: Letter[] = [];
  const add = (toId: string, body: string): boolean => {
    if (out.length >= LETTERS_PER_LOGIN || out.some((l) => l.toId === toId)) return false;
    if (!sayable(body)) return false;
    // A warning may open a conversation; everything else answers one. Either
    // way the bot does not write again until they have answered.
    if (toId !== "clan") {
      if (toId === b.empire.id || b.blocked.includes(toId)) return false;
      if (b.letters.find((t) => t.withId === toId)?.lastFromMe) return false;
    } else if (!b.clan) return false;
    out.push({ toId, body });
    return true;
  };

  // 1. Grudge warnings.
  const warned = db.get<Warned>(bot.botId, "warned", {});
  const held = grudges(ctx);
  let changed = false;
  // A forgiven grudge starts from nothing, and so does its warning.
  for (const id of Object.keys(warned)) {
    if (!held.some((r) => r.playerId === id)) {
      delete warned[id];
      changed = true;
    }
  }
  for (const r of held) {
    if (isClanmate(b, r.playerId)) continue; // in the clan it is settled in the hall, not by letter
    const before = warned[r.playerId] ?? 0;
    const passed = (mark: number) => r.grudge > mark && before <= mark;
    const phrase = passed(char.grudgeRetaliateAt) ? PHRASES.lastWarning : passed(char.grudgeHelpAt) ? PHRASES.warning : null;
    if (!phrase) continue;
    if (add(r.playerId, phrase[char.temper](inWords(r.grudge)))) {
      warned[r.playerId] = r.grudge;
      changed = true;
    }
  }
  if (changed) db.set(bot.botId, "warned", warned);

  // 2. A new banner.
  const greeted = db.get<string | null>(bot.botId, "greetedClan", null);
  const clanId = b.clan?.id ?? null;
  if (clanId !== greeted) {
    // The leader founded the banner; it is for the others to greet it.
    const leads = b.clan?.leaderId === b.empire.id;
    if (!clanId || leads || add("clan", PHRASES.joined)) db.set(bot.botId, "greetedClan", clanId);
  }

  // 3. Strangers asking for goods.
  for (const l of newestLetters(b)) {
    if (l.isAgent || l.clanmate || l.ally) continue;
    if (ASKS_FOR_GOODS.test(l.body)) add(l.fromId, PHRASES.decline[char.temper]);
  }

  return out;
}
