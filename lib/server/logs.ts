// The world's logs, kept OUT of the world row.
//
// The world row holds game state: what every rule reads. History — spy and
// scout reports, battles, notices, the chronicle, letters and clan chat — is
// read by pages, the API and the bots, and by no rule. It lives in its own
// table (`world_logs`, one row per entry), so a raid no longer rewrites every
// letter ever sent.
//
// THE OUTBOX. A command files its entries into `world.outbox`, inside the same
// compare-and-swap write as the state change they describe. So:
//   · a losing attempt's entries vanish with it — no report of a raid that
//     was rolled again and came out differently;
//   · a winning attempt's entries are saved with its state — nothing is lost
//     if the process dies before they reach the table.
// After a successful save they are copied to the table (an upsert by id, so a
// second copy is harmless), and the next write drops them from the outbox.
// Readers merge the table with the outbox, so a ruler sees their own report at
// once. See spec/architecture.md, "Logs and the outbox".
//
// Three backends behind one interface: Supabase (`world_logs`), a JSON file
// per world in local development, and memory for tests and the sandbox.

import fs from "node:fs";
import path from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";

export type LogKind = "covert" | "inbox" | "battle" | "battle_full" | "chronicle" | "message";

export interface LogRow<T = unknown> {
  /** `${kind}:${the entry's own id}` — unique within a world. */
  id: string;
  kind: LogKind;
  /** What the entry is found by: a player id, a channel, both sides of a battle. */
  keys: string[];
  tick: number;
  /** Filing order within the world, from `world.meta.logSeq`. */
  n: number;
  at: string;
  doc: T;
}

export interface LogQuery {
  kind: LogKind;
  /** Rows carrying this key. */
  key?: string;
  /** Rows carrying ANY of these keys. */
  anyKey?: string[];
  /** Rows at or after this tick. */
  sinceTick?: number;
  /** Rows with these entry ids (without the kind prefix). */
  ids?: string[];
  /** Newest first, at most this many. */
  limit?: number;
  /** A battle's LIGHT view: the heavy limbs (LIGHT_DROPS) left behind — in
   *  the database where it can (the `world_logs_light` view), so a list never
   *  carries the prose log and muster rolls over the wire. */
  light?: boolean;
}

/** What a light battle leaves out: the prose log, the step record and the
 *  muster rolls (kilobytes each), and `after`, which is for the two
 *  commanders only and must never reach a list the whole world reads. The
 *  `world_logs_light` view (0010_world_logs_light.sql) drops the same four. */
export const LIGHT_DROPS = ["log", "forces", "after", "steps"] as const;

function lighten(r: LogRow): LogRow {
  const doc = { ...(r.doc as Record<string, unknown>) };
  for (const k of LIGHT_DROPS) delete doc[k];
  doc.log = []; // readers expect the array, empty
  return { ...r, doc };
}

/** The part of a world this file touches. Kept structural so `store.ts` can
 *  import us without a cycle. */
export interface HasOutbox {
  outbox?: LogRow[];
  meta: { tickNumber: number; logSeq?: number };
}

const rowId = (kind: LogKind, id: string) => `${kind}:${id}`;
export const entryId = (row: LogRow) => row.id.slice(row.kind.length + 1);

// ── Filing ─────────────────────────────────────────────────────────────────

/** File one entry into the world's outbox. Pure: it changes only `world`. */
export function fileLog<T>(world: HasOutbox, kind: LogKind, id: string | null, keys: string[], doc: T, tick = world.meta.tickNumber): void {
  const n = (world.meta.logSeq = (world.meta.logSeq ?? 0) + 1);
  // An entry with no id of its own is named by its filing number. Never a
  // random id: the sandbox draws its ids from the seed, and an extra draw
  // here would shift every roll after it.
  (world.outbox ??= []).push({ id: rowId(kind, id ?? `n${n}`), kind, keys, tick, n, at: new Date().toISOString(), doc });
}

// ── Matching ───────────────────────────────────────────────────────────────

