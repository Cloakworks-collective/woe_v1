// The single-writer World Service (todo.md §14.2 — "the real fix").
//
// One always-on Node process owns the whole world in memory and serializes
// EVERY mutation through an in-order queue — the classic MUD / browser-game
// model. Because all writes flow through one process one-at-a-time, the races
// the serverless blob suffered (last-write-wins, resurrected casualties) are
// gone by construction; §14.1's compare-and-swap is a belt-and-braces fallback
// for the serverless path, not needed here.
//
// The engine is reused verbatim: `applyOneCommand` is the same function the
// in-process path runs. Persistence is off the request path: the open age's
// world row in Postgres is saved every couple of seconds when dirty, and every
// command and tick between saves is appended to a log on disk with the seed
// and clock it ran with — so a hard crash replays them exactly
// (lib/server/determinism.ts).
//
// Admin actions and age changes still write the database the ordinary way:
// the app asks the service to HOLD (save, then pause the queue), commits, and
// RELEASES (the service reloads the open age's world from the database).
//
// Run:  pnpm world-service   (tsx worldService/main.ts)
// Env:  DATABASE_URL                the game's Postgres (required)
//       PORT / WORLD_SERVICE_PORT   listen port (default 4000)
//       WORLD_SERVICE_SECRET        shared secret the app must send (x-woe-secret)
//       WORLD_SERVICE_DATA_DIR      command log dir (default ./data/world-service)
//       WORLD_SNAPSHOT_MS           save cadence when dirty (default 2000)
//       WORLD_TICK_CHECK_MS         how often to apply due 10-min ticks (default 15000)
//       HEARTBEAT_PING_URL          healthchecks.io check, pinged after each tick check
// NOTE: do NOT set WORLD_SERVICE_URL in this process — that flag is for the app.

import http from "node:http";
import zlib from "node:zlib";
import fs from "node:fs";
import path from "node:path";
import { applyOneCommand, logsForCommand, type CommandResult } from "../lib/server/pipeline";
import { betweenAges, normalizeMeta, runDueTicks, tickHealth } from "../lib/server/world";
import { activeWorldId, afterSave, readWorldRow, writeWorldRow } from "../lib/server/store";
import { ageInPlay } from "../lib/server/ages";
import { removeGuestAccount } from "../lib/server/guestSweep";
import { deterministic, newSeed } from "../lib/server/determinism";
import { preloadLogs, settleOutbox, withPreloaded, type LogRow } from "../lib/server/logs";
import { deltaBody, deltaSize, diffSections, type Section } from "../lib/server/worldDelta";
import { writeSpectatorSnapshot } from "../lib/server/analytics";
import { rulesInPlay } from "../lib/server/ages";
import { normalizeClan, normalizePlayer } from "../lib/engine";
import type { World } from "../lib/server/store";

const PORT = Number(process.env.PORT || process.env.WORLD_SERVICE_PORT || 4000);
const SECRET = process.env.WORLD_SERVICE_SECRET || "";
const DATA_DIR = process.env.WORLD_SERVICE_DATA_DIR || path.join(process.cwd(), "data", "world-service");
const LOG = path.join(DATA_DIR, "commands.jsonl");
const SNAPSHOT_MS = Number(process.env.WORLD_SNAPSHOT_MS || 2000);
const TICK_CHECK_MS = Number(process.env.WORLD_TICK_CHECK_MS || 15000);

/** One logged change: a command, or a tick run by the service's own timer. */
interface LogEntry {
  seq: number;
  worldId: string;
  kind: "command" | "tick";
  playerId?: string;
  name?: string;
  args?: Record<string, unknown>;
  /** Wall clock it ran at (ms) and the seed of its dice. */
  at: number;
  seed: number;
}

