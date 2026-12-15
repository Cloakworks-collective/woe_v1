import { redirect } from "next/navigation";
import { keepGuestKingdom, keepOwnEmpire } from "@/app/actions";
import { Panel } from "@/components/Panel";
import { playerIdForAccount } from "@/lib/server/auth";
import { peekClaim } from "@/lib/server/claim";
import { sessionActor } from "@/lib/server/identity";
import { getWorld } from "@/lib/server/world";

export const dynamic = "force-dynamic";

// The keep-one choice (spec/auth.md): a guest saved their kingdom by signing
// in to an account that already rules an empire this age. One account, one
// empire per age — so they choose which to keep.

export default async function ChoosePage() {
  const actor = await sessionActor();
  const guestId = await peekClaim();
  if (!actor?.verified || !guestId) redirect("/");
  const world = await getWorld();
  const guest = world.players[playerIdForAccount(world, guestId) ?? ""];
  const own = world.players[playerIdForAccount(world, actor!.accountId) ?? ""];
  if (!guest?.guest || !own) redirect("/");

  return (
    <Panel title="👑 One realm per ruler">
      <p>
        Your account already rules <b>{own!.name}</b> this age, and you have just played <b>{guest!.name}</b> as a guest.
        A ruler keeps one realm per age. Which do you keep?
      </p>
      <div className="flat-row" style={{ gap: 12, flexWrap: "wrap", marginTop: 12 }}>
        <form action={keepOwnEmpire}>
          <button className="mst-throne-chip" type="submit">
            Keep {own!.name}
          </button>
          <p className="gate-note">{guest!.name} is let go now.</p>
        </form>
        <form action={keepGuestKingdom}>
          <button className="mst-throne-chip" type="submit">
            Keep {guest!.name}
          </button>
          <p className="gate-note">{own!.name} is left unmanned until the age ends. Nothing is deleted.</p>
        </form>
      </div>
    </Panel>
  );
}