function matches(r: LogRow, q: LogQuery, idSet?: Set<string>): boolean {
  if (r.kind !== q.kind) return false;
  if (q.key !== undefined && !r.keys.includes(q.key)) return false;
  if (q.anyKey && !q.anyKey.some((k) => r.keys.includes(k))) return false;
  if (q.sinceTick !== undefined && r.tick < q.sinceTick) return false;
  if (idSet && !idSet.has(r.id)) return false;
  return true;
}

function select(rows: Iterable<LogRow>, q: LogQuery): LogRow[] {
  const idSet = q.ids ? new Set(q.ids.map((i) => rowId(q.kind, i))) : undefined;
  const out: LogRow[] = [];
  for (const r of rows) if (matches(r, q, idSet)) out.push(r);
  out.sort((a, b) => b.n - a.n);
  return q.limit !== undefined ? out.slice(0, q.limit) : out;
}

/** Table rows and outbox rows, one of each id, newest first. */
function merge(table: LogRow[], outbox: LogRow[], q: LogQuery): LogRow[] {
  const byId = new Map<string, LogRow>();
  for (const r of table) byId.set(r.id, r);
  for (const r of outbox) byId.set(r.id, r);
  return select(byId.values(), q);
}

// ── Backends ───────────────────────────────────────────────────────────────

interface Backend {
  name: "supabase" | "file" | "memory";
  upsert(worldId: string, rows: LogRow[]): Promise<void>;
  query(worldId: string, q: LogQuery): Promise<LogRow[]>;
  prune(worldId: string, kind: LogKind, beforeTick: number): Promise<void>;
  dropWorld(worldId: string): Promise<void>;
}

const g = globalThis as unknown as {
  __woeLogMemory?: Map<string, MemoryLogs>;
  __woeLogMode?: "memory";
  __woeLogFlushed?: Set<string>;
  __woeLogPrunedAt?: number;
  __woeLogPreloaded?: LogRow[];
  __woeLightViewMissing?: boolean;
};

/**
 * In memory: tests and the sandbox. Indexed by kind and by kind+key, the way
 * the table's indexes serve the live game, so a lookup touches only the rows
 * it could match — a 90-day sandbox run files hundreds of thousands.
 */
class MemoryLogs {
  private byId = new Map<string, LogRow>();
  private byKind = new Map<string, Map<string, LogRow>>();
  private byKey = new Map<string, Map<string, LogRow>>();

  private bucket(map: Map<string, Map<string, LogRow>>, k: string) {
    let b = map.get(k);
    if (!b) map.set(k, (b = new Map()));
    return b;
  }

  add(r: LogRow): void {
    if (this.byId.has(r.id)) return;
    this.byId.set(r.id, r);
    this.bucket(this.byKind, r.kind).set(r.id, r);
    for (const k of r.keys) this.bucket(this.byKey, `${r.kind}|${k}`).set(r.id, r);
  }

  private remove(r: LogRow): void {
    this.byId.delete(r.id);
    this.byKind.get(r.kind)?.delete(r.id);
    for (const k of r.keys) this.byKey.get(`${r.kind}|${k}`)?.delete(r.id);
  }

  /** The rows a query could match: one key's bucket, or the whole kind. */
  candidates(q: LogQuery): Iterable<LogRow> {
    if (q.ids) return q.ids.map((i) => this.byId.get(rowId(q.kind, i))).filter((r): r is LogRow => Boolean(r));
    if (q.key !== undefined) return this.byKey.get(`${q.kind}|${q.key}`)?.values() ?? [];
    return this.byKind.get(q.kind)?.values() ?? [];
  }

  prune(kind: LogKind, beforeTick: number): void {
    for (const r of [...(this.byKind.get(kind)?.values() ?? [])]) if (r.tick < beforeTick) this.remove(r);
  }

  get size(): number {
    return this.byId.size;
  }
}

