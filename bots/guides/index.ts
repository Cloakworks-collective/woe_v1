// THE GUIDES — the 79 playbooks as `.md` files, for the guide agent to read
// (spec/ai_bots.md, "Two kinds of bot"). One file per catalogue key
// (`guides/<key>.md`), plus `_rules.md`: a short digest of the game's rules
// that goes into every prompt.
//
// Files are read from disk once and kept. A missing file is not an error: the
// guide is simply not offered, and a missing `_rules.md` is an empty digest.
//
// WHICH GUIDES A BOT IS SHOWN. All 79 would cost more than a login is worth,
// so `guidesFor` picks about a dozen:
//
//   1. The situation is read off the briefing as TAGS, most urgent first:
//
//        bombarded        a bombardment landed on the bot since its last login
//        clock-mine       the victory clock is running for the bot or its clan
//        clock-theirs     it is running for somebody else
//        revenge-against  a revenge is open against the bot
//        at-war           the bot's clan is at war
//        revenge-held     the bot holds a revenge it could take
//        sacked           the bot lost a battle at home since its last login
//        leads-bot-clan   the bot leads a bot clan
//        orders           a clan order or a clanmate's request is waiting
//        in-clan          it is in a clan (and none of the above applies more)
//        clanless         it is in no clan
//        early            the opening peace, the newcomer shield, or the realm's
//                         own first three days
//        always           every login
//
//   2. Each tag names a few guides (TAG_GUIDES below). They are taken in tag
//      order, so an emergency's guides are never crowded out by routine ones.
//   3. Whatever room is left goes to the playbooks the rules want most right
//      now (`wanted`, the menu's keys, most wanted first).
//   4. Housekeeping guides are never shown: that is code, run every login.
//      Leader guides are shown only to the leader of a bot clan.
//   5. The list is cut at GUIDES_PER_PROMPT and each guide at GUIDE_CHARS, then
//      put in catalogue order, so two bots in the same situation send the same
//      text and a provider can cache it.

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CATALOGUE } from "../playbooks/catalogue";
import type { Briefing, Ctx } from "../types";
import { DAY, atWar, clockRunning, inClan, inPeace, leadsBotClan, me, shielded, tick } from "../view";

/** Guides in one prompt. */
export const GUIDES_PER_PROMPT = 12;
/** The most of one guide that is shown: about 500 tokens. */
export const GUIDE_CHARS = 2_000;
/** The most of the rules digest that is shown: about 2,000 tokens. */
export const RULES_DIGEST_CHARS = 8_000;
/** How long a realm counts as young. */
export const EARLY_DAYS = 3;

export type Tag =
  | "bombarded"
  | "clock-mine"
  | "clock-theirs"
  | "revenge-against"
  | "at-war"
  | "revenge-held"
  | "sacked"
  | "leads-bot-clan"
  | "orders"
  | "in-clan"
  | "clanless"
  | "early"
  | "always";

/** Most urgent first: this is the order guides are taken in. */
const TAG_ORDER: Tag[] = [
  "bombarded",
  "clock-mine",
  "clock-theirs",
  "revenge-against",
  "at-war",
  "revenge-held",
  "sacked",
  "leads-bot-clan",
  "orders",
  "in-clan",
  "clanless",
  "early",
  "always",
];

/** The guides each tag calls for, by catalogue key, most useful first. */
export const TAG_GUIDES: Record<Tag, string[]> = {
  bombarded: ["answer-bombardment", "battlements", "walls"],
  "clock-mine": ["clock-mode", "hold-the-crown", "clan-crown"],
  "clock-theirs": ["break-the-clock"],
  "revenge-against": ["brace-for-revenge", "war-posture", "stamina-posture"],
  "at-war": ["fight-clan-war", "war-posture", "sellsword-screen", "revenge-triage"],
  "revenge-held": ["revenge-strike", "revenge-triage", "call-for-support", "pre-strike-recon"],
  sacked: ["rebuild"],
  "leads-bot-clan": ["war-council", "issue-orders", "works-plan", "roster-and-seats", "truce-and-peace", "treasury"],
  orders: ["follow-orders", "aid"],
  "in-clan": ["contribute-to-works"],
  clanless: ["answer-invitations"],
  early: ["opening-book", "peace-and-shield", "producers", "worker-allocation", "settler-growth"],
  always: ["research-path", "muster-and-train", "sell-surplus", "target-shortlist"],
};

export interface Guide {
  key: string;
  text: string;
}

export interface GuideSet {
  /** The always-on digest of the game's rules; "" when the file is missing. */
  rules: string;
  /** In catalogue order. */
  guides: Guide[];
  /** The tags the choice was made from, for the session log and for tests. */
  tags: Tag[];
}

