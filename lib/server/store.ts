// World persistence, dual-mode behind one async interface:
//  - Postgres (world_docs, versioned JSONB) when DATABASE_URL is set —
//    real persistence (lib/server/db.ts).
//  - JSON file store (data/world.json) otherwise — zero-setup local dev.

import fs from "node:fs";
import path from "node:path";
import { db, type Db } from "./db";
import { BATTLE_REPORT_DAYS, COVERT_LOG_DAYS, TURNS_PER_DAY } from "../constants";
import { bindLogStore, dropWorldLogs, fileLog, flushOutbox, pruneLogs, readLogRows, readLogs, type LogKind, type LogQuery, type LogRow } from "./logs";

export { BATTLE_REPORT_DAYS };
import type { BattleReport, Clan, CovertRecord, EraRecords, GameEvent, MarketOrder, Player } from "../engine";
import type { ElderTable } from "../lore/elderAges";
import { worldServiceEnabled } from "./worldClient";

export interface ForumMessage {
  id: string;
  channel: string; // `clan:${clanId}` | `dm:${idA}:${idB}` (sorted ids)
  authorId: string;
  authorName: string;
  body: string;
  tick: number;
}

export interface InboxItem {
  tick: number;
  event: GameEvent;
  at?: string; // wall-clock ISO when the tiding was recorded (for "how long ago")
}

/** An open hold interval: who is currently accruing (the eligible #1 / #1 clan)
 *  and the wall-clock ms they began. Cumulative held time lives in the *ClocksMs
 *  maps; the live streak is `now − sinceMs` (§14.3 — event-driven, ms-accurate). */
interface HoldInterval {
  id: string; // playerId or clanId
  sinceMs: number; // wall-clock ms this uninterrupted, above-floor #1 hold began
}

export interface WorldMeta {
  tickNumber: number;
  eraNumber: number;
  eraName: string;
  eraStartedAtTick: number;
  lastTickAt: string; // wall-clock ISO of the last processed tick
  // §14.3 hold clocks — cumulative *closed*-interval ms per holder, plus the
  // current open interval. Credited by exact elapsed ms whenever the ladder top
  // reorders (every command + tick), not sampled once per 10-minute tick.
  overlordClocksMs: Record<string, number>; // playerId → cumulative closed ms at #1 (above floor)
  overlordAccruing: HoldInterval | null;
  clanClocksMs: Record<string, number>;
  clanAccruing: HoldInterval | null;
  winner?: { kind: "overlord" | "clan"; id: string; name: string; atTick: number };
  crownHolderId?: string; // last-recorded #1, to notice when the crown passes
  /**
   * Accounts whose guest kingdoms the tick has deleted, waiting for the sweep
   * that removes their anonymous sign-in (lib/server/guestSweep.ts). The tick
   * is pure and cannot call the auth service, so it leaves a note instead.
   */
  expiredGuestAccounts?: string[];
  /** How many AI rulers and bot clans the age is meant to hold. Set by the
   *  admin before an era opens; read by the bot server (spec/ai_bots.md). */
  botPlan?: { bots?: number; botClans?: number; botClanSize?: number };
  /** The kill switch: every AI ruler's command is refused while set. */
  botsPaused?: boolean;
  /** The age this world belongs to (spec/ages.md). */
  ageId?: string;
  /** A beta age: free, and never sealed into the Annals. */
  beta?: boolean;
  /** Set when the admin ends the age. The world stops, as it does on a win. */
  endedAt?: string;
  /** No age is open: this is an empty stand-in, never saved. */
  betweenAges?: boolean;
}

/** The world has stopped: won, ended by the admin, or no age is open. No
 *  tick runs and no command but the few in ALLOWED_AFTER_VICTORY lands. */
export function ageFrozen(world: World): boolean {
  return Boolean(world.meta.winner || world.meta.endedAt || world.meta.betweenAges);
}

/** One line in the world's grand chronicle (the Annals of the Age). */
export interface ChronicleEntry {
  tick: number;
  at: string; // wall-clock ISO
  tone: string; // crown | war | danger | growth | trade | clan | shadow | info
  text: string;
  /** The battle this news is about, if any — the world may read its report
   *  (the public part of it) while it is still on file. */
  battleId?: string;
}

