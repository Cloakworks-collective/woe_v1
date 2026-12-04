// From a person to an empire.
//
// WHO is asking is lib/server/identity.ts — a Supabase session, an API key, or
// the dev cookie, all reduced to one Actor. This file answers the next
// question: which account is that, and which empire does it rule this age.
//
// The split between the two is the point. `eraReset` replaces the world, so an
// empire cannot be an identity; the account is the person who keeps founding
// them, and it is what makes "one empire per account per age" a rule that can
// exist at all. What the account HAS is layered on top and is not identity:
//
//   • a forum handle — claimed once, kept forever (lib/server/accounts.ts)
//   • an empire      — one per age, named and raced afresh each time

import type { NextRequest } from "next/server";
import { ensureAccount, type Account } from "./accounts";
import { impersonatedPlayerId } from "./admin";
import { requestActor, sessionActor, signOut } from "./identity";
import type { World } from "./store";

export async function clearSession(): Promise<void> {
  await signOut();
}

export async function currentAccountId(): Promise<string | null> {
  return (await sessionActor())?.accountId ?? null;
}

/**
 * The signed-in account, or null. Never redirects — a stranger is a normal
 * state on the forum, and the game's own pages decide what to do about it.
 *
 * Creates the account row on first sight: Supabase owns sign-in, so a valid
 * session is the first this side ever hears of a new person.
 */
export async function currentAccount(): Promise<Account | null> {
  const actor = await sessionActor();
  if (!actor) return null;
  return ensureAccount(actor.accountId, actor.verified);
}

// ── Account → empire ───────────────────────────────────────────────────────

/**
 * The empire this account holds in THIS age, if any.
 *
 * Deliberately a scan rather than an index: the world is one JSON document that
 * is already fully in memory by the time anyone asks, and an index would be a
 * second copy of the same fact to keep honest across every founding, ban and
 * era reset. A few hundred empires is nothing to scan.
 */
export function playerIdForAccount(world: World, accountId: string): string | null {
  for (const p of Object.values(world.players)) {
    if (p.accountId === accountId) return p.id;
  }
  return null;
}

/**
 * Who is playing, resolved through the account.
 *
 * Returns null both for "not signed in" and for "signed in but has not founded
 * an empire this age" — two states that look the same to every caller, because
 * the answer to both is the same page.
 */
export async function currentPlayerId(world: World): Promise<string | null> {
  // Impersonation is checked HERE and not only in getGame, because commands
  // resolve the actor through this function. Split the two and the console
  // would render one empire's pages while its buttons spent another empire's
  // gold — the worst possible failure for a tool whose whole job is to look at
  // somebody else's game.
  const worn = await impersonatedPlayerId();
  if (worn && world.players[worn]) return worn;
  const accountId = await currentAccountId();
  if (!accountId) return null;
  return playerIdForAccount(world, accountId);
}

/**
 * The empire behind an API request: an API key if one is presented, else the
 * browser session. The one auth entrypoint for API routes. Banished empires
 * resolve to null everywhere.
 */
export async function resolvePlayerId(req: NextRequest, world: World): Promise<string | null> {
  const actor = await requestActor(req);
  // A key names its account outright; only a browser session can be wearing
  // another throne from the admin console.
  const id =
    actor?.via === "key" ? playerIdForAccount(world, actor.accountId) : await currentPlayerId(world);
  if (!id || world.players[id]?.banned) return null;
  return id;
}
