// API keys — every credential that is not a browser session.
//
// One table, three kinds (spec/auth.md §5):
//
//   player    woe_…        minted by a verified player; opens their own empire
//   agent     woe_agent_…  minted when a bot empire is founded; opens that bot
//   operator  woe_op_…     minted by the admin; founds and retires its bots
//
// Only the SHA-256 of a key is stored, so a leak of this table is not a leak
// of anyone's login. Plain SHA-256 rather than a slow password hash on purpose:
// a key is 160 bits of randomness, not something a human chose, so there is
// nothing for a fast hash to help an attacker guess — and it is checked on
// every API request.
//
// No key ever signs in to the web UI. The browser session is always Supabase's.

import fs from "node:fs";
import path from "node:path";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { getSupabaseClient } from "./store";

export type KeyKind = "player" | "agent" | "operator";

export interface ApiKey {
  id: string;
  kind: KeyKind;
  /** player / agent keys: the account they open. */
  accountId?: string;
  /** operator keys: the operator they act as. */
  operatorId?: string;
  label?: string;
  createdAt: string;
  lastUsedAt?: string;
  revokedAt?: string;
}

const PREFIX: Record<KeyKind, string> = { player: "woe_", agent: "woe_agent_", operator: "woe_op_" };

export const hashKey = (key: string): string => createHash("sha256").update(key).digest("hex");

/** 160 bits. The prefix makes a stray one recognisable in a log or a paste. */
export function newKeySecret(kind: KeyKind): string {
  return `${PREFIX[kind]}${randomBytes(20).toString("hex")}`;
}

// ── File store (zero-setup dev) ─────────────────────────────────────────────

type StoredKey = ApiKey & { keyHash: string };
const FILE = () => path.join(process.cwd(), "data", "keys.json");
const g = globalThis as unknown as { __woeKeys?: StoredKey[] };

function readFile(): StoredKey[] {
  if (g.__woeKeys) return g.__woeKeys;
  try {
    g.__woeKeys = JSON.parse(fs.readFileSync(FILE(), "utf8")) as StoredKey[];
  } catch {
    g.__woeKeys = [];
  }
  return g.__woeKeys;
}

function writeFile(keys: StoredKey[]): void {
  g.__woeKeys = keys;
  fs.mkdirSync(path.dirname(FILE()), { recursive: true });
  fs.writeFileSync(FILE() + ".tmp", JSON.stringify(keys, null, 2));
  fs.renameSync(FILE() + ".tmp", FILE());
}

type Row = Record<string, unknown>;
const fromRow = (r: Row): ApiKey => ({
  id: String(r.id),
  kind: r.kind as KeyKind,
  accountId: (r.account_id as string) ?? undefined,
  operatorId: (r.operator_id as string) ?? undefined,
  label: (r.label as string) ?? undefined,
  createdAt: String(r.created_at),
  lastUsedAt: (r.last_used_at as string) ?? undefined,
  revokedAt: (r.revoked_at as string) ?? undefined,
});

// ── Operations ──────────────────────────────────────────────────────────────

/** Mint a key. The secret is returned ONCE, here, and is not recoverable. */
export async function mintKey(k: {
  kind: KeyKind;
  accountId?: string;
  operatorId?: string;
  label?: string;
}): Promise<{ key: ApiKey; secret: string }> {
  const secret = newKeySecret(k.kind);
  const keyHash = hashKey(secret);
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb
      .from("api_keys")
      .insert({
        key_hash: keyHash,
        kind: k.kind,
        account_id: k.accountId ?? null,
        operator_id: k.operatorId ?? null,
        label: k.label ?? null,
      })
      .select("*")
      .single();
    if (error) throw new Error(`api_keys: ${error.message}`);
    return { key: fromRow(data), secret };
  }
  const stored: StoredKey = {
    id: randomUUID(),
    kind: k.kind,
    accountId: k.accountId,
    operatorId: k.operatorId,
    label: k.label,
    createdAt: new Date().toISOString(),
    keyHash,
  };
  writeFile([...readFile(), stored]);
  const { keyHash: _hash, ...key } = stored;
  return { key, secret };
}

/** How stale `last_used_at` may get before a request bothers to rewrite it. */
const TOUCH_AFTER_MS = 10 * 60 * 1000;

/**
 * Resolve a presented secret to its live key, or null.
 *
 * Revoked keys resolve to null. Whether an AGENT key's operator has been
 * revoked is the caller's check (identity.ts), because that is the rule that
 * makes revoking an operator disable every bot it founded with no fan-out.
 */
export async function findKey(secret: string): Promise<ApiKey | null> {
  const s = secret.trim();
  if (!s.startsWith("woe_")) return null; // a blank box or a pasted password never reaches the table
  const keyHash = hashKey(s);
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb.from("api_keys").select("*").eq("key_hash", keyHash).maybeSingle();
    if (error) throw new Error(`api_keys: ${error.message}`);
    if (!data || data.revoked_at) return null;
    const key = fromRow(data);
    if (Date.now() - new Date(key.lastUsedAt ?? 0).getTime() > TOUCH_AFTER_MS) {
      // Best-effort: a missed stamp costs an admin a slightly stale column.
      void sb.from("api_keys").update({ last_used_at: new Date().toISOString() }).eq("id", key.id).then(() => {});
    }
    return key;
  }
  const hit = readFile().find((k) => k.keyHash === keyHash && !k.revokedAt);
  if (!hit) return null;
  const { keyHash: _hash, ...key } = hit;
  return key;
}

export async function listKeysForAccount(accountId: string): Promise<ApiKey[]> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb
      .from("api_keys")
      .select("*")
      .eq("account_id", accountId)
      .is("revoked_at", null)
      .order("created_at", { ascending: false });
    if (error) throw new Error(`api_keys: ${error.message}`);
    return (data ?? []).map(fromRow);
  }
  return readFile()
    .filter((k) => k.accountId === accountId && !k.revokedAt)
    .map(({ keyHash: _hash, ...key }) => key);
}

/** Revoke one key. `ownerAccountId` scopes it, so a player can only kill their own. */
export async function revokeKey(id: string, ownerAccountId?: string): Promise<void> {
  const now = new Date().toISOString();
  const sb = getSupabaseClient();
  if (sb) {
    let q = sb.from("api_keys").update({ revoked_at: now }).eq("id", id);
    if (ownerAccountId) q = q.eq("account_id", ownerAccountId);
    const { error } = await q;
    if (error) throw new Error(`api_keys: ${error.message}`);
    return;
  }
  const keys = readFile();
  for (const k of keys) {
    if (k.id === id && (!ownerAccountId || k.accountId === ownerAccountId)) k.revokedAt = now;
  }
  writeFile(keys);
}