/** A past era's annals, sealed for good when the age ended. */
export interface ArchivedAge {
  eraNumber: number;
  eraName: string;
  winnerName?: string;
  winnerKind?: "overlord" | "clan";
  sealedAt: string; // ISO
  entries: ChronicleEntry[];
  finalLadder: { name: string; score: number }[]; // top empires at the close
  /** The age's War Records (superlatives of arms), sealed with it. Optional for
   *  ages sealed before records were kept. */
  records?: EraRecords;
  /** The full leaderboard set (rulers, empires, champions, titles, battle
   *  records) computed from the live world at seal time — the ladders and civil
   *  feats can't be recovered once the world resets, so they're frozen here.
   *  Absent on ages sealed before the full record set existed (fall back to
   *  `records`, which holds only the five battle tables). */
  sealedTables?: ElderTable[];
}

/** One run of the tick job — the world's heartbeat, recorded so an operator can
 *  see it beating (and see it stop). Only runs that actually advanced the clock
 *  are kept, plus every failure: the in-process path calls runDueTicks on every
 *  world read, and logging those no-ops would drown the signal. */
export interface TickRun {
  at: string; // ISO, when the run finished
  tick: number; // world tick after the run
  processed: number; // how many ticks it applied
  ms: number; // how long the run took
  ok: boolean;
  error?: string;
}

export interface PricePoint {
  t: number; // tick
  p: number | null; // lowest ask, null = no supply
}

export interface World {
  meta: WorldMeta;
  players: Record<string, Player>;
  clans: Record<string, Clan>;
  orders: MarketOrder[];
  /** Log entries filed by the writes that made them, not yet known to be in
   *  the log table. Short-lived: see lib/server/logs.ts. The battles, spy
   *  reports, notices, chronicle and letters themselves live in that table. */
  outbox?: LogRow[];
  /** Hourly market-price samples per resource (~2 weeks kept). Optional for
   *  worlds seeded before charts existed. */
  priceHistory?: Record<"food" | "wood" | "stone" | "ore", PricePoint[]>;
  /** Past ages, sealed for good at each era's close. Carried across resets. */
  chronicleArchive?: ArchivedAge[];
  /** The living War Records of the current age — superlatives of arms, tallied
   *  as battles resolve. Optional for worlds seeded before records existed. */
  eraRecords?: EraRecords;
  /** The last 7 days of tick runs, newest last. See TickRun. */
  tickLog?: TickRun[];
}

const DATA_DIR = path.join(process.cwd(), "data");
const WORLD_FILE = path.join(DATA_DIR, "world.json");
/** The world row the age that predates the ages table lives in. */
export const LEGACY_WORLD_ID = "main";
/** How long a loaded world stays warm in memory before the next getWorld()
 *  re-fetches from Supabase. The world only changes on the 10-minute tick (and
 *  our own writes update this cache in place), so a few seconds of staleness is
 *  harmless — and it keeps most navigations off the network round-trip entirely. */
const CACHE_TTL_MS = 10_000;

// Survive Next.js dev-mode module reloads.
const g = globalThis as unknown as {
  __woeWorld?: World;
  __woeWorldLoadedAt?: number;
  /** Which world row is in play: the open (or last) age's. See setActiveWorld. */
  __woeWorldId?: string;
  __woeWorldVersions?: WeakMap<World, number>;
};

/**
 * The store version each in-memory World was loaded at — the basis of the
 * compare-and-swap in `saveWorld`.
 *
 * Keyed by the world OBJECT, deliberately, and not held in a module global.
 * A global is read at save time, so it belongs to whichever load ran most
 * recently rather than to the world you are actually holding. Under Fluid
 * Compute two concurrent requests share one Node instance, and that mismatch
 * let a save pass a compare-and-swap it should have failed. Tagging the object
 * captures the version at load, where it belongs.
 */
const versions = (g.__woeWorldVersions ??= new WeakMap<World, number>());

