// WHO IS ASKING — the one place that question is answered.
//
// Three credentials can answer it, and every caller gets the same shape back
// whichever one it was:
//
//   a Supabase session   every human in a browser — guests included, as
//                        Supabase anonymous users (spec/auth.md §3)
//   an API key           the CLI, and agents (lib/server/apiKeys.ts)
//   the dev cookie       zero-setup local development ONLY: no Supabase keys
//                        and not a production build
//
// Nothing else in the codebase reads a session cookie or a bearer header.
// lib/server/auth.ts turns an Actor into an empire; pages and routes use that.

import { cache } from "react";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { supabaseAuthEnabled } from "../supabase/env";
import { authServerClient } from "../supabase/server";
import { findAccount, type AccountKind } from "./accounts";
import { findKey } from "./apiKeys";
import { operatorIsLive } from "./operators";

export interface Actor {
  accountId: string;
  kind: AccountKind;
  /** False = a guest: an account with no real identity attached yet. */
  verified: boolean;
  via: "session" | "key" | "dev";
}

// ── The dev bypass ──────────────────────────────────────────────────────────

const DEV_COOKIE = "woe_dev_account";

/**
 * Whether the plain-cookie dev login is available.
 *
 * It names an account by id with no proof at all, which is exactly as unsafe
 * as it sounds — so it exists only where there is no Supabase to ask AND the
 * build is not a production one. Either condition failing turns it off; a
 * production deploy that forgot its Supabase keys gets no login rather than an
 * open one.
 */
export const devAuthEnabled = (): boolean =>
  !supabaseAuthEnabled() && process.env.NODE_ENV !== "production";

export async function devSignIn(accountId: string): Promise<void> {
  if (!devAuthEnabled()) throw new Error("The dev login is not available here.");
  (await cookies()).set(DEV_COOKIE, accountId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}

// ── Browser ─────────────────────────────────────────────────────────────────

/**
 * The person behind this request's browser session, or null.
 *
 * `getClaims` checks the token's signature against the project's public key
 * locally — no call to Supabase per page. The account id IS the Supabase user
 * id, and whether they are a guest is a claim in the token, so this touches no
 * database at all on the hot path.
 */
export const sessionActor = cache(async (): Promise<Actor | null> => {
  const sb = await authServerClient();
  if (sb) {
    const { data } = await sb.auth.getClaims();
    const claims = data?.claims;
    if (!claims?.sub) return null;
    return {
      accountId: claims.sub,
      kind: "human",
      verified: claims.is_anonymous !== true,
      via: "session",
    };
  }
  if (!devAuthEnabled()) return null;
  const id = (await cookies()).get(DEV_COOKIE)?.value;
  if (!id) return null;
  const account = await findAccount(id);
  if (!account) return null;
  return { accountId: id, kind: account.kind, verified: Boolean(account.verifiedAt), via: "dev" };
});

/** End the browser session, whichever kind it is. */
export async function signOut(): Promise<void> {
  const sb = await authServerClient();
  if (sb) await sb.auth.signOut({ scope: "local" });
  (await cookies()).delete(DEV_COOKIE);
}

// ── API keys ────────────────────────────────────────────────────────────────

/** The presented bearer secret, or "" — `Authorization: Bearer` or `X-Realm-Token`. */
export function bearerOf(req: NextRequest): string {
  const header = req.headers.get("authorization") ?? "";
  return header.startsWith("Bearer ") ? header.slice(7).trim() : (req.headers.get("x-realm-token") ?? "").trim();
}

/**
 * The account a player or agent key opens, or null.
 *
 * An agent key is live only while its operator is: that single check is what
 * lets revoking an operator disable every bot it founded. Operator keys are
 * not actors — they cannot play — and resolve to null here.
 */
export async function keyActor(secret: string): Promise<Actor | null> {
  const key = await findKey(secret);
  if (!key || key.kind === "operator" || !key.accountId) return null;
  const account = await findAccount(key.accountId);
  if (!account) return null;
  if (key.kind === "agent") {
    if (account.kind !== "agent" || !account.operatorId) return null;
    if (!(await operatorIsLive(account.operatorId))) return null;
    return { accountId: account.id, kind: "agent", verified: true, via: "key" };
  }
  if (account.kind !== "human") return null;
  return { accountId: account.id, kind: "human", verified: Boolean(account.verifiedAt), via: "key" };
}

/**
 * Who is making this API request.
 *
 * A presented key is the whole answer: a bad one is a refusal, never a quiet
 * fall-through to whatever cookie the caller also happens to carry.
 */
export async function requestActor(req: NextRequest): Promise<Actor | null> {
  const secret = bearerOf(req);
  return secret ? keyActor(secret) : sessionActor();
}
