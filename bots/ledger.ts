// THE LEDGER and GRUDGES (spec/ai_bots.md, "Talking to people" → Grudges).
//
// One row per ruler the bot has had dealings with. The grudge count is built
// only from the bot's own reports — never from anything said — so nobody can
// talk a bot into turning on a rival.
//
//   counts          a raid, siege or bombardment · a spy the bot caught ·
//                   attacks under a declared clan war
//                   a rude letter: judged by an LLM, or, with none, a letter
//                   with words in it no model need judge; once per letter
//   does not count  a revenge (the bot struck first, so it provoked it)
//
// The NOTE on a row is the LLM's own reading of that ruler: their stance, what
// they promised and whether their deeds matched. It is written only by a model
// (brains/prompt.ts, applyRelations) and shown back to it as its own notes.
//   forgiven        after the character's quiet days with no attack: back to
//                   zero, and any retaliation stops

import { newestLetters, rudeWords } from "./brains/letters";
import type { LedgerRow } from "./db";
import type { Ctx } from "./types";
import { DAY, tick } from "./view";

function row(ctx: Ctx, playerId: string, name: string): LedgerRow {
  return (
    ctx.db.ledgerRow(ctx.bot.botId, playerId) ?? {
      botId: ctx.bot.botId,
      playerId,
      name,
      note: "",
      grudge: 0,
      lastAttackTick: -1,
      myAttacks: 0,
      lastScout: null,
      lastScoutTick: -1,
      updatedTick: tick(ctx.b),
    }
  );
}

/**
 * Read the new battle and covert reports into the ledger. Returns lines worth
 * putting in the session summary (a grudge crossing a mark, for instance).
 */
export function readReports(ctx: Ctx): string[] {
  const { b, char } = ctx;
  const now = tick(b);
  const out: string[] = [];
  const touched = new Map<string, LedgerRow>();
  const get = (id: string, name: string) => {
    let r = touched.get(id);
    if (!r) touched.set(id, (r = row(ctx, id, name)));
    r.name = name;
    return r;
  };

  // The briefing includes the whole of the tick the bot last read, so the same
  // report can arrive twice. Each is counted once, by its id.
  const seen = new Set(ctx.db.get<string[]>(ctx.bot.botId, "seenReports", []));
  const fresh = (id: string): boolean => {
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  };

  for (const battle of [...b.battles].sort((x, y) => x.tick - y.tick)) {
    if (!fresh(battle.id)) continue;
    const r = get(battle.otherId, battle.otherName);
    if (battle.iAttacked) {
      r.myAttacks += 1;
      continue;
    }
    if (battle.mode === "revenge") continue; // provoked: the bot struck first
    const before = r.grudge;
    r.grudge += 1;
    r.lastAttackTick = Math.max(r.lastAttackTick, battle.tick);
    if (before <= char.grudgeHelpAt && r.grudge > char.grudgeHelpAt) {
      out.push(`${r.name} has attacked ${r.grudge} times: will help others take revenge on them`);
    }
    if (before <= char.grudgeRetaliateAt && r.grudge > char.grudgeRetaliateAt) {
      out.push(`${r.name} has attacked ${r.grudge} times: will go after them`);
    }
  }

  for (const c of b.covert) {
    if (!fresh(c.id)) continue;
    if (c.side === "suffered" && c.arm === "spy" && c.exposed) {
      const r = get(c.targetId, c.targetName);
      r.grudge += 1;
      r.lastAttackTick = Math.max(r.lastAttackTick, c.tick);
    }
    if (c.side !== "suffered" && c.arm === "scout" && c.outcome === "report") {
      const r = get(c.targetId, c.targetName);
      if (c.tick >= r.lastScoutTick) {
        r.lastScoutTick = c.tick;
        r.lastScout = { op: c.opId, reliability: c.reliability ?? null, facts: c.facts ?? [], detail: c.detail };
      }
    }
  }

  ctx.db.set(ctx.bot.botId, "seenReports", [...seen].slice(-300));

  // Rude letters any bot can see without a model. An LLM judges the rest.
  for (const l of newestLetters(b)) {
    if (!l.isAgent && rudeWords(l.body)) {
      const line = countRudeness(ctx, l.fromId, l.fromName, l.id, l.tick, get);
      if (line) out.push(line);
    }
  }
  for (const r of touched.values()) {
    r.updatedTick = now;
    ctx.db.saveLedger(r);
  }

  // Forgiveness: quiet for long enough, and the count goes back to zero.
  const quiet = char.grudgeForgiveDays * DAY;
  for (const r of ctx.db.ledger(ctx.bot.botId)) {
    if (r.grudge > 0 && r.lastAttackTick >= 0 && now - r.lastAttackTick > quiet) {
      out.push(`forgave ${r.name} (${r.grudge} attacks, quiet ${char.grudgeForgiveDays} days)`);
      ctx.db.saveLedger({ ...r, grudge: 0, updatedTick: now });
    }
  }
  return out;
}

/** Grudge added for one rude letter. A placeholder the owner will tune. */
export const RUDE_GRUDGE = 1;
/** Letters already counted as rude, remembered per bot. */
const RUDE_KEPT = 300;

/**
 * Count one rude letter against its writer, once. Returns a line for the
 * session summary when it counted, or null. `get` lets readReports share its
 * unsaved rows; anywhere else the row is read and saved here.
 */
export function countRudeness(
  ctx: Ctx,
  playerId: string,
  name: string,
  letterId: string,
  letterTick: number,
  get?: (id: string, name: string) => LedgerRow,
): string | null {
  const counted = ctx.db.get<string[]>(ctx.bot.botId, "rudeLetters", []);
  if (counted.includes(letterId)) return null;
  ctx.db.set(ctx.bot.botId, "rudeLetters", [...counted, letterId].slice(-RUDE_KEPT));
  const r = get ? get(playerId, name) : row(ctx, playerId, name);
  r.grudge += RUDE_GRUDGE;
  r.lastAttackTick = Math.max(r.lastAttackTick, letterTick);
  if (!get) {
    r.updatedTick = tick(ctx.b);
    ctx.db.saveLedger(r);
  }
  return `${r.name} wrote rudely: grudge now ${r.grudge}`;
}

/** Keep the model's note on a ruler. */
export function noteOn(ctx: Ctx, playerId: string, name: string, note: string): void {
  const r = row(ctx, playerId, name);
  ctx.db.saveLedger({ ...r, note, updatedTick: tick(ctx.b) });
}

/** Rulers the bot holds a grudge against, worst first. */
export function grudges(ctx: Ctx): LedgerRow[] {
  return ctx.db.ledger(ctx.bot.botId).filter((r) => r.grudge > 0);
}

/** Those it will help others take revenge on. */
export const helpAgainst = (ctx: Ctx): LedgerRow[] => grudges(ctx).filter((r) => r.grudge > ctx.char.grudgeHelpAt);
/** Those it will go after itself. */
export const retaliateAgainst = (ctx: Ctx): LedgerRow[] => grudges(ctx).filter((r) => r.grudge > ctx.char.grudgeRetaliateAt);
