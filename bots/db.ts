// The bot server's own database (spec/ai_bots.md, "Memory and self-correction").
//
// SQLite, one file, on the bot server. Nothing here lives in the game's
// database: the game stores a bot's empire like any player's, and everything
// that makes it THIS bot — its history, what it has learned, who it holds a
// grudge against, its character — is kept here.
//
// Memory is kept small on purpose, in tiers:
//
//   sessions   the last few logins in full
//   digests    older sessions, folded into one paragraph per game day
//   lessons    short standing rules: `bot_id` NULL = shared by every bot,
//              otherwise personal, which is how bots come to differ
//   ledger     one row per known ruler: a note, a grudge count, the last scout
//   expectations  what the bot predicted, checked against what happened

import { DatabaseSync } from "node:sqlite";
import type { Appointment, BotKind, BotRow, Character, QueueItem } from "./types";

/** Sessions kept in full before the oldest are folded into a digest. */
export const SESSIONS_KEPT = 8;
export const DIGESTS_KEPT = 14;
export const PERSONAL_LESSONS_KEPT = 12;
export const SHARED_LESSONS_KEPT = 30;

export interface SessionRow {
  id: number;
  botId: string;
  eraNumber: number;
  tick: number;
  atMs: number;
  mode: string;
  brain: string;
  summary: string;
  actions: number;
  tokensIn: number;
  tokensOut: number;
}

export interface LessonRow {
  id: number;
  botId: string | null;
  text: string;
  /** Raised each time a session confirms it; the weakest are pruned first. */
  weight: number;
  eraNumber: number;
}

export interface LedgerRow {
  botId: string;
  playerId: string;
  name: string;
  /** Free text about the relationship, for the prompt. */
  note: string;
  /** Attacks suffered from this ruler that count toward a grudge. */
  grudge: number;
  lastAttackTick: number;
  /** Attacks this bot made on them; a revenge that answers one is not counted. */
  myAttacks: number;
  lastScout: unknown;
  lastScoutTick: number;
  updatedTick: number;
}

export interface ExpectationRow {
  id: number;
  botId: string;
  what: string;
  madeTick: number;
  byTick: number;
  outcome: string | null;
}

const SCHEMA = `
create table if not exists bots (
  bot_id text primary key,
  token text not null,
  name text not null,
  race text not null,
  kind text not null,
  character text not null,
  spoken_for text,
  founder integer not null default 0,
  era_number integer not null default 0,
  player_id text,
  next_login_ms integer not null default 0,
  last_tick integer not null default -1,
  wake_offset_min integer not null default 0,
  retired integer not null default 0
);
create table if not exists sessions (
  id integer primary key autoincrement,
  bot_id text not null,
  era_number integer not null,
  tick integer not null,
  at_ms integer not null,
  mode text not null,
  brain text not null,
  summary text not null,
  actions integer not null default 0,
  tokens_in integer not null default 0,
  tokens_out integer not null default 0
);
create index if not exists sessions_bot on sessions (bot_id, id);
create table if not exists digests (
  id integer primary key autoincrement,
  bot_id text not null,
  era_number integer not null,
  from_tick integer not null,
  to_tick integer not null,
  text text not null
);
create table if not exists lessons (
  id integer primary key autoincrement,
  bot_id text,
  text text not null,
  weight real not null default 1,
  era_number integer not null default 0
);
create table if not exists ledger (
  bot_id text not null,
  player_id text not null,
  name text not null default '',
  note text not null default '',
  grudge integer not null default 0,
  last_attack_tick integer not null default -1,
  my_attacks integer not null default 0,
  last_scout text,
  last_scout_tick integer not null default -1,
  updated_tick integer not null default 0,
  primary key (bot_id, player_id)
);
create table if not exists appointments (
  id text primary key,
  bot_id text not null,
  at_tick integer not null,
  kind text not null,
  payload text not null,
  done integer not null default 0
);
create table if not exists expectations (
  id integer primary key autoincrement,
  bot_id text not null,
  what text not null,
  made_tick integer not null,
  by_tick integer not null,
  outcome text
);
create table if not exists kv (
  bot_id text not null,
  key text not null,
  value text not null,
  primary key (bot_id, key)
);
create table if not exists spend (
  day text not null,
  bot_id text not null,
  tokens_in integer not null default 0,
  tokens_out integer not null default 0,
  calls integer not null default 0,
  primary key (day, bot_id)
);
`;

type Row = Record<string, unknown>;

