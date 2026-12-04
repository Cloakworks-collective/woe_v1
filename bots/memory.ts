// MEMORY — what a bot carries from one login to the next, and how it stays
// small (spec/ai_bots.md, "Memory and self-correction").
//
// Two layers of learning, so bots diverge:
//   personal lessons   this bot's own; capped; the weakest are dropped first
//   shared lessons     every bot reads them; a personal lesson is promoted
//                      when enough different bots have reached it on their own
//
// History is summarised, not kept: the last few sessions stay in full, older
// ones are folded into one short paragraph per stretch, and the oldest
// paragraphs are forgotten. A model does the folding when one is up; when none
// is, the summaries are simply joined and cut to length.

import { SESSIONS_KEPT, type Store } from "./db";
import type { BotRow } from "./types";

/** Different bots that must hold the same lesson before it is shared. */
export const PROMOTE_AT = 3;
const DIGEST_CHARS = 500;

export type Summariser = (bot: BotRow, lines: string[]) => Promise<string | null>;

/** Fold everything beyond the newest sessions into one digest. */
export async function foldHistory(db: Store, bot: BotRow, summarise?: Summariser): Promise<boolean> {
  const old = db.sessionsToFold(bot.botId, SESSIONS_KEPT);
  if (old.length < 4) return false; // not worth a model call for one or two
  const lines = old.map((s) => `t${s.tick}: ${s.summary}`);
  let text: string | null = null;
  if (summarise) {
    try {
      text = await summarise(bot, lines);
    } catch {
      text = null;
    }
  }
  if (!text) text = lines.join(" | ");
  db.addDigest(bot.botId, bot.eraNumber, old[0].tick, old[old.length - 1].tick, text.slice(0, DIGEST_CHARS));
  db.deleteSessions(old.map((s) => s.id));
  return true;
}

/**
 * Record a lesson for this bot, and promote it to the shared pool once enough
 * different bots have learned the same thing.
 */
export function learn(db: Store, bot: BotRow, lesson: string): void {
  const clean = lesson.trim().replace(/\s+/g, " ").slice(0, 240);
  if (clean.length < 12) return;
  db.addLesson(bot.botId, clean, bot.eraNumber);
  if (db.botsHoldingLesson(clean) >= PROMOTE_AT) db.addLesson(null, clean, bot.eraNumber);
}

/** What goes into a prompt: the bot's past, as short as it can be made. */
export function recall(db: Store, bot: BotRow): {
  shared: string[];
  personal: string[];
  recent: string[];
  earlier: string[];
} {
  return {
    shared: db.lessons(null).slice(0, 10).map((l) => l.text),
    personal: db.lessons(bot.botId).slice(0, 8).map((l) => l.text),
    recent: db.sessions(bot.botId, 4).reverse().map((s) => `t${s.tick} (${s.brain}): ${s.summary}`),
    earlier: db.digests(bot.botId, 3).reverse().map((d) => `t${d.fromTick}–${d.toTick}: ${d.text}`),
  };
}