const memory = (): Map<string, MemoryLogs> => (g.__woeLogMemory ??= new Map());
const memoryWorld = (worldId: string): MemoryLogs => {
  const all = memory();
  let w = all.get(worldId);
  if (!w) all.set(worldId, (w = new MemoryLogs()));
  return w;
};

const memoryBackend: Backend = {
  name: "memory",
  async upsert(worldId, rows) {
    const w = memoryWorld(worldId);
    for (const r of rows) w.add(r);
  },
  async query(worldId, q) {
    return select(memoryWorld(worldId).candidates(q), q);
  },
  async prune(worldId, kind, beforeTick) {
    memoryWorld(worldId).prune(kind, beforeTick);
  },
  async dropWorld(worldId) {
    memory().delete(worldId);
  },
};

/** A JSON file per world under data/: local development without Supabase.
 *  Resolved against the working directory at call time, so tests that move it
 *  get their own files. */
const logFile = (worldId: string) =>
  path.join(process.cwd(), "data", `logs-${worldId.replace(/[^a-zA-Z0-9-]/g, "_")}.json`);

function readFile(worldId: string): Map<string, LogRow> {
  try {
    const rows = JSON.parse(fs.readFileSync(logFile(worldId), "utf8")) as LogRow[];
    return new Map(rows.map((r) => [r.id, r]));
  } catch {
    return new Map();
  }
}

function writeFile(worldId: string, rows: Map<string, LogRow>): void {
  const file = logFile(worldId);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify([...rows.values()]));
}

const fileBackend: Backend = {
  name: "file",
  async upsert(worldId, rows) {
    const w = readFile(worldId);
    let changed = false;
    for (const r of rows) if (!w.has(r.id)) { w.set(r.id, r); changed = true; }
    if (changed) writeFile(worldId, w);
  },
  async query(worldId, q) {
    return select(readFile(worldId).values(), q);
  },
  async prune(worldId, kind, beforeTick) {
    const w = readFile(worldId);
    let changed = false;
    for (const [id, r] of w) if (r.kind === kind && r.tick < beforeTick) { w.delete(id); changed = true; }
    if (changed) writeFile(worldId, w);
  },
  async dropWorld(worldId) {
    fs.rmSync(logFile(worldId), { force: true });
  },
};

const SELECT = "id, kind, keys, tick, n, at, doc";
const PAGE = 1000;

function supabaseBackend(sb: SupabaseClient): Backend {
  return {
    name: "supabase",
    async upsert(worldId, rows) {
      for (let i = 0; i < rows.length; i += 500) {
        const batch = rows.slice(i, i + 500).map((r) => ({ world_id: worldId, ...r }));
        const { error } = await sb.from("world_logs").upsert(batch, { onConflict: "world_id,id", ignoreDuplicates: true });
        if (error) throw new Error(`log upsert failed: ${error.message}`);
      }
    },
    async query(worldId, q) {
      const run = async (from: string): Promise<LogRow[]> => {
        let req = sb.from(from).select(SELECT).eq("world_id", worldId).eq("kind", q.kind);
        if (q.key !== undefined) req = req.contains("keys", [q.key]);
        if (q.anyKey) req = req.overlaps("keys", q.anyKey);
        if (q.sinceTick !== undefined) req = req.gte("tick", q.sinceTick);
        if (q.ids) req = req.in("id", q.ids.map((i) => rowId(q.kind, i)));
        const { data, error } = await req.order("n", { ascending: false }).limit(q.limit ?? PAGE);
        if (error) throw new Error(`log query failed: ${error.message}`);
        return (data ?? []) as LogRow[];
      };
      if (q.light && !g.__woeLightViewMissing) {
        try {
          return await run("world_logs_light");
        } catch (e) {
          // The view isn't there yet (migration 0010 not run): read the table
          // and strip in code. Same answer, heavier on the wire. Said once.
          g.__woeLightViewMissing = true;
          console.error(`${(e as Error).message} — light reads fall back to world_logs`);
        }
      }
      return run("world_logs");
    },
    async prune(worldId, kind, beforeTick) {
      const { error } = await sb.from("world_logs").delete().eq("world_id", worldId).eq("kind", kind).lt("tick", beforeTick);
      if (error) throw new Error(`log prune failed: ${error.message}`);
    },
    async dropWorld(worldId) {
      const { error } = await sb.from("world_logs").delete().eq("world_id", worldId);
      if (error) throw new Error(`log drop failed: ${error.message}`);
    },
  };
}