const botFromRow = (r: Row): BotRow => ({
  botId: String(r.bot_id),
  token: String(r.token),
  name: String(r.name),
  race: String(r.race),
  kind: r.kind as BotKind,
  character: JSON.parse(String(r.character)) as Character,
  spokenFor: (r.spoken_for as string) ?? null,
  founder: Number(r.founder) === 1,
  eraNumber: Number(r.era_number),
  playerId: (r.player_id as string) ?? null,
  nextLoginMs: Number(r.next_login_ms),
  lastTick: Number(r.last_tick),
  wakeOffsetMin: Number(r.wake_offset_min),
  retired: Number(r.retired) === 1,
});

const ledgerFromRow = (r: Row): LedgerRow => ({
  botId: String(r.bot_id),
  playerId: String(r.player_id),
  name: String(r.name),
  note: String(r.note),
  grudge: Number(r.grudge),
  lastAttackTick: Number(r.last_attack_tick),
  myAttacks: Number(r.my_attacks),
  lastScout: r.last_scout ? JSON.parse(String(r.last_scout)) : null,
  lastScoutTick: Number(r.last_scout_tick),
  updatedTick: Number(r.updated_tick),
});

export class Store {
  private db: DatabaseSync;

  /** `":memory:"` gives a throwaway database, which is what tests and the sandbox use. */
  constructor(file = ":memory:") {
    this.db = new DatabaseSync(file);
    this.db.exec("pragma journal_mode = wal;");
    this.db.exec(SCHEMA);
  }

  close(): void {
    this.db.close();
  }

  /** Write a consistent copy of the whole database to `file` (memoryBackup.ts). */
  snapshotTo(file: string): void {
    this.db.exec(`vacuum into '${file.replace(/'/g, "''")}'`);
  }

  private all(sql: string, ...args: unknown[]): Row[] {
    return this.db.prepare(sql).all(...(args as never[])) as Row[];
  }
  private one(sql: string, ...args: unknown[]): Row | undefined {
    return this.db.prepare(sql).get(...(args as never[])) as Row | undefined;
  }
  private run(sql: string, ...args: unknown[]): void {
    this.db.prepare(sql).run(...(args as never[]));
  }

  // ── Bots ──────────────────────────────────────────────────────────────────

  saveBot(b: BotRow): void {
    this.run(
      `insert into bots (bot_id, token, name, race, kind, character, spoken_for, founder, era_number, player_id,
         next_login_ms, last_tick, wake_offset_min, retired)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       on conflict (bot_id) do update set
         token = excluded.token, name = excluded.name, race = excluded.race, kind = excluded.kind,
         character = excluded.character, spoken_for = excluded.spoken_for, founder = excluded.founder,
         era_number = excluded.era_number, player_id = excluded.player_id, next_login_ms = excluded.next_login_ms,
         last_tick = excluded.last_tick, wake_offset_min = excluded.wake_offset_min, retired = excluded.retired`,
      b.botId,
      b.token,
      b.name,
      b.race,
      b.kind,
      JSON.stringify(b.character),
      b.spokenFor,
      b.founder ? 1 : 0,
      b.eraNumber,
      b.playerId,
      Math.floor(b.nextLoginMs),
      b.lastTick,
      b.wakeOffsetMin,
      b.retired ? 1 : 0,
    );
  }

  bot(botId: string): BotRow | null {
    const r = this.one("select * from bots where bot_id = ?", botId);
    return r ? botFromRow(r) : null;
  }

  bots(): BotRow[] {
    return this.all("select * from bots order by rowid").map(botFromRow);
  }

  /** Bots whose next login has come, soonest first. */
  dueBots(nowMs: number): BotRow[] {
    return this.all(
      "select * from bots where retired = 0 and player_id is not null and next_login_ms <= ? order by next_login_ms",
      Math.floor(nowMs),
    ).map(botFromRow);
  }

  // ── Sessions and digests ──────────────────────────────────────────────────

