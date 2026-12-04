// THE ADMIN API — how the owner looks at the bots and changes them
// (spec/ai_bots.md, "Hosting": "an admin view lists each bot's kind, model,
// last session and spend"; "Character": "the admin page in the game edits it
// through the bot server").
//
// Plain node:http, JSON in and out, every route behind one shared secret sent
// as `Authorization: Bearer <BOT_ADMIN_SECRET>`. The game's admin console is
// the only intended caller (lib/server/botServer.ts).
//
//   GET    /health                 { ok, bots, due, lastLoopAt }
//   GET    /bots                   every bot, with its latest session
//   GET    /bots/:id               one bot in full
//   PUT    /bots/:id/character     a partial Character; clamped by editCharacter
//   PUT    /bots/:id/kind          { kind: "playbook" | "guide" }
//   POST   /bots/:id/login         make it due now
//   POST   /bots/:id/retire        retire it in the game and stop running it
//   GET    /lessons                the shared lessons
//   DELETE /lessons/:id            strike one shared lesson
//
// A bot's agent key never leaves this process: no route returns it.

import { createHash, timingSafeEqual } from "node:crypto";
import http from "node:http";
import { editCharacter } from "./character";
import type { LessonRow, SessionRow, Store } from "./db";
import { GameDown, type GameClient } from "./game/client";
import type { Appointment, BotKind, BotRow, Character, Temper } from "./types";

/** The UTC day the spend table is keyed by (the same key the brains write under). */
const utcDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** The largest request body accepted. A character is a few hundred bytes. */
const MAX_BODY = 64 * 1024;

export interface AdminDeps {
  db: Store;
  game: GameClient;
  secret: string;
  now(): number;
  /** When the scheduler last looked for due bots, or null if it has not yet. */
  lastLoopAt(): number | null;
  /**
   * Resolves once no session is running for this bot. A session holds the
   * bot's whole row in memory and writes it back when it ends, so an edit made
   * mid-session would be overwritten; every write here waits for the session
   * first. Absent (tests, tools) = nothing is ever running.
   */
  idle?(botId: string): Promise<void>;
}

export interface BotSummary {
  botId: string;
  name: string;
  race: string;
  kind: BotKind;
  temper: Temper;
  spokenFor: string | null;
  founder: boolean;
  playerId: string | null;
  nextLoginMs: number;
  lastTick: number;
  retired: boolean;
  latest: { tick: number; atMs: number; brain: string; summary: string } | null;
}

export interface BotDetail extends BotSummary {
  character: Character;
  sessions: SessionRow[];
  digests: { fromTick: number; toTick: number; text: string }[];
  lessons: LessonRow[];
  /** Only the rulers this bot holds something against. */
  grudges: { playerId: string; name: string; note: string; grudge: number; lastAttackTick: number; myAttacks: number }[];
  appointments: Appointment[];
  spendToday: { day: string; tokensIn: number; tokensOut: number; calls: number };
}

export interface Health {
  ok: true;
  bots: number;
  due: number;
  lastLoopAt: number | null;
}

function summaryOf(db: Store, bot: BotRow): BotSummary {
  const s = db.sessions(bot.botId, 1)[0];
  return {
    botId: bot.botId,
    name: bot.name,
    race: bot.race,
    kind: bot.kind,
    temper: bot.character.temper,
    spokenFor: bot.spokenFor,
    founder: bot.founder,
    playerId: bot.playerId,
    nextLoginMs: bot.nextLoginMs,
    lastTick: bot.lastTick,
    retired: bot.retired,
    latest: s ? { tick: s.tick, atMs: s.atMs, brain: s.brain, summary: s.summary } : null,
  };
}

function detailOf(db: Store, bot: BotRow, nowMs: number): BotDetail {
  const day = utcDay(nowMs);
  return {
    ...summaryOf(db, bot),
    character: bot.character,
    sessions: db.sessions(bot.botId, 8),
    digests: db.digests(bot.botId),
    lessons: db.lessons(bot.botId),
    grudges: db
      .ledger(bot.botId)
      .filter((r) => r.grudge > 0)
      .map((r) => ({
        playerId: r.playerId,
        name: r.name,
        note: r.note,
        grudge: r.grudge,
        lastAttackTick: r.lastAttackTick,
        myAttacks: r.myAttacks,
      })),
    appointments: db.appointments(bot.botId),
    spendToday: { day, ...db.spendOn(day, bot.botId) },
  };
}

/** Compare two secrets without leaking, by timing, how much of one matched. */
function sameSecret(given: string, want: string): boolean {
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(want).digest();
  return timingSafeEqual(a, b);
}

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function readJson(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) throw new HttpError(413, "body too large");
    chunks.push(chunk as Buffer);
  }
  if (size === 0) return {};
  let body: unknown;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "body is not JSON");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "body must be a JSON object");
  return body as Record<string, unknown>;
}