let world: World;
/** The world row in play, or null between ages (nothing is saved then). */
let worldId: string | null = null;
let seq = 0; // monotonic count of applied (dirty) commands — the log/snapshot cursor
let dirtySinceSnapshot = false;
// Monotonic count of ANY world change — dirty commands AND ticks. `seq` alone
// cannot key a cache because ticks move the world without moving it.
let stateRev = 0;
let worldJson: { rev: number; body: string } | null = null;
// ── Delta sync (lib/server/worldDelta.ts) ──────────────────────────────────
// The world in sections, each tagged with the rev it last changed at, plus
// tombstones for what vanished. A reader at rev N gets only what moved since —
// a command's delta is a few KB against a multi-megabyte world. Rebuilt lazily
// on the first read after each change; the serialization work replaces (not
// adds to) the whole-world stringify those reads paid before.
const sections = new Map<string, Section>();
const tombstones = new Map<string, number>();
let sectionsRev = -1;

function ensureSections(): void {
  if (sectionsRev === stateRev) return;
  diffSections(sections, tombstones, world, stateRev);
  sectionsRev = stateRev;
}

/** A delta for a reader at `since` — or null when the full world is the
 *  smaller answer (a very stale reader after a tick that touched everyone). */
function deltaFor(since: number): string | null {
  ensureSections();
  if (deltaSize(sections, since) >= serializedWorld().length * 0.8) return null;
  return deltaBody(sections, tombstones, stateRev, since);
}

/** The serialized world, computed once per state change however many reads ask.
 *  Every page view of every player hits /world; stringifying a multi-megabyte
 *  doc per view was the service's whole CPU bill between commands. */
function serializedWorld(): string {
  if (!worldJson || worldJson.rev !== stateRev) {
    worldJson = { rev: stateRev, body: JSON.stringify(world) };
  }
  return worldJson.body;
}

const log = (m: string) => console.log(`[world-service] ${m}`);

// ── The queue: every mutation runs one-at-a-time, in arrival order ──────────
// Node is single-threaded and applyOneCommand is synchronous, so a task never
// interleaves with another mid-flight; the chain also guarantees ordering of
// the async HTTP handlers and makes snapshots/ticks atomic w.r.t. commands.
let chain: Promise<unknown> = Promise.resolve();
function enqueue<T>(task: () => T): Promise<T> {
  const run = chain.then(task, task);
  chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

// ── Persistence ─────────────────────────────────────────────────────────────

function appendLog(entry: LogEntry): void {
  fs.appendFileSync(LOG, JSON.stringify(entry) + "\n");
}

function readLog(): LogEntry[] {
  if (!fs.existsSync(LOG)) return [];
  return fs
    .readFileSync(LOG, "utf8")
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as LogEntry);
}

/** Save the world row (inside the queue, so no command lands mid-save), then
 *  drop the log lines the row now contains. */
async function saveNow(): Promise<void> {
  if (!worldId || !dirtySinceSnapshot) return;
  const savedSeq = seq;
  const body = JSON.stringify(world);
  dirtySinceSnapshot = false;
  try {
    await writeWorldRow(worldId, body, savedSeq);
  } catch (e) {
    dirtySinceSnapshot = true;
    throw e;
  }
  const rest = readLog().filter((e) => e.worldId !== worldId || e.seq > savedSeq);
  fs.writeFileSync(LOG, rest.map((e) => JSON.stringify(e)).join("\n") + (rest.length ? "\n" : ""));
}

/** Run one logged change exactly as it first ran. */
function replay(e: LogEntry): void {
  deterministic(e.seed, e.at, () => {
    if (e.kind === "tick") runDueTicks(world, new Date());
    else applyOneCommand(world, e.playerId!, e.name!, e.args ?? {});
  });
}

/**
 * Load the open age's world from the database and replay whatever the log
 * holds past the row's `seq` (a hard crash's tail). Between ages the world is
 * the empty stand-in and nothing is saved.
 */