  addSession(s: Omit<SessionRow, "id">): void {
    this.run(
      `insert into sessions (bot_id, era_number, tick, at_ms, mode, brain, summary, actions, tokens_in, tokens_out)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      s.botId,
      s.eraNumber,
      s.tick,
      Math.floor(s.atMs),
      s.mode,
      s.brain,
      s.summary,
      s.actions,
      s.tokensIn,
      s.tokensOut,
    );
  }

  /** Newest first. */
  sessions(botId: string, limit = SESSIONS_KEPT): SessionRow[] {
    return this.all("select * from sessions where bot_id = ? order by id desc limit ?", botId, limit).map((r) => ({
      id: Number(r.id),
      botId: String(r.bot_id),
      eraNumber: Number(r.era_number),
      tick: Number(r.tick),
      atMs: Number(r.at_ms),
      mode: String(r.mode),
      brain: String(r.brain),
      summary: String(r.summary),
      actions: Number(r.actions),
      tokensIn: Number(r.tokens_in),
      tokensOut: Number(r.tokens_out),
    }));
  }

  sessionCount(botId: string): number {
    return Number(this.one("select count(*) as n from sessions where bot_id = ?", botId)?.n ?? 0);
  }

  /** The sessions beyond the newest `keep`, oldest first: the ones due to be folded. */
  sessionsToFold(botId: string, keep = SESSIONS_KEPT): SessionRow[] {
    const rows = this.sessions(botId, 10_000);
    return rows.slice(keep).reverse();
  }

  deleteSessions(ids: number[]): void {
    for (const id of ids) this.run("delete from sessions where id = ?", id);
  }

  addDigest(botId: string, eraNumber: number, fromTick: number, toTick: number, text: string): void {
    this.run(
      "insert into digests (bot_id, era_number, from_tick, to_tick, text) values (?, ?, ?, ?, ?)",
      botId,
      eraNumber,
      fromTick,
      toTick,
      text,
    );
    // Keep only the newest few; older days are simply forgotten.
    this.run(
      `delete from digests where bot_id = ? and id not in
         (select id from digests where bot_id = ? order by id desc limit ?)`,
      botId,
      botId,
      DIGESTS_KEPT,
    );
  }

  /** Newest first. */
  digests(botId: string, limit = DIGESTS_KEPT): { fromTick: number; toTick: number; text: string }[] {
    return this.all("select * from digests where bot_id = ? order by id desc limit ?", botId, limit).map((r) => ({
      fromTick: Number(r.from_tick),
      toTick: Number(r.to_tick),
      text: String(r.text),
    }));
  }

  // ── Lessons ───────────────────────────────────────────────────────────────

  /** Add a lesson, or strengthen it if this bot (or the shared pool) already holds it. */
  addLesson(botId: string | null, text: string, eraNumber: number): void {
    const clean = text.trim().replace(/\s+/g, " ").slice(0, 240);
    if (!clean) return;
    const same = botId
      ? this.one("select id from lessons where bot_id = ? and text = ?", botId, clean)
      : this.one("select id from lessons where bot_id is null and text = ?", clean);
    if (same) {
      this.run("update lessons set weight = weight + 1 where id = ?", Number(same.id));
      return;
    }
    this.run("insert into lessons (bot_id, text, weight, era_number) values (?, ?, 1, ?)", botId, clean, eraNumber);
    const keep = botId ? PERSONAL_LESSONS_KEPT : SHARED_LESSONS_KEPT;
    const scope = botId ? "bot_id = ?" : "bot_id is null";
    const args = botId ? [botId, botId, keep] : [keep];
    this.run(
      `delete from lessons where ${scope} and id not in
         (select id from lessons where ${scope} order by weight desc, id desc limit ?)`,
      ...args,
    );
  }

  lessons(botId: string | null): LessonRow[] {
    const rows = botId
      ? this.all("select * from lessons where bot_id = ? order by weight desc, id desc", botId)
      : this.all("select * from lessons where bot_id is null order by weight desc, id desc");
    return rows.map((r) => ({
      id: Number(r.id),
      botId: (r.bot_id as string) ?? null,
      text: String(r.text),
      weight: Number(r.weight),
      eraNumber: Number(r.era_number),
    }));
  }

  /** How many different bots hold this exact lesson: what promotes it to shared. */
  botsHoldingLesson(text: string): number {
    return Number(this.one("select count(distinct bot_id) as n from lessons where bot_id is not null and text = ?", text)?.n ?? 0);
  }

  deleteLesson(id: number): void {
    this.run("delete from lessons where id = ?", id);
  }

  // ── The ledger ────────────────────────────────────────────────────────────

  ledgerRow(botId: string, playerId: string): LedgerRow | null {
    const r = this.one("select * from ledger where bot_id = ? and player_id = ?", botId, playerId);
    return r ? ledgerFromRow(r) : null;
  }

  ledger(botId: string): LedgerRow[] {
    return this.all("select * from ledger where bot_id = ? order by grudge desc, updated_tick desc", botId).map(ledgerFromRow);
  }

  saveLedger(row: LedgerRow): void {
    this.run(
      `insert into ledger (bot_id, player_id, name, note, grudge, last_attack_tick, my_attacks, last_scout, last_scout_tick, updated_tick)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       on conflict (bot_id, player_id) do update set
         name = excluded.name, note = excluded.note, grudge = excluded.grudge,
         last_attack_tick = excluded.last_attack_tick, my_attacks = excluded.my_attacks,
         last_scout = excluded.last_scout, last_scout_tick = excluded.last_scout_tick,
         updated_tick = excluded.updated_tick`,
      row.botId,
      row.playerId,
      row.name,
      row.note.slice(0, 400),
      row.grudge,
      row.lastAttackTick,
      row.myAttacks,
      row.lastScout ? JSON.stringify(row.lastScout) : null,
      row.lastScoutTick,
      row.updatedTick,
    );
  }

  // ── Appointments ──────────────────────────────────────────────────────────

  addAppointment(a: Appointment): void {
    this.run(
      "insert or replace into appointments (id, bot_id, at_tick, kind, payload, done) values (?, ?, ?, ?, ?, 0)",
      a.id,
      a.botId,
      a.atTick,
      a.kind,
      JSON.stringify(a.payload),
    );
  }

  /** Open appointments, soonest first. */
  appointments(botId: string): Appointment[] {
    return this.all("select * from appointments where bot_id = ? and done = 0 order by at_tick", botId).map((r) => ({
      id: String(r.id),
      botId: String(r.bot_id),
      atTick: Number(r.at_tick),
      kind: String(r.kind),
      payload: JSON.parse(String(r.payload)) as Record<string, unknown>,
    }));
  }

  finishAppointment(id: string): void {
    this.run("update appointments set done = 1 where id = ?", id);
  }

  // ── Expectations ──────────────────────────────────────────────────────────

  addExpectation(botId: string, what: string, madeTick: number, byTick: number): void {
    this.run(
      "insert into expectations (bot_id, what, made_tick, by_tick) values (?, ?, ?, ?)",
      botId,
      what.slice(0, 240),
      madeTick,
      byTick,
    );
  }

  /** Expectations whose time has come and which nobody has judged yet. */
  dueExpectations(botId: string, tick: number): ExpectationRow[] {
    return this.all(
      "select * from expectations where bot_id = ? and outcome is null and by_tick <= ? order by id limit 6",
      botId,
      tick,
    ).map((r) => ({
      id: Number(r.id),
      botId: String(r.bot_id),
      what: String(r.what),
      madeTick: Number(r.made_tick),
      byTick: Number(r.by_tick),
      outcome: (r.outcome as string) ?? null,
    }));
  }

  judgeExpectation(id: number, outcome: string): void {
    this.run("update expectations set outcome = ? where id = ?", outcome.slice(0, 120), id);
  }

  // ── Small facts ───────────────────────────────────────────────────────────

  get<T>(botId: string, key: string, fallback: T): T {
    const r = this.one("select value from kv where bot_id = ? and key = ?", botId, key);
    if (!r) return fallback;
    try {
      return JSON.parse(String(r.value)) as T;
    } catch {
      return fallback;
    }
  }

  set(botId: string, key: string, value: unknown): void {
    this.run(
      "insert into kv (bot_id, key, value) values (?, ?, ?) on conflict (bot_id, key) do update set value = excluded.value",
      botId,
      key,
      JSON.stringify(value),
    );
  }

  queue(botId: string): QueueItem[] {
    return this.get<QueueItem[]>(botId, "queue", []);
  }

  // ── Spend ─────────────────────────────────────────────────────────────────

  addSpend(day: string, botId: string, tokensIn: number, tokensOut: number): void {
    this.run(
      `insert into spend (day, bot_id, tokens_in, tokens_out, calls) values (?, ?, ?, ?, 1)
       on conflict (day, bot_id) do update set
         tokens_in = tokens_in + excluded.tokens_in, tokens_out = tokens_out + excluded.tokens_out, calls = calls + 1`,
      day,
      botId,
      tokensIn,
      tokensOut,
    );
  }

  spendOn(day: string, botId?: string): { tokensIn: number; tokensOut: number; calls: number } {
    const r = botId
      ? this.one("select sum(tokens_in) a, sum(tokens_out) b, sum(calls) c from spend where day = ? and bot_id = ?", day, botId)
      : this.one("select sum(tokens_in) a, sum(tokens_out) b, sum(calls) c from spend where day = ?", day);
    return { tokensIn: Number(r?.a ?? 0), tokensOut: Number(r?.b ?? 0), calls: Number(r?.c ?? 0) };
  }

  // ── The era turns ─────────────────────────────────────────────────────────

  /**
   * Clear what belonged to the age that ended. Lessons and character carry
   * over; the plan, the ledger and the history do not.
   */
  clearEra(botId: string): void {
    for (const t of ["sessions", "digests", "ledger", "appointments", "expectations", "kv"]) {
      this.run(`delete from ${t} where bot_id = ?`, botId);
    }
  }
}