/** The version `world` was loaded at, or undefined if it never came from the
 *  store (a fresh seed) — which is the signal to INSERT rather than update. */
export function worldVersion(world: World): number | undefined {
  return versions.get(world);
}

/** Carry a version across to a replacement world. For callers that build a new
 *  world from an old one (`eraReset`) and mean to write it over the row they
 *  loaded, rather than to insert a second one. */
export function carryWorldVersion(from: World, to: World): void {
  const v = versions.get(from);
  if (v === undefined) versions.delete(to);
  else versions.set(to, v);
}

/**
 * A private, correctly-versioned copy — the only safe thing to mutate.
 *
 * `loadWorld` hands back the SHARED cached object, so without this two
 * concurrent commands mutate the same world: the first serializes the second's
 * half-finished changes into its own write, the second then loses the CAS,
 * reloads a world that already contains its effects, and applies its command a
 * second time. Gold spent twice, a battle resolved twice. `commitWithRetry`
 * promises `apply` a pristine world to replay onto; this is what keeps it.
 */
export function cloneWorld(world: World): World {
  const copy = structuredClone(world);
  carryWorldVersion(world, copy);
  return copy;
}

function supabase(): Db | null {
  return db();
}

bindLogStore(() => supabase());

export function storeMode(): "postgres" | "file" {
  return supabase() ? "postgres" : "file";
}

/** The database (or null when DATABASE_URL is unset: the dev file store). */
export function getDb(): Db | null {
  return supabase();
}

/**
 * Optimistic-concurrency failure (spec/architecture.md §14.1): the world row's
 * version moved on under us between load and save — another writer got there
 * first. The caller should reload, re-apply, and retry (see `commitWithRetry`).
 * This turns silent last-write-wins corruption into a detectable, recoverable
 * event the moment a second serverless instance exists.
 */
export class WorldConflictError extends Error {
  constructor(message = "The world was written by another process") {
    super(message);
    this.name = "WorldConflictError";
  }
}

/** The world row in play. Each age keeps its world under its own row
 *  (spec/ages.md); the age that predates the ages table keeps `main`. */
export function activeWorldId(): string {
  return g.__woeWorldId ?? LEGACY_WORLD_ID;
}

/** Point the store at an age's world row. Changing it drops the cache, so the
 *  next load reads the new row. */
export function setActiveWorld(id: string): void {
  if (g.__woeWorldId === id) return;
  g.__woeWorldId = id;
  invalidateWorldCache();
}

/** The local file a world row lives in when there is no Supabase. */
function worldFile(): string {
  const id = activeWorldId();
  return id === LEGACY_WORLD_ID ? WORLD_FILE : path.join(DATA_DIR, `world-${id.replace(/[^a-zA-Z0-9-]/g, "_")}.json`);
}

/** Remove a world row and every battle report it still lists. Used when an age
 *  is deleted. Accounts, keys and other ages are untouched. */
export async function deleteWorldRow(id: string): Promise<void> {
  const sb = supabase();
  const was = activeWorldId();
  if (sb) {
    const { data } = await sb.from("world_docs").select("doc").eq("id", id).maybeSingle();
    const ids = ((data?.doc as LegacyLogs | undefined)?.battles ?? []).map((b) => b.id).filter((b) => SAFE_BATTLE_ID.test(b));
    for (let i = 0; i < ids.length; i += 100) {
      await sb.from("world_docs").delete().in("id", ids.slice(i, i + 100).map(battleRowId));
    }
    const { error } = await sb.from("world_docs").delete().eq("id", id);
    if (error) throw new Error(`database delete failed: ${error.message}`);
  } else {
    g.__woeWorldId = id;
    try {
      const raw = fs.readFileSync(worldFile(), "utf8");
      for (const b of (JSON.parse(raw) as LegacyLogs).battles ?? []) {
        if (SAFE_BATTLE_ID.test(b.id)) fs.rmSync(path.join(BATTLES_DIR, `${b.id}.json`), { force: true });
      }
    } catch {
      /* nothing on disk */
    }
    fs.rmSync(worldFile(), { force: true });
    g.__woeWorldId = was;
  }
  await dropWorldLogs(id);
  if (was === id) invalidateWorldCache();
}

