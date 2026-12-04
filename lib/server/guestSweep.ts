// Removing what a deleted guest leaves behind OUTSIDE the world.
//
// The tick deletes a guest's kingdom when its 72 hours run out, but the tick
// is pure: it cannot reach the auth service. It leaves the account ids on
// `world.meta.expiredGuestAccounts`, and this — run after a tick has
// committed — removes the account row and the anonymous sign-in behind each.
//
// Best-effort and idempotent. A sweep that fails halfway leaves ids on the
// list for the next one, and deleting something already gone is not an error.

import { deleteAccount, findAccount } from "./accounts";
import { getSupabaseClient } from "./store";
import { commitWithRetry, getWorld } from "./world";

/** Delete a guest's account row and, in Supabase mode, its anonymous user. */
export async function removeGuestAccount(accountId: string): Promise<void> {
  const account = await findAccount(accountId);
  // Never a verified account, whatever the list says: this is the one code
  // path that deletes a person, so it checks for itself.
  if (account?.verifiedAt || account?.kind === "agent") return;
  const sb = getSupabaseClient();
  if (sb) {
    const { error } = await sb.auth.admin.deleteUser(accountId);
    if (error && !/not found/i.test(error.message)) throw new Error(`guest sweep: ${error.message}`);
  }
  if (account) await deleteAccount(accountId);
}

export async function sweepExpiredGuests(): Promise<number> {
  const pending = [...((await getWorld()).meta.expiredGuestAccounts ?? [])];
  if (pending.length === 0) return 0;
  const done: string[] = [];
  for (const id of pending) {
    try {
      await removeGuestAccount(id);
      done.push(id);
    } catch (e) {
      console.error(`[guest sweep] ${id}:`, e);
    }
  }
  if (done.length) {
    await commitWithRetry((world) => {
      const left = (world.meta.expiredGuestAccounts ?? []).filter((id) => !done.includes(id));
      world.meta.expiredGuestAccounts = left.length ? left : undefined;
      return { result: null, dirty: true };
    });
  }
  return done.length;
}
