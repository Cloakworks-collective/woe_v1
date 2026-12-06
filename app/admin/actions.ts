"use server";

// Admin console actions — every one re-verifies the admin session.
// These are crown decrees, not game commands: they bypass the pipeline.

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import {
  checkPassword,
  clearAdminSession,
  clearImpersonation,
  isAdmin,
  setAdminSession,
  setImpersonation,
} from "@/lib/server/admin";
import { pushInbox, type World } from "@/lib/server/store";
import { commitWithRetry, getWorld, runOneTick } from "@/lib/server/world";
import { applyOneCommand } from "@/lib/server/pipeline";
import {
  COVERT_LOG_DAYS,
  STORAGE_BUILDING,
  TICKS_PER_HOUR,
  TURNS_PER_DAY,
  type BuildingId,
  SCOUT_OPS,
  SPY_OPS,
} from "@/lib/constants";
import type { Race } from "@/lib/constants/races";
import { cookies } from "next/headers";
import { mintKey } from "@/lib/server/apiKeys";
import { createOperator, revokeOperator } from "@/lib/server/operators";
import type { MarketOrder, Player, Resource } from "@/lib/engine";
import { shelterCapacity } from "@/lib/engine";
import { emptyMercForce, emptySiegeCounters, emptySiegeGear, fullCounterIntegrity, fullGearIntegrity } from "@/lib/engine/types";

const back = (msg: string, ok = true): never =>
  redirect(`/admin?${ok ? "ok" : "err"}=${encodeURIComponent(msg)}`);

export async function adminLogin(formData: FormData): Promise<void> {
  if (!checkPassword(String(formData.get("password") ?? ""))) {
    back("Wrong password.", false);
  }
  await setAdminSession();
  redirect("/admin");
}

export async function adminLogout(): Promise<void> {
  await clearAdminSession();
  redirect("/admin");
}

async function requireAdmin(): Promise<void> {
  if (!(await isAdmin())) redirect("/admin");
}

/**
 * Apply a crown decree to the world, safely.
 *
 * Admin actions used to do `getWorld()` → mutate → `saveWorld()`. Two things
 * were wrong with that, and together they are why a Royal Grant could vanish:
 *
 *   · NO RETRY. `saveWorld` is a compare-and-swap. The world ticks on every
 *     page load, so a decree that lost the race threw WorldConflictError out of
 *     the server action — the grant was never written and the admin saw a
 *     crash rather than a message.
 *   · MUTATING THE SHARED CACHE. `getWorld()` hands back the cached object, so
 *     a decree that failed to save had ALREADY changed the world every other
 *     request could see. The console would show the grant applied while the
 *     database never received it — which is exactly what "it did not go
 *     through" looks like from the outside.
 *
 * `commitWithRetry` fixes both: it clones a fresh world per attempt and replays
 * on conflict, the same guarantee every ordinary game command already had.
 *
 * `mutate` MUST be replayable — it may run several times, each on a pristine
 * world. Read the form OUTSIDE it, and never redirect from inside: a redirect
 * throws, which would abort the commit before it saved. Return a message and
 * let the caller redirect.
 */
async function decree(
  mutate: (world: World) => { ok: boolean; msg: string; dirty?: boolean },
): Promise<{ ok: boolean; msg: string }> {
  return commitWithRetry<{ ok: boolean; msg: string }>((world) => {
    const r = mutate(world);
    return { result: { ok: r.ok, msg: r.msg }, dirty: r.dirty ?? r.ok };
  });
}

/**
 * Sit on another empire's throne — ANY empire, bots and account-less seeds
 * included.
 *
 * This used to wear the target's ACCOUNT, which meant it could only reach
 * empires that had one (never a bot, never a seed) and it overwrote the admin's
 * own session on the way in, with no way back but signing in again. It now
 * lays a signed impersonation cookie over whatever session you already have —
 * so every empire is reachable, and `adminReturnToSelf` takes the crown off.
 */