/** Drop the in-process world cache so the next load re-fetches from the store
 *  (and re-reads the authoritative version for the next compare-and-swap).
 *  Worlds already handed out keep their own version tags — they are still an
 *  honest record of what those objects were loaded at. */
export function invalidateWorldCache(): void {
  g.__woeWorld = undefined;
  g.__woeWorldLoadedAt = undefined;
}

/** Postgres unique-violation (racing INSERT of the same world row). */
function isUniqueViolation(error: { code?: string }): boolean {
  return error.code === "23505";
}

export async function loadWorld(opts: { forceReload?: boolean } = {}): Promise<World | null> {
  const sb = supabase();
  if (sb) {
    if (!opts.forceReload && g.__woeWorld && Date.now() - (g.__woeWorldLoadedAt ?? 0) < CACHE_TTL_MS) {
      return g.__woeWorld;
    }
    const { data, error } = await sb
      .from("world_docs")
      .select("doc, version")
      .eq("id", activeWorldId())
      .maybeSingle();
    if (error) throw new Error(`database load failed: ${error.message}`);
    if (!data) return null; // no row yet — an untagged world will INSERT
    const world = adoptLegacyLogs(data.doc as World);
    versions.set(world, data.version as number);
    g.__woeWorld = world;
    g.__woeWorldLoadedAt = Date.now();
    return world;
  }

  if (!opts.forceReload && g.__woeWorld) return g.__woeWorld;
  try {
    const raw = fs.readFileSync(worldFile(), "utf8");
    g.__woeWorld = adoptLegacyLogs(JSON.parse(raw) as World);
    return g.__woeWorld;
  } catch {
    return null;
  }
}

// ── The world service's own load and save (worldService/main.ts) ──────────
// The single writer owns the world, so it reads and writes its row plainly:
// no compare-and-swap, plus `seq`, the count of logged commands the row
// already contains. Postgres only.

/** The row for `id`, with the service's command count, or null. */
export async function readWorldRow(id: string): Promise<{ world: World; seq: number } | null> {
  const sb = supabase();
  if (!sb) throw new Error("readWorldRow: no database (set DATABASE_URL)");
  const { data, error } = await sb.from("world_docs").select("doc, seq").eq("id", id).maybeSingle();
  if (error) throw new Error(`database load failed: ${error.message}`);
  if (!data) return null;
  return { world: adoptLegacyLogs(data.doc as World), seq: Number(data.seq ?? 0) };
}

/** Write `id`'s row from an already-serialized world. */
export async function writeWorldRow(id: string, worldJson: string, seq: number): Promise<void> {
  const sb = supabase();
  if (!sb) throw new Error("writeWorldRow: no database (set DATABASE_URL)");
  await sb.query(
    `insert into world_docs (id, doc, version, seq, updated_at) values ($1, $2::jsonb, 1, $3, now())
     on conflict (id) do update set doc = excluded.doc, version = world_docs.version + 1,
       seq = excluded.seq, updated_at = now()`,
    [id, worldJson, seq],
  );
}

/**
 * Persist the world. On Supabase this is a **compare-and-swap**: the write only
 * lands if the row's version still equals the one THIS world was loaded at,
 * bumping it by one. If another writer advanced it first, we throw
 * `WorldConflictError` instead of clobbering their write (§14.1). The in-process
 * cache is updated only on success, so a conflicting save never poisons it.
 * The file store (single-process local dev) has no such race and writes plainly.
 *
 * The expected version is read off the world itself (see `worldVersion`) rather
 * than from a module global, so a save is always compared against the state its
 * caller actually saw.
 */
