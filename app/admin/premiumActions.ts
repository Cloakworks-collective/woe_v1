"use server";

// The admin's side of the Royal Charter (spec/premium.md): open or close
// sales in an age, grant or revoke the Charter on an account, and take back a
// purchase. Grants are purchase rows with `source = 'admin'`, so who holds the
// Charter and why is always answerable from one ledger.

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { isAdmin } from "@/lib/server/admin";
import { currentOpenAge, getAge, setCharterForAll, setSalesOpen } from "@/lib/server/ages";
import { purchasesOf, recordPurchase, revokePurchase, syncCharter } from "@/lib/server/purchases";
import { getWorld } from "@/lib/server/world";

const back = (msg: string, ok = true): never =>
  redirect(`/admin/premium?${ok ? "ok" : "err"}=${encodeURIComponent(msg)}`);

async function requireAdmin(): Promise<void> {
  if (!(await isAdmin())) redirect("/admin");
}

export async function adminSetSales(formData: FormData): Promise<void> {
  await requireAdmin();
  const age = await currentOpenAge();
  if (!age) back("No age is open.", false);
  const open = formData.get("open") === "1";
  await setSalesOpen(age!.id, open);
  revalidatePath("/account/premium");
  back(open ? `Charter sales are OPEN in ${age!.name}.` : `Charter sales are closed in ${age!.name}.`);
}

/** Charter for all, on or off, in the open age. Every human empire in it is
 *  brought into step at once; those who found later get it at founding. */
export async function adminSetCharterForAll(formData: FormData): Promise<void> {
  await requireAdmin();
  const age = await currentOpenAge();
  if (!age) back("No age is open.", false);
  const on = formData.get("on") === "1";
  await setCharterForAll(age!.id, on);
  const world = await getWorld({ forceReload: true });
  const accounts = [...new Set(Object.values(world.players).filter((p) => p.accountId && !p.isAgent).map((p) => p.accountId!))];
  let failed = 0;
  for (const id of accounts) await syncCharter(id).catch(() => failed++);
  revalidatePath("/", "layout");
  back(
    `${on ? "Charter for all is ON" : "Charter for all is off"} in ${age!.name}; ${accounts.length - failed} empires brought into step${failed ? `, ${failed} failed` : ""}.`,
    failed === 0,
  );
}

/** An account id, or the name of an empire in the open age (its owner). */
async function accountFrom(who: string): Promise<{ accountId: string; label: string } | null> {
  const q = who.trim();
  if (!q) return null;
  const world = await getWorld();
  const byName = Object.values(world.players).find((p) => p.name.toLowerCase() === q.toLowerCase());
  if (byName?.accountId) return { accountId: byName.accountId, label: `${byName.name} (${byName.accountId.slice(0, 8)}…)` };
  // Not an empire's name: it must be an account id (a UUID).
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(q)) return null;
  const byId = Object.values(world.players).find((p) => p.accountId === q);
  return { accountId: q, label: byId ? `${byId.name} (${q.slice(0, 8)}…)` : q };
}

export async function adminGrantCharter(formData: FormData): Promise<void> {
  await requireAdmin();
  const who = await accountFrom(String(formData.get("who") ?? ""));
  if (!who) back("No empire by that name in this age, and that is not an account id.", false);
  const kind = formData.get("kind") === "lifetime" ? "lifetime" : "age";
  // Any age, not only the open one; the open age when none is picked.
  const picked = String(formData.get("ageId") ?? "");
  const age = picked ? await getAge(picked) : await currentOpenAge();
  if (kind === "age" && !age) back(picked ? "No such age." : "No age is open to grant for.", false);
  await recordPurchase({
    accountId: who!.accountId,
    kind,
    ageId: kind === "age" ? age!.id : null,
    amountCents: 0,
    source: "admin",
    note: String(formData.get("note") ?? "").trim() || null,
  });
  await syncCharter(who!.accountId);
  revalidatePath("/admin/premium");
  back(`${who!.label}: ${kind === "lifetime" ? "lifetime" : `${age!.name}`} Charter granted.`);
}

export async function adminRevokePurchase(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("purchaseId") ?? "");
  const [p] = await revokePurchase(id);
  if (!p) back("No such purchase.", false);
  await syncCharter(p.accountId);
  revalidatePath("/admin/premium");
  back(`Revoked: ${p.kind === "lifetime" ? "lifetime" : "one age"} for ${p.accountId.slice(0, 8)}…${p.source === "stripe" ? " (refund it in Stripe too)" : ""}.`);
}

/** The empire ledger's button: grant or revoke this age's Charter on the empire's account. */
export async function adminToggleEmpireCharter(formData: FormData): Promise<void> {
  await requireAdmin();
  const world = await getWorld();
  const p = world.players[String(formData.get("playerId") ?? "")];
  if (!p?.accountId) redirect(`/admin/empires?err=${encodeURIComponent("That empire has no account (an AI ruler without an owner?).")}`);
  const age = await currentOpenAge();
  if (!age) redirect(`/admin/empires?err=${encodeURIComponent("No age is open.")}`);
  if (formData.get("flag") === "1") {
    await recordPurchase({ accountId: p!.accountId!, kind: "age", ageId: age!.id, amountCents: 0, source: "admin", note: "granted from the empire ledger" });
  } else {
    // Revoke what this age stands on: its age purchases and grants. Lifetime is
    // left alone; it is revoked from the Charter page, deliberately.
    for (const x of await purchasesOf(p!.accountId!)) {
      if (x.status === "paid" && x.kind === "age" && x.ageId === age!.id) await revokePurchase(x.id);
    }
  }
  await syncCharter(p!.accountId!);
  revalidatePath("/admin/empires");
  redirect(`/admin/empires?ok=${encodeURIComponent(`${p!.name}: Charter ${formData.get("flag") === "1" ? "granted" : "revoked for this age"}.`)}`);
}