export async function adminEnterAs(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("playerId") ?? "");
  const world = await getWorld();
  const p = world.players[id];
  if (!p) back("No such empire.", false);
  await setImpersonation(id);
  revalidatePath("/", "layout");
  redirect("/");
}

/** Take the crown off and go back to being yourself. */
export async function adminReturnToSelf(): Promise<void> {
  await clearImpersonation();
  revalidatePath("/", "layout");
  redirect("/admin/empires");
}

export async function adminSetBan(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("playerId") ?? "");
  const ban = formData.get("flag") === "1";
  const r = await decree((world) => {
    const p = world.players[id];
    if (!p) return { ok: false, msg: "No such empire.", dirty: false };
    p.banned = ban;
    return { ok: true, msg: p.banned ? `${p.name} is banished.` : `${p.name} is pardoned.` };
  });
  revalidatePath("/admin");
  back(r.msg, r.ok);
}

export async function adminSetPremium(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("playerId") ?? "");
  const on = formData.get("flag") === "1";
  const r = await decree((world) => {
    const p = world.players[id];
    if (!p) return { ok: false, msg: "No such empire.", dirty: false };
    p.premium = on;
    if (p.premium) {
      pushInbox(world, p.id, {
        type: "info",
        detail: "👑 The Royal Charter is sealed by decree — the Steward enters your service.",
      });
    }
    return { ok: true, msg: `${p.name}: Royal Charter ${p.premium ? "granted" : "revoked"}.` };
  });
  revalidatePath("/admin");
  back(r.msg, r.ok);
}

export async function adminGrant(formData: FormData): Promise<void> {
  await requireAdmin();
  // Everything read from the form happens ONCE, out here — `decree` may replay
  // its mutation several times and a FormData read inside it would be wasted
  // work at best and a moving target at worst.
  const id = String(formData.get("playerId") ?? "");
  const n = (k: string) => Math.floor(Number(formData.get(k) ?? 0)) || 0;
  const grant = { gold: n("gold"), food: n("food"), wood: n("wood"), stone: n("stone"), ore: n("ore") };
  const bits = Object.entries(grant)
    .filter(([, v]) => v !== 0)
    .map(([k, v]) => `${v > 0 ? "+" : ""}${v.toLocaleString("en-US")} ${k}`);
  if (bits.length === 0) back("Nothing granted — all amounts were zero.", false);

  const r = await decree((world) => {
    const p = world.players[id];
    if (!p) return { ok: false, msg: "No such empire.", dirty: false };
    p.gold = Math.max(0, p.gold + grant.gold);
    for (const res of ["food", "wood", "stone", "ore"] as const) {
      p.resources[res] = Math.max(0, p.resources[res] + grant[res]);
    }
    pushInbox(world, p.id, {
      type: "info",
      detail: `👑 A royal grant arrives: ${bits.join(", ")}.`,
    });
    return { ok: true, msg: `${p.name}: ${bits.join(", ")}.` };
  });
  revalidatePath("/", "layout"); // the grant shows on the player's own pages too
  back(r.msg, r.ok);
}

export async function adminForceTicks(formData: FormData): Promise<void> {
  await requireAdmin();
  const ticks = Math.min(1008, Math.max(1, Math.floor(Number(formData.get("ticks") ?? 1))));
  const r = await decree((world) => {
    for (let i = 0; i < ticks; i++) runOneTick(world);
    return {
      ok: true,
      msg: `Forced ${ticks} turn${ticks > 1 ? "s" : ""} — world at tick ${world.meta.tickNumber.toLocaleString("en-US")}.`,
    };
  });
  revalidatePath("/", "layout");
  back(r.msg, r.ok);
}

// ── Maintenance ───────────────────────────────────────────────────────────