async function loadFromDatabase(): Promise<void> {
  const age = await ageInPlay(async () => null);
  if (!age || age === "legacy") {
    worldId = null;
    world = betweenAges();
    seq = 0;
  } else {
    worldId = activeWorldId();
    const row = await readWorldRow(worldId);
    if (!row) throw new Error(`the open age's world row ${worldId} is missing`);
    world = row.world;
    seq = row.seq;
    let replayed = 0;
    for (const e of readLog()) {
      if (e.worldId !== worldId || e.seq <= seq) continue;
      replay(e);
      seq = e.seq;
      replayed++;
    }
    if (replayed) {
      log(`replayed ${replayed} logged change(s) past saved seq ${row.seq}`);
      dirtySinceSnapshot = true;
    }
  }
  for (const p of Object.values(world.players)) normalizePlayer(p);
  for (const c of Object.values(world.clans)) normalizeClan(c);
  normalizeMeta(world.meta);
  // Every reader's cached copy is now from another world: force full reads.
  stateRev += 1;
  sections.clear();
  tombstones.clear();
  sectionsRev = -1;
  ensureSections();
  await saveNow();
  log(`loaded ${worldId ?? "no age (between ages)"} at seq ${seq}, tick ${world.meta.tickNumber}, ${Object.keys(world.players).length} players`);
}

async function boot(): Promise<void> {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  await loadFromDatabase();
}

// ── Command application (queued) ────────────────────────────────────────────

function handleCommand(playerId: string, name: string, args: Record<string, unknown>, preloaded: LogRow[] = []): CommandResult {
  const at = Date.now();
  const seed = newSeed();
  const { result, dirty } = deterministic(seed, at, () =>
    withPreloaded(preloaded, () => applyOneCommand(world, playerId, name, args)),
  );
  if (dirty && worldId) {
    seq += 1;
    appendLog({ seq, worldId, kind: "command", playerId, name, args, at, seed });
    dirtySinceSnapshot = true;
    stateRev += 1;
  }
  return result;
}

// ── Hold and release (admin actions and age changes) ────────────────────────
// The app saves through the database for these. HOLD saves the world and
// parks the queue; RELEASE reloads from the database and lets it run again.
// A hold that is never released lets go by itself after HOLD_MAX_MS.

const HOLD_MAX_MS = 30_000;
let releaseHold: (() => void) | null = null;

function hold(): Promise<void> {
  return new Promise((saved, failed) => {
    enqueue(async () => {
      try {
        await saveNow();
      } catch (e) {
        failed(e);
        return;
      }
      await new Promise<void>((let_go) => {
        const timer = setTimeout(() => {
          log("hold not released in time — letting go");
          releaseHold = null;
          let_go();
        }, HOLD_MAX_MS);
        releaseHold = () => {
          clearTimeout(timer);
          releaseHold = null;
          let_go();
        };
        saved();
      });
      // Whatever the app committed while we waited, read it back.
      await loadFromDatabase();
    });
  });
}

// ── HTTP ─────────────────────────────────────────────────────────────────────

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c as Buffer));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function send(
  res: http.ServerResponse,
  status: number,
  body: unknown,
  opts: { gzip?: boolean; etag?: string; delta?: boolean } = {},
): void {
  const json = typeof body === "string" ? body : JSON.stringify(body);
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (opts.etag) headers.etag = opts.etag;
  if (opts.delta) headers["x-woe-delta"] = "1";
  // The world is megabytes of very repetitive JSON — names, keys, zeroes — and
  // compresses roughly tenfold. At hundreds of players the raw transfer is the
  // service's whole bandwidth bill, so this is not polish; it is most of the
  // scale headroom. Node's fetch on the other side decompresses transparently.
  if (opts.gzip && json.length > 1024) {
    headers["content-encoding"] = "gzip";
    res.writeHead(status, headers);
    res.end(zlib.gzipSync(json));
    return;
  }
  res.writeHead(status, headers);
  res.end(json);
}

const wantsGzip = (req: http.IncomingMessage): boolean =>
  /\bgzip\b/.test(String(req.headers["accept-encoding"] ?? ""));