export async function saveWorld(world: World): Promise<void> {
  // §14.2 safety net: when the single-writer service owns the world, the store
  // is not the source of truth — writing to it would be silently discarded.
  // Every mutation must instead flow through a command (runCommand → the
  // service). This catches any unconverted path loudly. (Admin write ops are
  // the known remaining path — wire them through commands to run under §14.2.)
  if (worldServiceEnabled() && !((globalThis as { __woeHeld?: number }).__woeHeld ?? 0)) {
    throw new Error(
      "saveWorld() needs the world service held (withServiceHeld) while WORLD_SERVICE_URL is set — or route the change through runCommand.",
    );
  }
  if (world.meta.betweenAges) throw new Error("saveWorld(): no age is open — the stand-in world is never saved.");
  const sb = supabase();
  if (sb) {
    const expected = worldVersion(world); // version THIS world was loaded at
    const nextVersion = (expected ?? 0) + 1;
    const stamp = new Date().toISOString();

    if (expected === undefined) {
      // First write of a fresh world row (the seed). A racing instance may
      // create it first — that surfaces as a unique violation → conflict.
      const { error } = await sb
        .from("world_docs")
        .insert({ id: activeWorldId(), doc: world, version: nextVersion, updated_at: stamp });
      if (error) {
        if (isUniqueViolation(error)) throw new WorldConflictError("world row already created");
        throw new Error(`database save failed: ${error.message}`);
      }
    } else {
      // Guarded update: only rows still at `expected` are touched. Zero rows
      // back means the version moved on — someone else committed first.
      const { data, error } = await sb
        .from("world_docs")
        .update({ doc: world, version: nextVersion, updated_at: stamp })
        .eq("id", activeWorldId())
        .eq("version", expected)
        .select("version");
      if (error) throw new Error(`database save failed: ${error.message}`);
      if (!data || data.length === 0) {
        throw new WorldConflictError(`version ${expected} was overtaken`);
      }
    }

    versions.set(world, nextVersion);
    g.__woeWorld = world;
    g.__woeWorldLoadedAt = Date.now();
    await afterSave(world);
    return;
  }

  g.__woeWorld = world;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const file = worldFile();
  const tmp = file + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(world));
  fs.renameSync(tmp, file);
  await afterSave(world);
}

/** How many ticks each kind of log entry is kept. The chronicle is kept for the age. */
export function logWindows(): Partial<Record<LogKind, number>> {
  return {
    covert: COVERT_LOG_DAYS * TURNS_PER_DAY,
    battle: BATTLE_REPORT_DAYS * TURNS_PER_DAY,
    battle_full: BATTLE_REPORT_DAYS * TURNS_PER_DAY,
    inbox: INBOX_DAYS * TURNS_PER_DAY,
    message: MESSAGE_DAYS * TURNS_PER_DAY,
  };
}

/**
 * After a write has landed: copy its log entries to the table, and sweep
 * entries past their window. AFTER, never before — an attempt that loses the
 * compare-and-swap is rolled again and must leave nothing behind.
 */
export async function afterSave(world: World): Promise<void> {
  const id = activeWorldId();
  await flushOutbox(world, id);
  await pruneLogs(id, world.meta.tickNumber, logWindows());
  await pruneBattleDocs();
}

/**
 * A ruler's tidings are a focused log, NOT a catch-all. They record: attacks
 * on you (`attacked`) and by you (`battleResult`), spy work against you
 * (`spiesCaught`/`sabotaged`) and by you (`spyReport`), your victory clock
 * starting or stopping (`crownClock`), and what stands between your clan and
 * another (`clanWar`): war declared or ended, a truce offered, begun or
 * broken, an alliance made or ended, a work bombarded.
 *
 * Everything else (economy, growth, research, building, market, and a clan's
 * household business in `clanEvent`) is surfaced on its own page and never
 * clutters them. The newest tidings are what the page toasts (EventToasts), so
 * being in this set is what makes a notice reach anyone at all.
 */
const CHRONICLE_EVENTS: ReadonlySet<GameEvent["type"]> = new Set([
  "attacked",
  "battleResult",
  "spyReport",
  "spiesCaught",
  "sabotaged",
  "crownClock",
  "clanWar",
]);

/** How long a notice is kept, in game days. The page shows the newest
 *  INBOX_SHOWN of them. */
export const INBOX_DAYS = 3;
export const INBOX_SHOWN = 60;

