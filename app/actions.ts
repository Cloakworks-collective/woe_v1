"use server";

// Server actions: thin FormData adapters over the same command pipeline
// the cmd:* API routes use. On error, redirect back with ?err=….

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { randomUUID } from "node:crypto";
import type { Race } from "@/lib/constants/races";
import { createAccount, ensureAccount } from "@/lib/server/accounts";
import { clearSession, currentAccountId, currentPlayerId, playerIdForAccount } from "@/lib/server/auth";
import { mintKey, revokeKey } from "@/lib/server/apiKeys";
import { setClaimCookie, takeClaim } from "@/lib/server/claim";
import { removeGuestAccount } from "@/lib/server/guestSweep";
import { devAuthEnabled, devSignIn, sessionActor } from "@/lib/server/identity";
import { emulatedPurchase, paymentMode } from "@/lib/server/premium";
import { runClientCommand, runCommand } from "@/lib/server/pipeline";
import { getWorld } from "@/lib/server/world";
import { syncCharter } from "@/lib/server/purchases";

/** What a command tells the herald. `at` is a nonce so two identical results in
 *  a row still register as fresh news on the client. */
export type CmdResult = { ok: boolean; message?: string; at: number } | null;

/**
 * Run one command and RETURN its outcome rather than redirecting.
 *
 * Redirecting was the old way, and it cost the player their place on the page:
 * a redirect is a navigation, and Next resets scroll to the top, so upgrading a
 * building near the bottom of /buildings threw you back to the header. Returning
 * instead means `revalidatePath` re-renders the server components in place —
 * the numbers update, the scroll position never moves.
 *
 * Only a battle still navigates, because its report genuinely lives elsewhere.
 */
export async function cmdAction(_prev: CmdResult, formData: FormData): Promise<CmdResult> {
  const playerId = await currentPlayerId(await getWorld());
  if (!playerId) redirect("/login");

  const name = String(formData.get("__cmd") ?? "");
  const args: Record<string, unknown> = {};
  for (const [k, v] of formData.entries()) {
    if (!k.startsWith("__") && !k.startsWith("$")) args[k] = v;
  }

  const result = await runClientCommand(playerId, name, args);
  revalidatePath("/", "layout");

  // Straight to the report's own page. This used to land on the LADDER with the
  // report bolted to the top of it, which meant every strike ended by loading
  // every empire in the age to read one document.
  if (result.battleId) redirect(`/battle/${result.battleId}`);
  return {
    ok: result.ok,
    message: result.ok ? result.message : (result.message ?? "That did not work."),
    at: Date.now(),
  };
}

// ── Session ─────────────────────────────────────────────────────────────────

const toLogin = (msg: string): never => redirect(`/login?err=${encodeURIComponent(msg)}`);

/** Path-only, so a `next` parameter can never bounce anyone off-site. A
 *  backslash counts as a slash to a browser, so "/\\host" is off-site too. */
const safePath = (raw: string): string => (/^\/(?![/\\])/.test(raw) ? raw : "");

/**
 * Found this age's empire.
 *
 * WHO is founding was settled before this ran. In the browser the founding
 * form signs a newcomer in as a guest — a Supabase anonymous user — and only
 * then calls this, so that sign-in is made from the player's own address and
 * no anonymous user exists for a visitor who never submits the form
 * (spec/auth.md §3). All this action does is read the session it is handed.
 *
 * Whether the empire is a guest's is decided HERE, from that session, and
 * never from anything the form sent.
 */
export async function createEmpire(formData: FormData): Promise<void> {
  const name = String(formData.get("name") ?? "").trim().slice(0, 30);
  const race = String(formData.get("race") ?? "human") as Race;
  if (name.length < 2) toLogin("Name your empire (2+ letters).");

  let actor = await sessionActor();
  if (!actor && devAuthEnabled()) {
    // Zero-setup dev: no Supabase to sign in with, so mint a local guest. The
    // dev panel on /login can verify it, to exercise the save flow.
    const account = await createAccount({});
    await devSignIn(account.id);
    actor = { accountId: account.id, kind: "human", verified: false, via: "dev" };
  }
  if (!actor) toLogin("Choose how to enter first — as a guest, or by signing in.");
  await ensureAccount(actor!.accountId, actor!.verified);

  // Founding is a command, so it flows through the active write model
  // (single-writer service §14.2, or compare-and-swap store §14.1).
  const id = randomUUID();
  const r = await runCommand(id, "createEmpire", {
    name,
    race,
    accountId: actor!.accountId,
    guest: !actor!.verified,
  });
  if (!r.ok) toLogin(r.message ?? "That did not work.");
  // A Charter the account already holds (lifetime, or bought before founding).
  if (actor!.verified) await syncCharter(actor!.accountId).catch((e) => console.error("[charter]", e));
  revalidatePath("/", "layout");
  redirect("/");
}

/* enterEmpire (sit on any empire's throne by id) moved to app/admin/actions.ts
   as adminEnterAs — it is a debug tool and now runs behind requireAdmin. It was
   reachable here without any check at all. */

/**
 * Called by the browser just before it starts a sign-in.
 *
 * If the person sitting here is a guest, remember which one — signing in is
 * about to replace their session, and their kingdom must follow them across
 * (lib/server/claim.ts). For anyone else this does nothing.
 */
export async function beginSave(): Promise<void> {
  const actor = await sessionActor();
  if (actor && !actor.verified) await setClaimCookie(actor.accountId);
}