let supabaseFor: () => SupabaseClient | null = () => null;

/** Hand this file the store's Supabase client (store.ts calls it once). */
export function bindLogStore(client: () => SupabaseClient | null): void {
  supabaseFor = client;
}

/** Keep every log in memory: tests and the sandbox. */
export function useMemoryLogs(): void {
  g.__woeLogMode = "memory";
}

function backend(): Backend {
  if (g.__woeLogMode === "memory" || process.env.VITEST) return memoryBackend;
  const sb = supabaseFor();
  return sb ? supabaseBackend(sb) : fileBackend;
}

// ── Reading ────────────────────────────────────────────────────────────────

/** Entries for a query: the table and the outbox, newest first. */
export async function readLogs<T>(world: HasOutbox, worldId: string, q: LogQuery): Promise<T[]> {
  return (await readLogRows(world, worldId, q)).map((r) => r.doc as T);
}

/** The same, as whole rows — for a reader that needs `n` or `at` too. */
export async function readLogRows(world: HasOutbox, worldId: string, q: LogQuery): Promise<LogRow[]> {
  return finish(merge(await queryOrNothing(worldId, q), world.outbox ?? [], q), q);
}

function finish(rows: LogRow[], q: LogQuery): LogRow[] {
  return q.light ? rows.map(lighten) : rows;
}

/** A failed log read costs the page its history, never the page itself. */
async function queryOrNothing(worldId: string, q: LogQuery): Promise<LogRow[]> {
  try {
    return await backend().query(worldId, q);
  } catch (e) {
    console.error((e as Error).message);
    return [];
  }
}

/**
 * The same, without waiting: the outbox, and the table only when it lives in
 * memory. For the few reads that run inside a command's synchronous step,
 * where the live server has fetched what it needs beforehand (see
 * `prefetchForCommand` in pipeline.ts) and tests and the sandbox keep
 * everything in memory.
 */
export function readLogsNow<T>(world: HasOutbox, worldId: string, q: LogQuery): T[] {
  return readLogRowsNow(world, worldId, q).map((r) => r.doc as T);
}

/** The same, as whole rows. */
export function readLogRowsNow(world: HasOutbox, worldId: string, q: LogQuery): LogRow[] {
  const inMemory = backend() === memoryBackend ? [...memoryWorld(worldId).candidates(q)] : [];
  const pre = g.__woeLogPreloaded ?? [];
  return finish(merge([...inMemory, ...pre], world.outbox ?? [], q), q);
}

/** Fetch what a command will read, before its synchronous step. */
export async function preloadLogs(worldId: string, queries: LogQuery[]): Promise<LogRow[]> {
  const out: LogRow[] = [];
  for (const q of queries) out.push(...(await queryOrNothing(worldId, q)));
  return out;
}

/**
 * Run a synchronous step with `rows` visible to `readLogsNow`. Safe because
 * the step is synchronous: nothing else runs on this thread until it returns.
 */
export function withPreloaded<T>(rows: LogRow[], fn: () => T): T {
  const was = g.__woeLogPreloaded;
  g.__woeLogPreloaded = rows;
  try {
    return fn();
  } finally {
    g.__woeLogPreloaded = was;
  }
}

// ── Draining the outbox ────────────────────────────────────────────────────

/** Ids this process has seen land in the table. Bounded. */
const flushed = (): Set<string> => (g.__woeLogFlushed ??= new Set());
function markFlushed(rows: LogRow[]): void {
  const s = flushed();
  for (const r of rows) s.add(r.id);
  if (s.size > 20_000) {
    const keep = [...s].slice(-10_000);
    s.clear();
    for (const k of keep) s.add(k);
  }
}