export function pushInbox(world: World, playerId: string, event: GameEvent): void {
  if (!CHRONICLE_EVENTS.has(event.type)) return; // see CHRONICLE_EVENTS
  const item: InboxItem = { tick: world.meta.tickNumber, event, at: new Date().toISOString() };
  fileLog(world, "inbox", null, [playerId], item);
}

/** A ruler's newest notices: what was filed for them, and their battles.
 *
 *  A battle files no notice of its own. The `battleResult` (to the attacker)
 *  and `attacked` (to the defender) a ruler sees are read off the battle
 *  itself, which already says everything they say — one row per fight
 *  instead of three. */
export async function readInbox(world: World, playerId: string, limit = INBOX_SHOWN): Promise<InboxItem[]> {
  const id = activeWorldId();
  const [filed, battles] = await Promise.all([
    readLogRows(world, id, { kind: "inbox", key: playerId, limit }),
    readLogRows(world, id, inboxBattles(world, playerId, limit)),
  ]);
  return mergeInbox(playerId, filed, battles, limit);
}

/** The battles a ruler's notices are read from. */
export function inboxBattles(world: World, playerId: string, limit = INBOX_SHOWN): LogQuery {
  return { kind: "battle_full", key: playerId, light: true, sinceTick: world.meta.tickNumber - INBOX_DAYS * TURNS_PER_DAY, limit };
}

/** The notice a battle stands for, from one side of it. */
function battleNotice(playerId: string, r: BattleReport): GameEvent {
  return r.attackerId === playerId
    ? { type: "battleResult", battleId: r.id, victor: r.victor, mode: r.mode, targetName: r.defenderName }
    : { type: "attacked", byId: r.attackerId, byName: r.attackerName, mode: r.mode, battleId: r.id };
}

/** Filed notices and battle notices, newest first (filing order). Notices a
 *  battle filed before battles stopped filing them are dropped where the
 *  battle itself is still on file, so no fight shows twice. */
export function mergeInbox(playerId: string, filed: LogRow[], battles: LogRow[], limit = INBOX_SHOWN): InboxItem[] {
  const fought = new Set(battles.map((r) => (r.doc as BattleReport).id));
  const rows: { n: number; item: InboxItem }[] = [];
  for (const r of filed) {
    const it = r.doc as InboxItem;
    const e = it.event;
    if ((e.type === "attacked" || e.type === "battleResult") && fought.has(e.battleId)) continue;
    rows.push({ n: r.n, item: it });
  }
  for (const r of battles) {
    const b = r.doc as BattleReport;
    rows.push({ n: r.n, item: { tick: r.tick, event: battleNotice(playerId, b), at: r.at } });
  }
  return rows.sort((a, b) => b.n - a.n).slice(0, limit).map((x) => x.item);
}

/**
 * File a battle: ONE entry, the full report. It goes to the log table through
 * the outbox, so the report is filed by the same write that fought the battle.
 *
 * Lists read it LIGHT (`light: true`): the prose log, the step record, the
 * muster rolls and the commanders-only `after` are left behind in the
 * database. The two sides' notices are read off it too (readInbox). Older
 * battles also have a separate light `battle` row; readBattle still finds it.
 */
export function pushBattle(world: World, report: BattleReport): void {
  fileLog(world, "battle_full", report.id, [report.attackerId, report.defenderId], report);
}

/** Light battle entries, newest first: one ruler's (`who`), or everyone's. */
export function readBattles(world: World, opts: { who?: string; limit?: number } = {}): Promise<BattleReport[]> {
  return readLogs<BattleReport>(world, activeWorldId(), {
    kind: "battle_full",
    light: true,
    key: opts.who,
    sinceTick: world.meta.tickNumber - BATTLE_REPORT_DAYS * TURNS_PER_DAY,
    limit: opts.limit ?? 300,
  });
}

/** File a spy or scout report on the ruler it belongs to. */
export function pushCovert(world: World, ownerId: string, rec: CovertRecord): void {
  fileLog(world, "covert", rec.id, [ownerId], rec, rec.tick);
}