// ── Reading the files ───────────────────────────────────────────────────────

/**
 * This directory. `__dirname` exists when the file is run as CommonJS (tsx in
 * this repo, which has no `"type": "module"`); `import.meta.url` when it is run
 * as a module (vitest).
 */
function here(): string {
  if (typeof __dirname === "string") return __dirname;
  return path.dirname(fileURLToPath(import.meta.url));
}

let dir = here();
const cache = new Map<string, string | null>();

/** Point the loader at another directory and forget what was read. For tests. */
export function setGuidesDir(to: string | null): void {
  dir = to ?? here();
  cache.clear();
}

/** Cut at the end of a paragraph or a line if one is near, never mid-word. */
function cut(text: string, chars: number): string {
  if (text.length <= chars) return text;
  const head = text.slice(0, chars);
  const at = Math.max(head.lastIndexOf("\n\n"), head.lastIndexOf("\n"));
  return (at > chars * 0.6 ? head.slice(0, at) : head.slice(0, head.lastIndexOf(" "))).trimEnd();
}

/** One guide file's text, or null if there is no such file. Read once. */
function read(name: string): string | null {
  if (cache.has(name)) return cache.get(name)!;
  let text: string | null = null;
  // Keys come from the catalogue, but nothing outside this directory is ever
  // read, whatever a key looks like.
  if (/^[a-z0-9_-]+$/i.test(name)) {
    const file = path.join(dir, `${name}.md`);
    try {
      if (existsSync(file)) {
        // A leading front-matter block is for tooling, not for the model.
        text = readFileSync(file, "utf8").replace(/^---\n[\s\S]*?\n---\n/, "").trim() || null;
      }
    } catch {
      text = null; // unreadable is the same as absent
    }
  }
  cache.set(name, text);
  return text;
}

/** The rules digest that every prompt carries. */
export function rulesDigest(): string {
  return cut(read("_rules") ?? "", RULES_DIGEST_CHARS);
}

/** One guide by its catalogue key, or null. */
export function guide(key: string): Guide | null {
  const text = read(key);
  return text ? { key, text: cut(text, GUIDE_CHARS) } : null;
}

// ── Choosing ────────────────────────────────────────────────────────────────

/** The bot's situation as tags, most urgent first. */
export function tagsFor(b: Briefing): Tag[] {
  const mine = clockRunning(b);
  const theirs = !mine && Boolean(b.clock.clan.holderId || b.clock.overlord.holderId);
  const struck = b.battles.filter((x) => !x.iAttacked);
  const orders = Boolean(b.clan?.orders.some((o) => o.mine && !o.myAnswer) || b.clan?.asks.some((a) => a.byId !== b.empire.id));
  const on: Record<Tag, boolean> = {
    bombarded: struck.some((x) => x.mode === "bombard"),
    "clock-mine": mine,
    "clock-theirs": theirs,
    "revenge-against": b.revenges.against.length > 0,
    "at-war": atWar(b),
    "revenge-held": b.revenges.held.length > 0,
    sacked: struck.some((x) => x.mode !== "bombard" && x.victor === "attacker"),
    "leads-bot-clan": leadsBotClan(b),
    orders,
    "in-clan": inClan(b),
    clanless: !inClan(b),
    // The realm's own age, not the world's: a bot founded late is still new.
    early: inPeace(b) || shielded(b) || tick(b) - me(b).joinedAtTick < EARLY_DAYS * DAY,
    always: true,
  };
  return TAG_ORDER.filter((t) => on[t]);
}

const ENTRY = new Map(CATALOGUE.map((e) => [e.key, e]));

/**
 * The rules digest and the guides for this bot's situation. `wanted` is the
 * session's menu as keys, most wanted first; it fills whatever room the
 * situation leaves.
 */
export function guidesFor(ctx: Ctx, wanted: string[] = []): GuideSet {
  const tags = tagsFor(ctx.b);
  const leader = leadsBotClan(ctx.b);
  const chosen: Guide[] = [];
  const seen = new Set<string>();
  for (const key of [...tags.flatMap((t) => TAG_GUIDES[t]), ...wanted]) {
    if (chosen.length >= GUIDES_PER_PROMPT) break;
    if (seen.has(key)) continue;
    seen.add(key);
    const e = ENTRY.get(key);
    if (!e || e.tier === "housekeeping" || (e.leaderOnly && !leader)) continue;
    const g = guide(key);
    if (g) chosen.push(g);
  }
  chosen.sort((a, b) => ENTRY.get(a.key)!.id - ENTRY.get(b.key)!.id);
  return { rules: rulesDigest(), guides: chosen, tags };
}
