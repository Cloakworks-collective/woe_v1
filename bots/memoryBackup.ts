// The bot server's memory lives in a local SQLite file while it runs
// (bots/db.ts: fast, synchronous, used from every playbook). This keeps that
// file in Postgres: restored at boot when the disk is empty (a fresh deploy),
// saved every minute and on shutdown. Off without DATABASE_URL.
//
// A crash loses at most the last minute of memory, which costs a bot a little
// recall, never the game anything.

import fs from "node:fs";
import path from "node:path";
import { Client } from "pg";
import type { Store } from "./db";

export const BACKUP_EVERY_MS = 60_000;

async function withClient<T>(fn: (c: Client) => Promise<T>): Promise<T> {
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}

export const backupEnabled = (dbPath: string): boolean => Boolean(process.env.DATABASE_URL) && dbPath !== ":memory:";

/** Before the Store opens: bring the saved memory back if the disk has none. */
export async function restoreMemory(dbPath: string, log: (m: string) => void): Promise<void> {
  if (!backupEnabled(dbPath) || fs.existsSync(dbPath)) return;
  const row = await withClient((c) => c.query<{ data: Buffer; saved_at: string }>("select data, saved_at from bot_memory where id = 'main'"));
  const saved = row.rows[0];
  if (!saved) return log("no saved bot memory — starting fresh");
  fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
  fs.writeFileSync(dbPath, saved.data);
  log(`bot memory restored from Postgres (${saved.data.length} bytes, saved ${saved.saved_at})`);
}

/** Save a consistent copy of the memory to Postgres. */
export async function saveMemory(db: Store, dbPath: string): Promise<number> {
  if (!backupEnabled(dbPath)) return 0;
  const tmp = `${path.resolve(dbPath)}.backup`;
  fs.rmSync(tmp, { force: true });
  db.snapshotTo(tmp); // VACUUM INTO: a consistent, compact copy
  const data = fs.readFileSync(tmp);
  fs.rmSync(tmp, { force: true });
  await withClient((c) =>
    c.query(
      `insert into bot_memory (id, data, bytes, saved_at) values ('main', $1, $2, now())
       on conflict (id) do update set data = excluded.data, bytes = excluded.bytes, saved_at = now()`,
      [data, data.length],
    ),
  );
  return data.length;
}