/** A ruler's reports still inside COVERT_LOG_DAYS, newest first. */
export function readCovert(world: World, ownerId: string, limit = 200): Promise<CovertRecord[]> {
  return readLogs<CovertRecord>(world, activeWorldId(), {
    kind: "covert",
    key: ownerId,
    sinceTick: world.meta.tickNumber - COVERT_LOG_DAYS * TURNS_PER_DAY,
    limit,
  });
}

const BATTLES_DIR = path.join(DATA_DIR, "battles");
/**
 * How long a battle's FULL report outlives the battle: BATTLE_REPORT_DAYS. After that
 * it can no longer be opened (`loadBattle`) and its stored copy is deleted —
 * the one-line entry in the chronicle stays. Reports are kilobytes each and
 * the side rows used to accumulate forever, roughly a third of a gigabyte per
 * month of real war. Pruned opportunistically from the same flush that files
 * new reports, at most once a day.
 */
const BATTLE_DOC_RETENTION_DAYS = () => BATTLE_REPORT_DAYS;

/** Can this battle's full report still be read? Counted in game days. */
export function battleReportOnFile(world: World, battleTick: number): boolean {
  return world.meta.tickNumber - battleTick <= BATTLE_REPORT_DAYS * TURNS_PER_DAY;
}
let lastBattlePruneMs = 0;

async function pruneBattleDocs(): Promise<void> {
  const now = Date.now();
  if (now - lastBattlePruneMs < 24 * 60 * 60 * 1000) return;
  lastBattlePruneMs = now;
  const cutoff = new Date(now - BATTLE_DOC_RETENTION_DAYS() * 86_400_000).toISOString();
  const sb = supabase();
  if (sb) {
    const { error } = await sb
      .from("world_docs")
      .delete()
      .like("id", "battle:%")
      .lt("updated_at", cutoff);
    if (error) console.error(`battle doc prune failed: ${error.message}`);
    return;
  }
  try {
    for (const f of fs.readdirSync(BATTLES_DIR)) {
      const full = path.join(BATTLES_DIR, f);
      if (fs.statSync(full).mtimeMs < now - BATTLE_DOC_RETENTION_DAYS() * 86_400_000) fs.unlinkSync(full);
    }
  } catch {
    // No battles directory yet — nothing to prune.
  }
}
/** Row-id namespace inside world_docs — reusing the table costs no migration. */
const battleRowId = (id: string) => `battle:${id}`;
/** Battle ids are UUIDs from our own randomUUID — anything else is refused
 *  before it can reach a filename or a row id. */
const SAFE_BATTLE_ID = /^[a-zA-Z0-9-]{1,64}$/;

/**
 * The full report, side store first, world doc second.
 *
 * The fallback is what keeps old worlds whole: every report filed before the
 * split still carries its log inside the doc, and the index entry IS the full
 * report for them. New entries fall back too — to a report with an empty log —
 * if a flush ever failed, which reads as a terse report rather than a 404.
 */
export async function loadBattle(world: World, id: string): Promise<BattleReport | undefined> {
  const found = await readBattle(world, id);
  // Older than BATTLE_REPORT_DAYS: off the books, whether or not the stored
  // copy has been swept yet.
  return found && battleReportOnFile(world, found.tick) ? found : undefined;
}

async function readBattle(world: World, id: string): Promise<BattleReport | undefined> {
  const [full] = await readLogs<BattleReport>(world, activeWorldId(), { kind: "battle_full", ids: [id], limit: 1 });
  if (full) return full;
  // Filed before the log table: a `battle:<id>` row, or the light entry.
  const [inDoc] = await readLogs<BattleReport>(world, activeWorldId(), { kind: "battle", ids: [id], limit: 1 });
  if (!SAFE_BATTLE_ID.test(id)) return inDoc;
  const sb = supabase();
  if (sb) {
    const { data } = await sb.from("world_docs").select("doc").eq("id", battleRowId(id)).maybeSingle();
    if (data?.doc) return data.doc as BattleReport;
    return inDoc;
  }
  try {
    return JSON.parse(fs.readFileSync(path.join(BATTLES_DIR, `${id}.json`), "utf8")) as BattleReport;
  } catch {
    return inDoc;
  }
}

