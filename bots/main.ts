// THE BOT SERVER (spec/ai_bots.md, "Hosting").
//
// One always-on process. It holds the scheduler, the OpenRouter key, each
// bot's agent key and the bot database, and it reaches the game only through
// the game's public API.
//
//   on start        open the database, found whatever the admin's plan is missing
//   every 30 s      run a session for every bot whose next login has come,
//                   a few at a time, never two for one bot
//   every 10 min    look at the plan again, so a new era or a raised plan is
//                   picked up without a restart
//   on SIGTERM      let the running sessions finish, then close the database
//
// Run:  pnpm bots        (tsx bots/main.ts)
// Env:  see bots/config.ts, and the table in bots/README.md.

import fs from "node:fs";
import type http from "node:http";
import path from "node:path";
import { startAdmin } from "./admin";
import { makeBrains, type Brains } from "./brains";
import { ConfigError, brainsOf, describeConfig, loadConfig, type Config } from "./config";
import { Store } from "./db";
import { BACKUP_EVERY_MS, backupEnabled, restoreMemory, saveMemory } from "./memoryBackup";
import { foundMissing } from "./founder";
import { GameDown, HttpGame, type GameClient } from "./game/client";
import { ShadowGame } from "./game/shadow";
import { retryAt } from "./scheduler";
import { runSession, type SessionReport } from "./session";
import type { BotRow } from "./types";

/** How often the scheduler looks for due bots. */
export const LOOP_MS = 30_000;
/** How often the plan is compared with what stands. */
export const FOUND_MS = 10 * 60_000;
/** How soon founding is tried again after the game could not be reached. */
const FOUND_RETRY_MS = 60_000;

export interface Runtime {
  db: Store;
  /** What sessions play through: the real game, or the shadow over it. */
  game: GameClient;
  brains: Brains;
  concurrency: number;
  now(): number;
  log(line: string): void;
  /** Bots with a session running, each with the promise that ends when it does. */
  running: Map<string, Promise<void>>;
  lastLoopAt: number | null;
}

export function makeRuntime(parts: Pick<Runtime, "db" | "game" | "brains" | "concurrency"> & Partial<Pick<Runtime, "now" | "log">>): Runtime {
  return {
    now: Date.now,
    log: (line) => console.log(line),
    ...parts,
    running: new Map(),
    lastLoopAt: null,
  };
}

export interface SessionLine {
  botId: string;
  name: string;
  /** Null when the session threw. */
  report: SessionReport | null;
  line: string;
}

/** One line for the log: who, in what mode, on which brain, how much, and how it began. */
function lineFor(rt: Runtime, bot: BotRow, report: SessionReport, startedAt: number): string {
  // The mode is not in the report; the session row just written carries it.
  const row = rt.db.sessions(bot.botId, 1)[0];
  const mode = row && row.atMs >= Math.floor(startedAt) ? row.mode : "-";
  const notes = report.notes.slice(0, 2).join("; ").slice(0, 160);
  const end = report.end === "done" ? "" : ` [${report.end}]`;
  return `${bot.name} · ${mode} · ${report.brain} · ${report.actions} actions${end}${notes ? ` · ${notes}` : ""}`;
}

/** Run one bot's session. Never throws: a session that does is logged and put off. */
async function runOne(rt: Runtime, bot: BotRow): Promise<SessionLine> {
  const startedAt = rt.now();
  try {
    const report = await runSession({ game: rt.game, db: rt.db, brainFor: rt.brains.brainFor, summarise: rt.brains.summarise, now: rt.now }, bot);
    const line = lineFor(rt, bot, report, startedAt);
    rt.log(line);
    return { botId: bot.botId, name: bot.name, report, line };
  } catch (e) {
    // A bug in a playbook or a brain must cost one bot one login, not the
    // service. Put the bot off like a game outage, or it would be due again
    // in thirty seconds and fail the same way all night.
    const line = `${bot.name} · session threw: ${(e as Error).message?.slice(0, 200) ?? String(e)}`;
    rt.log(line);
    try {
      const fresh = rt.db.bot(bot.botId);
      if (fresh && fresh.nextLoginMs <= rt.now()) {
        fresh.nextLoginMs = retryAt(rt.now(), Math.random);
        rt.db.saveBot(fresh);
      }
    } catch (e2) {
      rt.log(`${bot.name} · could not be put off: ${(e2 as Error).message}`);
    }
    return { botId: bot.botId, name: bot.name, report: null, line };
  }
}

/**
 * THE LOOP BODY. Take the bots that are due and run their sessions, with at
 * most `rt.concurrency` running at once across every call, and never two for
 * the same bot. Resolves when the sessions this call started have ended.
 *
 * It is safe to call again while an earlier call is still running — the timer
 * does exactly that when a slow session outlives the thirty seconds. The later
 * call takes only the slots that are free and skips any bot already playing.
 */
export async function loopOnce(rt: Runtime): Promise<SessionLine[]> {
  rt.lastLoopAt = rt.now();
  const queue = rt.db.dueBots(rt.now()).filter((b) => !rt.running.has(b.botId));
  const slots = Math.max(0, Math.min(rt.concurrency - rt.running.size, queue.length));
  const lines: SessionLine[] = [];

  const worker = async (): Promise<void> => {
    for (;;) {
      const next = queue.shift();
      if (!next) return;
      // Everything from here to `running.set` is synchronous, so two workers
      // (or two calls) can never both pass this check for the same bot.
      if (rt.running.has(next.botId)) continue;
      // Read it again: it has waited in the queue, and the admin may have
      // retired it, changed its character, or another call may have played it.
      const bot = rt.db.bot(next.botId);
      if (!bot || bot.retired || !bot.playerId || bot.nextLoginMs > rt.now()) continue;
      const session = runOne(rt, bot);
      const done = session.then(() => undefined);
      rt.running.set(bot.botId, done);
      try {
        lines.push(await session);
      } finally {
        rt.running.delete(bot.botId);
      }
    }
  };
  // Claim every slot before the first await, so an overlapping call sees them taken.
  const workers: Promise<void>[] = [];
  for (let i = 0; i < slots; i++) workers.push(worker());
  await Promise.all(workers);
  return lines;
}