/**
 * Called once a sign-in has landed and the browser holds the real session.
 *
 * Makes sure the account exists, hands over a guest's kingdom if one was
 * waiting, and sends the player where they were going.
 */
export async function completeSignIn(next: string): Promise<void> {
  const actor = await sessionActor();
  if (!actor) toLogin("That sign-in did not take. Try again.");
  await ensureAccount(actor!.accountId, actor!.verified);

  let notice = "";
  const guestId = await takeClaim();
  if (guestId && guestId !== actor!.accountId && actor!.verified) {
    const world = await getWorld();
    const kingdom = playerIdForAccount(world, guestId);
    if (kingdom) {
      const r = await runCommand(kingdom, "claimEmpire", { accountId: actor!.accountId });
      // Refused only when this account already rules an empire this age. The
      // guest's kingdom is left where it stands and lapses with its shield.
      if (r.ok) {
        await removeGuestAccount(guestId).catch((e) => console.error("[claim]", e));
        await syncCharter(actor!.accountId).catch((e) => console.error("[charter]", e));
      }
      else notice = r.message ?? "";
    }
  }

  revalidatePath("/", "layout");
  const world = await getWorld();
  const id = playerIdForAccount(world, actor!.accountId);
  if (id && world.players[id]?.banned) toLogin("This empire has been banished by the crown.");
  if (notice) redirect(`/?err=${encodeURIComponent(notice)}`);
  redirect(safePath(next) || (id ? "/" : "/login"));
}

/**
 * Zero-setup dev only: stand in for "signed in with Google".
 *
 * Mints a verified local account and runs the same claim the real flow runs,
 * so the save path can be exercised with no Supabase project at all.
 */
export async function devVerify(): Promise<void> {
  if (!devAuthEnabled()) toLogin("The dev login is not available here.");
  await beginSave();
  const account = await createAccount({ verified: true });
  await devSignIn(account.id);
  await completeSignIn("");
}

export async function leaveSession(): Promise<void> {
  await clearSession();
  redirect("/login");
}

// ── API keys (the terminal client) ──────────────────────────────────────────

export type KeyResult = { secret?: string; error?: string; at: number } | null;

/** Mint a player key. The secret is returned once and never stored. */
export async function mintPlayerKey(_prev: KeyResult, formData: FormData): Promise<KeyResult> {
  const actor = await sessionActor();
  if (!actor) redirect("/login");
  if (!actor!.verified) return { error: "Save your kingdom first — keys belong to a saved account.", at: Date.now() };
  const label = String(formData.get("label") ?? "").trim().slice(0, 40) || undefined;
  const { secret } = await mintKey({ kind: "player", accountId: actor!.accountId, label });
  revalidatePath("/", "layout");
  return { secret, at: Date.now() };
}

export async function revokePlayerKey(formData: FormData): Promise<void> {
  const actor = await sessionActor();
  if (!actor) redirect("/login");
  await revokeKey(String(formData.get("id") ?? ""), actor!.accountId);
  revalidatePath("/", "layout");
}

// ── The Regent's Charges (new-player onboarding) ─────────────────────────────

/** Wave the charges away — and pay out every remaining reward, so an
 *  experienced regent who skips the tutorial still receives the full bounty.
 *  Routed as a command so it lands through the active writer. */
export async function waiveOnboarding(): Promise<void> {
  const id = await currentPlayerId(await getWorld());
  if (!id) redirect("/login");
  await runCommand(id, "dismissOnboarding", {});
  revalidatePath("/", "layout");
  redirect("/");
}

/** Mark the spotlight tour seen (called from the client when finished/skipped). */
export async function finishTour(): Promise<void> {
  const id = await currentPlayerId(await getWorld());
  if (!id) redirect("/login");
  await runCommand(id, "finishTour", {});
  revalidatePath("/", "layout");
}

// ── Theme (light / dark) ─────────────────────────────────────────────────────

export async function toggleTheme(formData: FormData): Promise<void> {
  const next = String(formData.get("to") ?? "dark") === "dark" ? "dark" : "light";
  const jar = await cookies();
  jar.set("woe_theme", next, { sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  const referer = (await headers()).get("referer");
  let back = "/";
  try {
    if (referer) back = new URL(referer).pathname + new URL(referer).search;
  } catch {
    /* keep default */
  }
  revalidatePath("/", "layout");
  redirect(back || "/");
}

// ── The Royal Charter (spec/premium.md) ───────────────────────────────────

/** Test-terminal purchase — active only when Stripe keys are absent.
 *  Emulates Stripe test-mode cards (4242 4242 4242 4242 succeeds). */
export async function emulatorPurchase(formData: FormData): Promise<void> {
  const accountId = await currentAccountId();
  if (!accountId) redirect("/login");
  if (paymentMode() !== "emulator") {
    redirect(`/account/premium?err=${encodeURIComponent("Stripe is configured — use the checkout button.")}`);
  }
  const kind = String(formData.get("kind")) === "lifetime" ? "lifetime" : "age";
  const why = await emulatedPurchase(accountId!, kind, {
    number: String(formData.get("card") ?? ""),
    exp: String(formData.get("exp") ?? ""),
    cvc: String(formData.get("cvc") ?? ""),
  });
  if (why) redirect(`/account/premium?err=${encodeURIComponent(why)}`);
  revalidatePath("/", "layout");
  redirect(`/account/premium?ok=${encodeURIComponent("Payment accepted (test mode) — the Royal Charter is sealed!")}`);
}