/** How many chronicle entries a page shows, and the Annals seal. */
export const CHRONICLE_SHOWN = 250;

/** Record a significant world event in the age's grand chronicle (the Annals). */
export function pushChronicle(world: World, tone: string, text: string, battleId?: string): void {
  const entry: ChronicleEntry = { tick: world.meta.tickNumber, at: new Date().toISOString(), tone, text, ...(battleId ? { battleId } : {}) };
  fileLog(world, "chronicle", null, [], entry);
}

/** The age's chronicle, newest first. */
export function readChronicle(world: World, limit = CHRONICLE_SHOWN): Promise<ChronicleEntry[]> {
  return readLogs<ChronicleEntry>(world, activeWorldId(), { kind: "chronicle", limit });
}

/** How long letters and clan-hall messages are kept, in game days. */
export const MESSAGE_DAYS = 5;

/** Post to a channel: a clan hall or a letter. Kept MESSAGE_DAYS; the pages
 *  show the newest of them (CHAT.CLAN_HISTORY in a hall). */
export function pushMessage(world: World, msg: ForumMessage): void {
  // A letter is found by its channel, its sender, and both of the two it is between.
  const between = msg.channel.startsWith("dm:") ? msg.channel.slice(3).split(":").map((id) => `to:${id}`) : [];
  fileLog(world, "message", msg.id, [msg.channel, `by:${msg.authorId}`, ...between], msg, msg.tick);
}

/** A channel's messages, OLDEST first (postal order), the newest `limit` of them. */
export async function readChannel(world: World, channel: string, limit: number, sinceTick?: number): Promise<ForumMessage[]> {
  const since = Math.max(sinceTick ?? -Infinity, world.meta.tickNumber - MESSAGE_DAYS * TURNS_PER_DAY);
  const newest = await readLogs<ForumMessage>(world, activeWorldId(), { kind: "message", key: channel, sinceTick: since, limit });
  return newest.reverse();
}

/** Every letter this ruler has sent or received, oldest first — the newest `limit`. */
export async function readLetters(world: World, playerId: string, limit = 2000, sinceTick?: number): Promise<ForumMessage[]> {
  const since = Math.max(sinceTick ?? -Infinity, world.meta.tickNumber - MESSAGE_DAYS * TURNS_PER_DAY);
  const dms = await readLogs<ForumMessage>(world, activeWorldId(), { kind: "message", key: `to:${playerId}`, sinceTick: since, limit });
  return dms.reverse();
}

// ── Worlds saved before the log table ───────────────────────────────────────

/** The history a world row carried before the log table. */
export interface LegacyLogs {
  battles?: BattleReport[];
  messages?: ForumMessage[];
  inbox?: Record<string, InboxItem[]>;
  chronicle?: ChronicleEntry[];
}

/**
 * A world saved before the log table: its history moves into the outbox,
 * oldest first so the filing order holds, and goes to the table with the next
 * write. Idempotent — a second call finds nothing left to move.
 */
export function adoptLegacyLogs(world: World): World {
  const old = world as World & LegacyLogs;
  for (const m of old.messages ?? []) pushMessage(world, m);
  for (const b of [...(old.battles ?? [])].reverse()) {
    fileLog(world, "battle", b.id, [b.attackerId, b.defenderId], b, b.tick);
  }
  for (const [pid, items] of Object.entries(old.inbox ?? {})) {
    for (const it of [...items].reverse()) fileLog(world, "inbox", null, [pid], it, it.tick);
  }
  for (const c of [...(old.chronicle ?? [])].reverse()) fileLog(world, "chronicle", null, [], c, c.tick);
  for (const p of Object.values(world.players ?? {})) {
    const log = (p as Player & { covertLog?: CovertRecord[] }).covertLog;
    for (const r of [...(log ?? [])].reverse()) pushCovert(world, p.id, r);
    delete (p as Player & { covertLog?: CovertRecord[] }).covertLog;
  }
  delete old.messages;
  delete old.battles;
  delete old.inbox;
  delete old.chronicle;
  return world;
}

export function dmChannel(a: string, b: string): string {
  return `dm:${[a, b].sort().join(":")}`;
}
