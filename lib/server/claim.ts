// "Save your kingdom" — carrying a guest's empire across a sign-in.
//
// Signing in with Google, Discord or an email code REPLACES the browser's
// session: the guest's anonymous user goes out and the real account comes in.
// Something has to remember, across that swap, which guest was sitting there —
// or the kingdom they built is left behind with nobody able to reach it.
//
// That something is a short-lived cookie naming the guest account, signed so
// it cannot be forged. It is set while the guest is still the proven session
// (beginSave), and spent the moment the real account arrives (completeSignIn).
// Without the signature, anyone could write a cookie naming someone ELSE's
// guest account and walk off with their kingdom.

import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

const COOKIE = "woe_claim";
const TTL_MS = 15 * 60 * 1000; // long enough for a provider's consent screen or an emailed code

/**
 * The signing key. `AUTH_COOKIE_SECRET` if set; otherwise the Better Auth
 * secret, which every deployment already has and which never leaves the
 * server — so there is no extra secret to remember to set.
 * In zero-setup dev there is nothing worth forging, and a fixed key will do.
 */
function key(): string {
  return (
    process.env.AUTH_COOKIE_SECRET ||
    process.env.BETTER_AUTH_SECRET ||
    (process.env.NODE_ENV !== "production" ? "woe-dev-claim-key" : "")
  );
}

const sign = (payload: string): string => createHmac("sha256", key()).update(`claim:${payload}`).digest("hex");

export function encodeClaim(guestAccountId: string, now = Date.now()): string {
  const payload = `${guestAccountId}.${now + TTL_MS}`;
  return `${payload}.${sign(payload)}`;
}

/** The guest account a claim names, or null if it is forged, malformed or stale. */
export function decodeClaim(value: string | undefined, now = Date.now()): string | null {
  if (!value || !key()) return null;
  const [guestAccountId, expires, mac] = value.split(".");
  if (!guestAccountId || !expires || !mac) return null;
  const want = Buffer.from(sign(`${guestAccountId}.${expires}`));
  const got = Buffer.from(mac);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  if (!(Number(expires) > now)) return null;
  return guestAccountId;
}

export async function setClaimCookie(guestAccountId: string): Promise<void> {
  if (!key()) throw new Error("No signing key for the claim cookie — set AUTH_COOKIE_SECRET.");
  (await cookies()).set(COOKIE, encodeClaim(guestAccountId), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: TTL_MS / 1000,
  });
}

/** Read the claim and spend it — a claim is good for one sign-in. */
export async function takeClaim(): Promise<string | null> {
  const jar = await cookies();
  const guestAccountId = decodeClaim(jar.get(COOKIE)?.value);
  jar.delete(COOKIE);
  return guestAccountId;
}

/** Read the waiting guest without using the claim up (pages can't delete cookies). */
export async function peekClaim(): Promise<string | null> {
  return decodeClaim((await cookies()).get(COOKIE)?.value);
}