/** One request, answered. Returns the status and the JSON to send. */
async function route(deps: AdminDeps, req: http.IncomingMessage): Promise<{ status: number; body: unknown }> {
  const { db } = deps;
  const auth = req.headers.authorization ?? "";
  const given = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!given || !sameSecret(given, deps.secret)) throw new HttpError(401, "the admin secret is required");

  const method = req.method ?? "GET";
  const parts = new URL(req.url ?? "/", "http://x").pathname.split("/").filter(Boolean).map(decodeURIComponent);
  const ok = (body: unknown) => ({ status: 200, body });
  const idle = async (botId: string) => {
    await deps.idle?.(botId);
  };
  /** The bot named in the path, read fresh, or a 404. */
  const botOr404 = (id: string): BotRow => {
    const bot = db.bot(id);
    if (!bot) throw new HttpError(404, "no such bot");
    return bot;
  };

  if (method === "GET" && parts.length === 1 && parts[0] === "health") {
    const nowMs = deps.now();
    const health: Health = { ok: true, bots: db.bots().filter((b) => !b.retired).length, due: db.dueBots(nowMs).length, lastLoopAt: deps.lastLoopAt() };
    return ok(health);
  }

  if (parts[0] === "bots") {
    if (method === "GET" && parts.length === 1) return ok({ bots: db.bots().map((b) => summaryOf(db, b)) });
    const id = parts[1] ?? "";
    if (method === "GET" && parts.length === 2) return ok(detailOf(db, botOr404(id), deps.now()));

    if (method === "PUT" && parts.length === 3 && parts[2] === "character") {
      botOr404(id);
      const patch = (await readJson(req)) as Partial<Character>;
      await idle(id);
      const bot = botOr404(id); // read again: the session that just ended has saved its own copy
      bot.character = editCharacter(bot.character, patch);
      db.saveBot(bot);
      return ok(detailOf(db, bot, deps.now()));
    }

    if (method === "PUT" && parts.length === 3 && parts[2] === "kind") {
      botOr404(id);
      const kind = (await readJson(req)).kind;
      if (kind !== "playbook" && kind !== "guide") throw new HttpError(400, 'kind must be "playbook" or "guide"');
      await idle(id);
      const bot = botOr404(id);
      bot.kind = kind;
      db.saveBot(bot);
      return ok(detailOf(db, bot, deps.now()));
    }

    if (method === "POST" && parts.length === 3 && parts[2] === "login") {
      if (botOr404(id).retired) throw new HttpError(409, "that bot is retired");
      await idle(id);
      const bot = botOr404(id);
      bot.nextLoginMs = deps.now();
      db.saveBot(bot);
      return ok(detailOf(db, bot, deps.now()));
    }

    if (method === "POST" && parts.length === 3 && parts[2] === "retire") {
      botOr404(id);
      let gameRetired: boolean;
      try {
        // False means the game knows no such bot under this operator: its
        // empire is already gone, so there is nothing left there to retire.
        gameRetired = await deps.game.retire(id);
      } catch (e) {
        if (e instanceof GameDown) throw new HttpError(502, `the game did not answer: ${e.message}`);
        throw e;
      }
      await idle(id);
      const bot = botOr404(id);
      bot.retired = true;
      db.saveBot(bot);
      return ok({ ...detailOf(db, bot, deps.now()), gameRetired });
    }
  }

  if (parts[0] === "lessons") {
    if (method === "GET" && parts.length === 1) return ok({ lessons: db.lessons(null) });
    if (method === "DELETE" && parts.length === 2) {
      const lessonId = Number(parts[1]);
      // Only the shared pool is edited here; a bot's own lessons are its own.
      if (!db.lessons(null).some((l) => l.id === lessonId)) throw new HttpError(404, "no such shared lesson");
      db.deleteLesson(lessonId);
      return ok({ ok: true });
    }
  }

  throw new HttpError(404, "no such route");
}

/** The request handler on its own, for mounting on any node:http server. */
export function adminHandler(deps: AdminDeps): http.RequestListener {
  return (req, res) => {
    route(deps, req)
      .catch((e: unknown) => {
        if (e instanceof HttpError) return { status: e.status, body: { error: e.message } };
        // Never echo an unexpected error's text to the caller; log it here.
        console.error("[bots:admin] request failed:", (e as Error).message);
        return { status: 500, body: { error: "internal error" } };
      })
      .then(({ status, body }) => {
        res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
        res.end(JSON.stringify(body));
      });
  };
}

/** Start listening. Port 0 asks the system for a free port (tests). */
export function startAdmin(deps: AdminDeps, port: number, host = "127.0.0.1"): Promise<http.Server> {
  if (!deps.secret) throw new Error("the admin API will not start without BOT_ADMIN_SECRET");
  const server = http.createServer(adminHandler(deps));
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => resolve(server));
  });
}