/** Outbox entries older than this, or an outbox longer than OUTBOX_MAX, are
 *  copied by whichever writer comes next — another process may have filed
 *  them and died before it copied them. */
const OUTBOX_STALE_MS = 60_000;
const OUTBOX_MAX = 200;

/**
 * Before a write: make sure everything the outbox holds is in the table, and
 * drop it from the draft. Entries this process copied itself go straight out;
 * entries it cannot vouch for are copied first, but only when they are stale
 * or the outbox is long, so the common write pays nothing.
 */
export async function settleOutbox(world: HasOutbox, worldId: string, nowMs = Date.now()): Promise<void> {
  const box = world.outbox;
  if (!box?.length) return;
  const known = flushed();
  const unknown = box.filter((r) => !known.has(r.id));
  const due = box.length > OUTBOX_MAX ? unknown : unknown.filter((r) => nowMs - Date.parse(r.at) > OUTBOX_STALE_MS);
  if (due.length) {
    try {
      await backend().upsert(worldId, due);
      markFlushed(due);
    } catch (e) {
      // The entries stay in the outbox and are tried again by the next writer.
      console.error(`outbox settle failed (${due.length} entries): ${(e as Error).message}`);
    }
  }
  world.outbox = box.filter((r) => !known.has(r.id));
}

/** After a successful write: copy the outbox to the table. A failure leaves
 *  them in the outbox for the next writer; nothing is lost. */
export async function flushOutbox(world: HasOutbox, worldId: string): Promise<void> {
  const fresh = (world.outbox ?? []).filter((r) => !flushed().has(r.id));
  if (!fresh.length) return;
  try {
    await backend().upsert(worldId, fresh);
    markFlushed(fresh);
  } catch (e) {
    console.error(`outbox flush failed (${fresh.length} entries): ${(e as Error).message}`);
  }
}

/** Memory only (the sandbox): move the outbox into the table at once. */
export function drainOutboxToMemory(world: HasOutbox, worldId: string): void {
  if (backend() !== memoryBackend || !world.outbox?.length) return;
  const w = memoryWorld(worldId);
  for (const r of world.outbox) w.add(r);
  world.outbox = [];
}

/** Memory only (the sandbox): sweep entries past their windows, as the live
 *  game's writes do. `windows` maps a kind to how many ticks it is kept. */
export function pruneMemoryLogs(worldId: string, tick: number, windows: Partial<Record<LogKind, number>>): void {
  if (backend() !== memoryBackend) return;
  const w = memoryWorld(worldId);
  for (const [kind, keep] of Object.entries(windows) as [LogKind, number][]) w.prune(kind, tick - keep);
}

/** Memory only: how many entries are held. */
export function memoryLogCount(worldId: string): number {
  return memoryWorld(worldId).size;
}

// ── Retention ──────────────────────────────────────────────────────────────

/** Delete entries past their window: `windows` maps a kind to how many ticks
 *  it is kept. At most once an hour per process. */
export async function pruneLogs(worldId: string, tick: number, windows: Partial<Record<LogKind, number>>, nowMs = Date.now()): Promise<void> {
  if (nowMs - (g.__woeLogPrunedAt ?? 0) < 60 * 60 * 1000) return;
  g.__woeLogPrunedAt = nowMs;
  for (const [kind, keep] of Object.entries(windows) as [LogKind, number][]) {
    try {
      await backend().prune(worldId, kind, tick - keep);
    } catch (e) {
      console.error((e as Error).message);
    }
  }
}

/** Every log of a world, gone: an age deleted or wiped. */
export async function dropWorldLogs(worldId: string): Promise<void> {
  await backend().dropWorld(worldId);
}

/** TEST ONLY: forget everything held in memory. */
export function resetMemoryLogs(): void {
  g.__woeLogMemory = new Map();
  g.__woeLogFlushed = new Set();
  g.__woeLogPrunedAt = 0;
}