const server = http.createServer((req, res) => {
  const url = (req.url || "").split("?")[0];

  // Health is open (platform probes); everything else needs the shared secret.
  if (req.method === "GET" && url === "/health") {
    return send(res, 200, { ok: true, worldId, tick: world.meta.tickNumber, seq, players: Object.keys(world.players).length });
  }
  if (SECRET && req.headers["x-woe-secret"] !== SECRET) {
    return send(res, 401, { ok: false, message: "unauthorized" });
  }

  if (req.method === "GET" && url === "/world") {
    // Three answers, cheapest first. UNCHANGED → an empty 304. CHANGED A
    // LITTLE (the usual case — a reader that saw rev N asks with ?since=N) →
    // a delta of just the sections that moved, a few KB against a
    // multi-megabyte world. CHANGED A LOT, or a reader with no copy → the
    // full world. All three through the queue, so no read observes a world
    // mid-command.
    // Number(null) is 0 — so a bare /world with no ?since= must NOT fall into
    // the delta branch, or every old client gets a delta it never asked for.
    const sinceRaw = new URL(req.url || "", "http://x").searchParams.get("since");
    const since = sinceRaw === null ? NaN : Number(sinceRaw);
    enqueue(() => {
      const etag = `"rev-${stateRev}"`;
      if (req.headers["if-none-match"] === etag) return { etag, body: null as string | null, delta: false };
      if (Number.isFinite(since) && since >= 0 && since < stateRev) {
        const d = deltaFor(since);
        if (d !== null) return { etag, body: d, delta: true };
      }
      return { etag, body: serializedWorld(), delta: false };
    }).then(({ etag, body, delta }) => {
      if (body === null) {
        res.writeHead(304, { etag });
        res.end();
        return;
      }
      send(res, 200, body, { gzip: wantsGzip(req), etag, delta });
    });
    return;
  }

  if (req.method === "POST" && url === "/hold") {
    if (releaseHold) return send(res, 409, { ok: false, message: "already held" });
    hold()
      .then(() => send(res, 200, { ok: true }))
      .catch((e) => send(res, 500, { ok: false, message: String(e?.message ?? e) }));
    return;
  }

  if (req.method === "POST" && url === "/release") {
    const let_go = releaseHold;
    if (!let_go) return send(res, 200, { ok: true, held: false });
    let_go();
    // Answer once the reload has run, so the admin's next page sees it.
    enqueue(() => undefined).then(() => send(res, 200, { ok: true, worldId }));
    return;
  }

  if (req.method === "POST" && url === "/command") {
    readBody(req)
      .then(async (raw) => {
        const { playerId, name, args, since } = JSON.parse(raw || "{}") as {
          playerId?: string;
          name?: string;
          args?: Record<string, unknown>;
          since?: number;
        };
        if (!playerId || !name) throw new Error("playerId and name are required");
        // The fresh world rides back WITH the result. The commanding request
        // was about to turn around and fetch /world anyway — every command is
        // followed by a page render — so this halves the round trips and,
        // more to the point, halves the number of times the whole world is
        // serialized per click. Serialized inside the queue so no command can
        // land between the apply and the snapshot.
        // The result rides beside the CACHED world serialization — spliced by
        // hand so a command pays for one world stringify at most (its own
        // state change), and the reads that follow pay none.
        // What the command reads from the log table, fetched before it queues.
        const preloaded = await preloadLogs(activeWorldId(), logsForCommand(playerId, name, args ?? {}));
        return enqueue(() => {
          const result = handleCommand(playerId, name, args ?? {}, preloaded);
          // A client that told us the rev it holds gets the post-command DELTA
          // beside its result — the ordinary case is one or two players'
          // worth of bytes. Anyone else gets the full world, as before.
          const d = typeof since === "number" && since >= 0 && since <= stateRev ? deltaFor(since) : null;
          const body = d !== null
            ? `{"result":${JSON.stringify(result)},"delta":${d}}`
            : `{"result":${JSON.stringify(result)},"world":${serializedWorld()},"rev":${stateRev}}`;
          return { body };
        });
      })
      // Log entries BEFORE the response goes out: an attack command's redirect
      // lands on the battle page milliseconds later, and the report must
      // already be in the log table by then. The service never calls
      // saveWorld (it snapshots to disk), so this is the only flush it has.
      // It is the only writer, so what it has copied leaves the outbox at once.
      .then(async ({ body }) => {
        await afterSave(world);
        await settleOutbox(world, activeWorldId());
        send(res, 200, body, { gzip: wantsGzip(req) });
      })
      .catch((err) => send(res, 500, { ok: false, message: String(err?.message ?? err) }));
    return;
  }

  send(res, 404, { ok: false, message: "not found" });
});