/** Resolves once no session is running for this bot. */
export async function idle(rt: Runtime, botId: string): Promise<void> {
  for (let p = rt.running.get(botId); p; p = rt.running.get(botId)) await p;
}

/** Resolves once nothing is running at all. */
export async function drain(rt: Runtime): Promise<void> {
  while (rt.running.size) await Promise.all([...rt.running.values()]);
}

// ── The service ─────────────────────────────────────────────────────────────

async function serve(): Promise<void> {
  const log = (line: string) => console.log(`[bots] ${new Date().toISOString()} ${line}`);
  let cfg: Config;
  try {
    cfg = loadConfig();
  } catch (e) {
    if (!(e instanceof ConfigError)) throw e;
    console.error(`[bots] ${e.message}`);
    process.exit(1);
  }
  log(`starting: ${JSON.stringify(describeConfig(cfg))}`);

  if (cfg.dbPath !== ":memory:") fs.mkdirSync(path.dirname(path.resolve(cfg.dbPath)), { recursive: true });
  await restoreMemory(cfg.dbPath, log);
  const db = new Store(cfg.dbPath);
  const backup = async (why: string) => {
    try {
      const bytes = await saveMemory(db, cfg.dbPath);
      if (bytes && why !== "timer") log(`bot memory saved to Postgres (${bytes} bytes, ${why})`);
    } catch (e) {
      log(`bot memory backup failed: ${(e as Error).message}`);
    }
  };
  const backupTimer = backupEnabled(cfg.dbPath) ? setInterval(() => void backup("timer"), BACKUP_EVERY_MS) : null;
  const real = new HttpGame(cfg.gameUrl, cfg.operatorKey);
  // Founding and retiring always go to the real game; only what a session
  // sends is held back in shadow mode.
  const game: GameClient = cfg.shadow ? new ShadowGame(real, log) : real;
  if (cfg.shadow) log("SHADOW MODE: sessions run, but no command is sent");
  const brains = makeBrains(brainsOf(cfg), db, Date.now);
  const rt = makeRuntime({ db, game, brains, concurrency: cfg.concurrency, log });

  let stopping = false;
  let nextFoundAt = 0;
  const found = async (): Promise<void> => {
    try {
      const r = await foundMissing(real, db, { guideShare: cfg.guideShare, rng: Math.random, now: Date.now });
      nextFoundAt = Date.now() + FOUND_MS;
      if (r.founded || r.refounded || r.failed.length) {
        log(`founding: ${r.founded} new, ${r.refounded} founded again, ${r.failed.length} failed`);
        for (const f of r.failed.slice(0, 10)) log(`  could not found ${f}`);
      } else {
        log(`founding: nothing missing (${db.bots().filter((b) => !b.retired).length} bots)`);
      }
    } catch (e) {
      nextFoundAt = Date.now() + FOUND_RETRY_MS;
      log(`founding put off: ${e instanceof GameDown ? e.message : `error: ${(e as Error).message}`}`);
    }
  };

  let admin: http.Server | null = null;
  if (cfg.adminSecret) {
    admin = await startAdmin(
      { db, game: real, secret: cfg.adminSecret, now: Date.now, lastLoopAt: () => rt.lastLoopAt, idle: (id) => idle(rt, id) },
      cfg.adminPort,
      cfg.adminHost,
    );
    log(`admin API on ${cfg.adminHost}:${cfg.adminPort}`);
  } else {
    log("admin API off: set BOT_ADMIN_SECRET to start it");
  }

  // A sleep the shutdown can cut short.
  let wake: (() => void) | null = null;
  const sleep = (ms: number) =>
    new Promise<void>((resolve) => {
      const t = setTimeout(resolve, ms);
      wake = () => {
        clearTimeout(t);
        resolve();
      };
    });

  const stop = (signal: string) => {
    if (stopping) return;
    stopping = true;
    log(`${signal}: finishing ${rt.running.size} running session(s), then stopping`);
    wake?.();
  };
  process.on("SIGINT", () => stop("SIGINT"));
  process.on("SIGTERM", () => stop("SIGTERM"));

  await found();
  while (!stopping) {
    if (Date.now() >= nextFoundAt) await found();
    if (stopping) break;
    // Not awaited: a slow session must not hold up the bots due after it.
    // `loopOnce` keeps its own count of what is running.
    void loopOnce(rt).catch((e) => log(`loop failed: ${(e as Error).message}`));
    await sleep(LOOP_MS);
  }

  await drain(rt);
  if (admin) await new Promise<void>((resolve) => admin!.close(() => resolve()));
  if (backupTimer) clearInterval(backupTimer);
  await backup("shutdown");
  db.close();
  log("stopped");
}

// Started only when run directly (`tsx bots/main.ts`), so a test can import
// `loopOnce` without starting the service.
if (/bots[\\/]main\.[cm]?[tj]s$/.test(process.argv[1] ?? "")) {
  serve().catch((e) => {
    console.error("[bots] fatal:", (e as Error).message);
    process.exit(1);
  });
}
