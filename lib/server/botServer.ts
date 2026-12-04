// The game's line to the bot server (spec/ai_bots.md, "Hosting" and
// "Character": "the admin page in the game edits it through the bot server").
//
// The bot server is a separate service with its own database; the game holds
// none of what makes a bot THIS bot. The admin console reads and edits that
// through the bot server's admin API (bots/admin.ts), with a shared secret.
//
//   BOT_SERVER_URL     where the bot server's admin API listens
//   BOT_ADMIN_SECRET   the same secret the bot server was started with
//
// Every function here answers null (or false) when those are not set or the
// bot server cannot be reached, so the console degrades to "not connected"
// rather than to an error page. Server-side only: the secret never reaches a
// browser.

import type { BotDetail, BotSummary, Health } from "@/bots/admin";
import type { LessonRow } from "@/bots/db";
import type { BotKind, Character } from "@/bots/types";

export type { BotDetail, BotSummary, Health, LessonRow };

/** How long the console waits for the bot server before calling it unreachable. */
const TIMEOUT_MS = 5_000;
/** Writes may wait for the bot's running session to finish first. */
const WRITE_TIMEOUT_MS = 60_000;

export function botServerConfigured(): boolean {
  return Boolean(process.env.BOT_SERVER_URL && process.env.BOT_ADMIN_SECRET);
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T | null> {
  const base = process.env.BOT_SERVER_URL;
  const secret = process.env.BOT_ADMIN_SECRET;
  if (!base || !secret) return null;
  try {
    const res = await fetch(`${base.replace(/\/+$/, "")}${path}`, {
      method,
      headers: { authorization: `Bearer ${secret}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(method === "GET" ? TIMEOUT_MS : WRITE_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

const at = (botId: string, rest = ""): string => `/bots/${encodeURIComponent(botId)}${rest}`;

/** Null = not configured, or the bot server did not answer. */
export function botServerHealth(): Promise<Health | null> {
  return call<Health>("GET", "/health");
}

export async function listBots(): Promise<BotSummary[] | null> {
  return (await call<{ bots: BotSummary[] }>("GET", "/bots"))?.bots ?? null;
}

export function getBot(botId: string): Promise<BotDetail | null> {
  return call<BotDetail>("GET", at(botId));
}

/** The bot server clamps every field; what comes back is what was stored. */
export function setBotCharacter(botId: string, patch: Partial<Character>): Promise<BotDetail | null> {
  return call<BotDetail>("PUT", at(botId, "/character"), patch);
}

export function setBotKind(botId: string, kind: BotKind): Promise<BotDetail | null> {
  return call<BotDetail>("PUT", at(botId, "/kind"), { kind });
}

export function loginBotNow(botId: string): Promise<BotDetail | null> {
  return call<BotDetail>("POST", at(botId, "/login"));
}

export function retireBot(botId: string): Promise<BotDetail | null> {
  return call<BotDetail>("POST", at(botId, "/retire"));
}

export async function sharedLessons(): Promise<LessonRow[]> {
  return (await call<{ lessons: LessonRow[] }>("GET", "/lessons"))?.lessons ?? [];
}

export async function deleteSharedLesson(id: number): Promise<boolean> {
  return (await call<{ ok: boolean }>("DELETE", `/lessons/${id}`))?.ok === true;
}