// ── Background loops (queued so they never race a command) ──────────────────

setInterval(() => {
  enqueue(() => saveNow().catch((e) => log(`save failed: ${e?.message ?? e}`)));
}, SNAPSHOT_MS).unref();

// The age's rules (spec/ages.md): re-read every minute, so an amendment made
// in the admin console reaches the single writer. A read failure keeps
// whatever is in force.
const refreshRules = () =>
  rulesInPlay().catch((e) => log(`rules refresh failed: ${e?.message ?? e}`));
setInterval(() => void refreshRules(), 60_000).unref();

/**
 * Tell healthchecks.io the clock is healthy (GET the URL) or not (`/fail`).
 * Best-effort: a monitoring outage must never fail the tick.
 */
async function pingHeartbeat(ok: boolean, detail: string): Promise<void> {
  const base = process.env.HEARTBEAT_PING_URL;
  if (!base) return;
  try {
    await fetch(ok ? base : `${base.replace(/\/$/, "")}/fail`, {
      method: "POST",
      body: detail,
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    /* see above */
  }
}

/** Remove the sign-ins of guests whose kingdoms the tick deleted. */
async function sweepGuests(): Promise<void> {
  const pending = [...(world.meta.expiredGuestAccounts ?? [])];
  if (!pending.length) return;
  const done: string[] = [];
  for (const id of pending) {
    try {
      await removeGuestAccount(id);
      done.push(id);
    } catch (e) {
      log(`guest sweep ${id}: ${(e as Error).message}`);
    }
  }
  if (!done.length) return;
  await enqueue(() => {
    const left = (world.meta.expiredGuestAccounts ?? []).filter((id) => !done.includes(id));
    world.meta.expiredGuestAccounts = left.length ? left : undefined;
    dirtySinceSnapshot = true;
    stateRev += 1;
  });
}

setInterval(() => {
  enqueue(() => {
    if (!worldId) return;
    const before = world.meta.tickNumber;
    const at = Date.now();
    const seed = newSeed();
    deterministic(seed, at, () => runDueTicks(world, new Date())); // every due 10-min tick
    if (world.meta.tickNumber !== before) {
      seq += 1;
      appendLog({ seq, worldId, kind: "tick", at, seed });
      dirtySinceSnapshot = true;
      stateRev += 1;
      // The durable spectator snapshot. Fire-and-forget: it captures the world
      // synchronously before any await, so a later command cannot leak in.
      writeSpectatorSnapshot(world).catch((e) => log(`spectator snapshot failed: ${e?.message ?? e}`));
      void sweepGuests();
    }
    const h = tickHealth(world);
    void pingHeartbeat(h.lastRunOk && h.behind <= 1, `${h.behind} ticks behind`);
  });
}, TICK_CHECK_MS).unref();

// Save on graceful shutdown so a clean stop loses nothing.
let shuttingDown = false;
for (const sig of ["SIGTERM", "SIGINT"] as const) {
  process.on(sig, () => {
    if (shuttingDown) return;
    shuttingDown = true;
    log(`${sig} — saving before exit`);
    releaseHold?.();
    enqueue(() => saveNow())
      .catch((e) => log(`final save failed: ${e?.message ?? e}`))
      .finally(() => process.exit(0));
  });
}

boot()
  .then(() => {
    server.listen(PORT, () => log(`listening on :${PORT}`));
  })
  .catch((e) => {
    console.error(`[world-service] boot failed: ${e?.message ?? e}`);
    process.exit(1);
  });