// Bring existing empires up to the current starting conditions — level-1
// banking (Counting House + the four stores) for everyone founded before
// newEmpire started granting them. Idempotent: fills gaps, never lowers.
export async function adminBackfillStorage(): Promise<void> {
  await requireAdmin();
  const STARTING_STORAGE: BuildingId[] = [
    "counting_house",
    "granary",
    "timberyard",
    "masons_yard",
    "ironhold",
  ];
  const r = await decree((world) => {
    const touched: string[] = [];
    for (const p of Object.values(world.players)) {
      let changed = false;
      for (const id of STARTING_STORAGE) {
        if (!p.buildings[id]) {
          p.buildings[id] = 1;
          changed = true;
        }
      }
      if (!p.bankedResources) {
        const banked = { food: 0, wood: 0, stone: 0, ore: 0 };
        for (const res of ["food", "wood", "stone", "ore"] as const) {
          const cap = shelterCapacity(p, STORAGE_BUILDING[res]);
          const move = Math.min(p.resources[res], cap);
          p.resources[res] -= move;
          banked[res] = move;
        }
        p.bankedResources = banked;
        changed = true;
      }
      if (changed) touched.push(p.name);
    }
    return {
      ok: true,
      // Nothing to do is a real outcome, not a failure — but it must not be
      // written, or an idempotent backfill would bump the world version on
      // every click and lose races for everyone else.
      dirty: touched.length > 0,
      msg: touched.length
        ? `Backfilled storage for ${touched.length} empire${touched.length > 1 ? "s" : ""}: ${touched.join(", ")}.`
        : "Every empire already has starting storage — nothing to backfill.",
    };
  });
  revalidatePath("/", "layout");
  back(r.msg, r.ok);
}

// ── AI rulers ───────────────────────────────────────────────────────────────

/** How many AI rulers and bot clans the age holds. Read by the bot server,
 *  which founds whatever is missing (spec/ai_bots.md). */
export async function adminSetBotPlan(formData: FormData): Promise<void> {
  await requireAdmin();
  const whole = (name: string, max: number) => {
    const n = Math.floor(Number(formData.get(name)));
    return Number.isFinite(n) ? Math.max(0, Math.min(max, n)) : 0;
  };
  const bots = whole("bots", 500);
  const botClans = whole("botClans", 20);
  const botClanSize = Math.max(1, whole("botClanSize", 16));
  if (botClans * botClanSize > bots) back("The bot clans need more bots than the total allows.", false);
  const r = await decree((world) => {
    world.meta.botPlan = { bots, botClans, botClanSize };
    return { ok: true, msg: `The age will hold ${bots} AI rulers, ${botClans} bot clans of ${botClanSize}.` };
  });
  revalidatePath("/admin");
  back(r.msg, r.ok);
}

/** The cookie that carries a freshly minted key to the next page view, once.
 *  Never the URL: a key in a query string ends up in history and logs. */
const OPERATOR_KEY_FLASH = "woe_admin_new_key";

export async function adminCreateOperator(formData: FormData): Promise<void> {
  await requireAdmin();
  const label = String(formData.get("label") ?? "").trim().slice(0, 60);
  const botCap = Math.max(1, Math.min(500, Math.floor(Number(formData.get("botCap")) || 120)));
  if (!label) back("Name the operator.", false);
  const op = await createOperator(label, botCap);
  const { secret } = await mintKey({ kind: "operator", operatorId: op.id, label });
  (await cookies()).set(OPERATOR_KEY_FLASH, secret, { httpOnly: true, sameSite: "strict", path: "/admin", maxAge: 120 });
  revalidatePath("/admin");
  back(`Operator "${label}" created. Its key is shown below for two minutes; it cannot be shown again.`);
}

export async function adminRevokeOperator(formData: FormData): Promise<void> {
  await requireAdmin();
  await revokeOperator(String(formData.get("operatorId") ?? ""));
  revalidatePath("/admin");
  back("Operator revoked. Every bot it founded is disabled.");
}
