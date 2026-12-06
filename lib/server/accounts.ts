// What OUTLIVES an age: the accounts. (Who may SIGN IN to an account is
// lib/server/identity.ts.) Supabase when the keys exist, a JSON file otherwise —
// the same two-mode shape the world store uses, so `npm run dev` works with no
// cloud project.
//
// Deliberately NOT the world blob. `eraReset` replaces the whole world, so the
// world can hold an EMPIRE but never an identity: an empire is a thing you have
// for one age, and the account is the person who keeps having them.

import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { getSupabaseClient } from "./store";

export type AccountKind = "human" | "agent";

export interface Account {
  /** For a human this IS their Supabase user id, so a session names its
   *  account with no lookup. An agent has no Supabase user and gets its own. */
  id: string;
  kind: AccountKind;
  /**
   * When the first real identity (Google, Discord, email) was attached.
   *
   * Undefined = a GUEST. Kept on the row rather than read off the session,
   * because an API-key request carries no session to read it from.
   */
  verifiedAt?: string;
  /** Agents only: the operator that founded this bot (spec/auth.md §5). */
  operatorId?: string;
  createdAt: string;
  lastSeenAt?: string;
}

interface AccountFile {
  accounts: Account[];
}

const DATA_DIR = path.join(process.cwd(), "data");
// Named for the forum this store was first built for. The forum is gone; the
// file name stays, because local accounts already live in it.
const FILE = path.join(DATA_DIR, "forum.json");

const g = globalThis as unknown as { __woeForum?: AccountFile };

function readFile(): AccountFile {
  if (g.__woeForum) return g.__woeForum;
  try {
    g.__woeForum = JSON.parse(fs.readFileSync(FILE, "utf8")) as AccountFile;
  } catch {
    g.__woeForum = { accounts: [] };
  }
  // A file written before accounts existed has no `accounts` key at all.
  g.__woeForum!.accounts ??= [];
  return g.__woeForum!;
}

function writeFile(f: AccountFile): void {
  g.__woeForum = f;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(f, null, 2));
  fs.renameSync(tmp, FILE);
}

const usingSupabase = () => getSupabaseClient() !== null;

/** The account tables live in their own migration (0004_accounts.sql), which
 *  a deployment can easily not have run yet — named so the error says so. */
class AccountSchemaMissing extends Error {
  constructor() {
    super("The account tables have not been created yet (run the 0004 and 0005 migrations).");
    this.name = "AccountSchemaMissing";
  }
}

/** Turn PostgREST's "relation does not exist" into something we can render. */
function fail(message: string): never {
  if (/could not find the table|does not exist|schema cache/i.test(message)) {
    throw new AccountSchemaMissing();
  }
  throw new Error(`accounts: ${message}`);
}

// ── Row mapping ─────────────────────────────────────────────────────────────
// Postgres is snake_case and the app is camelCase; keep the translation in one
// place so no caller ever has to think about it.

type Row = Record<string, unknown>;
const accountFromRow = (r: Row): Account => ({
  id: String(r.id),
  kind: r.kind === "agent" ? "agent" : "human",
  verifiedAt: (r.verified_at as string) ?? undefined,
  operatorId: (r.operator_id as string) ?? undefined,
  createdAt: String(r.created_at),
  lastSeenAt: (r.last_seen_at as string) ?? undefined,
});
// ── Accounts ────────────────────────────────────────────────────────────────

export async function findAccount(id: string): Promise<Account | null> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb.from("accounts").select("*").eq("id", id).maybeSingle();
    if (error) fail(error.message);
    return data ? accountFromRow(data) : null;
  }
  return readFile().accounts.find((a) => a.id === id) ?? null;
}

export async function listAccounts(): Promise<Account[]> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb.from("accounts").select("*").order("created_at", { ascending: false });
    if (error) fail(error.message);
    return (data ?? []).map(accountFromRow);
  }
  return [...readFile().accounts].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * A brand-new account.
 *
 * The caller supplies the id: for a human it is the Supabase user id the
 * session already carries, for an agent a fresh one.
 */
export async function createAccount(a: {
  id?: string;
  kind?: AccountKind;
  verified?: boolean;
  operatorId?: string;
}): Promise<Account> {
  const now = new Date().toISOString();
  const account: Account = {
    id: a.id ?? randomUUID(),
    kind: a.kind ?? "human",
    verifiedAt: a.verified ? now : undefined,
    operatorId: a.operatorId,
    createdAt: now,
  };
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb
      .from("accounts")
      .insert({
        id: account.id,
        kind: account.kind,
        verified_at: account.verifiedAt ?? null,
        operator_id: account.operatorId ?? null,
      })
      .select("*")
      .single();
    if (error) fail(error.message);
    return accountFromRow(data);
  }
  const f = readFile();
  f.accounts.push(account);
  writeFile(f);
  return account;
}

/**
 * The account behind a signed-in person, created on first sight.
 *
 * Supabase owns sign-in, so the first we hear of a new user is a valid session
 * arriving. `verified` is what the session says right now; it only ever moves
 * one way here — a guest who has since attached a real identity is stamped
 * verified, and nothing un-verifies an account.
 */
export async function ensureAccount(id: string, verified: boolean): Promise<Account> {
  const existing = await findAccount(id);
  if (!existing) {
    try {
      return await createAccount({ id, verified });
    } catch (e) {
      // Two requests from one fresh session race to create the row; the loser
      // hits the primary key. The row it wanted exists, so read it back.
      const again = await findAccount(id);
      if (again) return again;
      throw e;
    }
  }
  if (verified && !existing.verifiedAt) {
    const now = new Date().toISOString();
    const sb = getSupabaseClient();
    if (sb) {
      const { error } = await sb.from("accounts").update({ verified_at: now }).eq("id", id);
      if (error) fail(error.message);
    } else {
      const f = readFile();
      const a = f.accounts.find((x) => x.id === id);
      if (a) a.verifiedAt = now;
      writeFile(f);
    }
    return { ...existing, verifiedAt: now };
  }
  return existing;
}

/** Remove an account outright — a guest whose kingdom was claimed by a real
 *  account, or whose 72 hours ran out. */
export async function deleteAccount(id: string): Promise<void> {
  const sb = getSupabaseClient();
  if (sb) {
    const { error } = await sb.from("accounts").delete().eq("id", id);
    if (error) fail(error.message);
    return;
  }
  const f = readFile();
  f.accounts = f.accounts.filter((a) => a.id !== id);
  writeFile(f);
}

export async function touchAccount(id: string): Promise<void> {
  const now = new Date().toISOString();
  const sb = getSupabaseClient();
  if (sb) {
    await sb.from("accounts").update({ last_seen_at: now }).eq("id", id);
    return;
  }
  const f = readFile();
  const a = f.accounts.find((x) => x.id === id);
  if (a) a.lastSeenAt = now;
  writeFile(f);
}

export async function accountStoreMode(): Promise<"supabase" | "file"> {
  return usingSupabase() ? "supabase" : "file";
}
