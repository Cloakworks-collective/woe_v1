// The Royal Charter, held by the ACCOUNT (spec/premium.md).
//
// A purchase is one age (for the age open when it was bought) or lifetime
// (every age). An empire holds the Charter when its account owns lifetime, or a
// paid purchase for the empire's age. The engine still reads `player.premium`;
// `syncCharter` keeps that flag in step with this table, and is called
// whenever the answer can change: a purchase lands or is refunded, the admin
// grants or revokes, an empire is founded or claimed.
//
// Two stores, like accounts: the `purchases` table (migration 0009) when
// Supabase is configured, a JSON file under data/ otherwise.

import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { getDb, type World } from "./store";

export type PurchaseKind = "age" | "lifetime";
export type PurchaseSource = "stripe" | "emulator" | "admin";
export type PurchaseStatus = "paid" | "refunded" | "revoked";

export interface Purchase {
  id: string;
  accountId: string;
  kind: PurchaseKind;
  /** The age it was bought for; null for lifetime. */
  ageId: string | null;
  amountCents: number;
  currency: string;
  source: PurchaseSource;
  status: PurchaseStatus;
  stripeSession: string | null;
  stripePayment: string | null;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

interface Row {
  id: string;
  account_id: string;
  kind: PurchaseKind;
  age_id: string | null;
  amount_cents: number;
  currency: string;
  source: PurchaseSource;
  status: PurchaseStatus;
  stripe_session: string | null;
  stripe_payment: string | null;
  note: string | null;
  created_at: string;
  updated_at: string;
}

const fromRow = (r: Row): Purchase => ({
  id: r.id,
  accountId: r.account_id,
  kind: r.kind,
  ageId: r.age_id,
  amountCents: r.amount_cents,
  currency: r.currency,
  source: r.source,
  status: r.status,
  stripeSession: r.stripe_session,
  stripePayment: r.stripe_payment,
  note: r.note,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const toRow = (p: Purchase): Row => ({
  id: p.id,
  account_id: p.accountId,
  kind: p.kind,
  age_id: p.ageId,
  amount_cents: p.amountCents,
  currency: p.currency,
  source: p.source,
  status: p.status,
  stripe_session: p.stripeSession,
  stripe_payment: p.stripePayment,
  note: p.note,
  created_at: p.createdAt,
  updated_at: p.updatedAt,
});

// ── The file store (local development, tests) ──────────────────────────────

const file = () => path.join(process.cwd(), "data", "purchases.json");

function readAll(): Purchase[] {
  try {
    return JSON.parse(fs.readFileSync(file(), "utf8")) as Purchase[];
  } catch {
    return [];
  }
}

function writeAll(all: Purchase[]): void {
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  const tmp = file() + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(all, null, 2));
  fs.renameSync(tmp, file());
}

// ── Reading ────────────────────────────────────────────────────────────────

/** Every purchase of one account, newest first. */
export async function purchasesOf(accountId: string): Promise<Purchase[]> {
  const sb = getDb();
  if (sb) {
    const { data, error } = await sb.from("purchases").select("*").eq("account_id", accountId).order("created_at", { ascending: false });
    if (error) throw new Error(`purchases: ${error.message}`);
    return (data as Row[]).map(fromRow);
  }
  return readAll()
    .filter((p) => p.accountId === accountId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Every purchase, newest first — the admin's ledger. */
export async function allPurchases(limit = 500): Promise<Purchase[]> {
  const sb = getDb();
  if (sb) {
    const { data, error } = await sb.from("purchases").select("*").order("created_at", { ascending: false }).limit(limit);
    if (error) throw new Error(`purchases: ${error.message}`);
    return (data as Row[]).map(fromRow);
  }
  return readAll().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
}

/** What an account holds, worked out from its purchases. */
export interface Entitlement {
  lifetime: boolean;
  /** Age ids it holds the Charter for, one purchase at a time. */
  ages: string[];
}

export function entitlementOf(purchases: Purchase[]): Entitlement {
  const live = purchases.filter((p) => p.status === "paid");
  return {
    lifetime: live.some((p) => p.kind === "lifetime"),
    ages: [...new Set(live.filter((p) => p.kind === "age" && p.ageId).map((p) => p.ageId!))],
  };
}

/** Does this account hold the Charter in this age? */
export const holdsCharter = (e: Entitlement, ageId: string | undefined): boolean =>
  e.lifetime || (ageId !== undefined && e.ages.includes(ageId));

export async function accountHasCharter(accountId: string, ageId: string | undefined): Promise<boolean> {
  return holdsCharter(entitlementOf(await purchasesOf(accountId)), ageId);
}

// ── Writing ────────────────────────────────────────────────────────────────

export interface NewPurchase {
  accountId: string;
  kind: PurchaseKind;
  ageId: string | null;
  amountCents: number;
  source: PurchaseSource;
  stripeSession?: string | null;
  stripePayment?: string | null;
  note?: string | null;
}

/**
 * Record a purchase. A Stripe purchase is recorded ONCE per Checkout Session:
 * the webhook and the return from Checkout both call this, in either order,
 * and the second finds the first. Returns the purchase as stored.
 */
export async function recordPurchase(n: NewPurchase): Promise<Purchase> {
  if (n.kind === "age" && !n.ageId) throw new Error("An age purchase names its age.");
  const now = new Date().toISOString();
  const p: Purchase = {
    id: randomUUID(),
    accountId: n.accountId,
    kind: n.kind,
    ageId: n.kind === "age" ? n.ageId : null,
    amountCents: n.amountCents,
    currency: "usd",
    source: n.source,
    status: "paid",
    stripeSession: n.stripeSession ?? null,
    stripePayment: n.stripePayment ?? null,
    note: n.note ?? null,
    createdAt: now,
    updatedAt: now,
  };
  const sb = getDb();
  if (sb) {
    if (p.stripeSession) {
      const { data } = await sb.from("purchases").select("*").eq("stripe_session", p.stripeSession).maybeSingle();
      if (data) return fromRow(data as Row);
    }
    const { error } = await sb.from("purchases").insert(toRow(p));
    if (error) {
      // Two deliveries racing on the same session: the unique index lets one in.
      if (error.code === "23505" && p.stripeSession) {
        const { data } = await sb.from("purchases").select("*").eq("stripe_session", p.stripeSession).single();
        return fromRow(data as Row);
      }
      throw new Error(`purchases: ${error.message}`);
    }
    return p;
  }
  const all = readAll();
  const same = p.stripeSession ? all.find((x) => x.stripeSession === p.stripeSession) : undefined;
  if (same) return same;
  all.push(p);
  writeAll(all);
  return p;
}

/** Change a purchase's status: a refund (by its Stripe payment) or an admin revoke (by id). */
async function setStatus(match: { id?: string; stripePayment?: string }, status: PurchaseStatus): Promise<Purchase[]> {
  const now = new Date().toISOString();
  const sb = getDb();
  if (sb) {
    let q = sb.from("purchases").update({ status, updated_at: now });
    q = match.id ? q.eq("id", match.id) : q.eq("stripe_payment", match.stripePayment!);
    const { data, error } = await q.select("*");
    if (error) throw new Error(`purchases: ${error.message}`);
    return (data as Row[]).map(fromRow);
  }
  const all = readAll();
  const hit = all.filter((p) => (match.id ? p.id === match.id : p.stripePayment === match.stripePayment));
  for (const p of hit) {
    p.status = status;
    p.updatedAt = now;
  }
  writeAll(all);
  return hit;
}

/** A Stripe refund: the purchases paid with that payment are refunded. */
export const refundPayment = (stripePayment: string) => setStatus({ stripePayment }, "refunded");
/** The admin takes back one purchase or grant. */
export const revokePurchase = (id: string) => setStatus({ id }, "revoked");

// ── Keeping the empire in step ─────────────────────────────────────────────

/**
 * Set the Charter on this account's empire in the open age to what its
 * purchases say. Safe to call any time; does nothing when there is no empire
 * or the flag is already right. The flag is changed through the command
 * pipeline (`grantCharter` / `revokeCharter`), so it lands like any write.
 */
export async function syncCharter(accountId: string): Promise<void> {
  // Imported here, not at the top: the pipeline imports half the server.
  const { getWorld } = await import("./world");
  const { runCommand } = await import("./pipeline");
  const world: World = await getWorld();
  const p = Object.values(world.players).find((x) => x.accountId === accountId);
  if (!p) return;
  // The age from the ages table: a world adopted from before ages existed
  // carries no ageId of its own.
  const { currentOpenAge, charterForAll } = await import("./ages");
  const age = await currentOpenAge();
  const ageId = age?.id ?? world.meta.ageId;
  // "Charter for all" covers every verified human; guests and AI rulers are
  // left to their own purchases (they have none).
  let forAll = false;
  if (charterForAll(age) && !p.isAgent) {
    const { findAccount } = await import("./accounts");
    const account = await findAccount(accountId);
    forAll = Boolean(account?.verifiedAt && account.kind === "human");
  }
  const should = forAll || (await accountHasCharter(accountId, ageId));
  if (Boolean(p.premium) === should) return;
  await runCommand(p.id, should ? "grantCharter" : "revokeCharter", {});
}
