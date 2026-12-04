import Link from "next/link";
import { devVerify } from "@/app/actions";
import { SignInButtons } from "@/components/auth/SignInButtons";
import { Panel } from "@/components/Panel";
import { TICKS_PER_HOUR } from "@/lib/constants";
import { devAuthEnabled } from "@/lib/server/identity";
import { getGame } from "@/lib/server/session";

export const dynamic = "force-dynamic";

// "Save your kingdom" — where a guest becomes an account (spec/auth.md §3).
// Signing in here is an ordinary sign-in; the server then moves this kingdom
// to whichever account comes back, so nothing built so far is lost.

export default async function SavePage() {
  const { world, player } = await getGame();

  if (!player.guest) {
    return (
      <Panel title="📜 Your kingdom is saved">
        <p>
          {player.name} belongs to your account. Sign in with the same method on any device and
          it is there. <Link href="/">← Back to the Command View</Link>
        </p>
      </Panel>
    );
  }

  const hoursLeft = Math.max(0, Math.ceil((player.shieldUntilTick - world.meta.tickNumber) / TICKS_PER_HOUR));

  return (
    <Panel title="📜 Save your kingdom">
      <div className="save-gate">
        <p className="save-lede">
          <b>{player.name}</b> is a guest&apos;s kingdom. It is yours for{" "}
          <b>{hoursLeft} more {hoursLeft === 1 ? "hour" : "hours"}</b> — then, if it is still unsaved, it is gone.
        </p>
        <ul className="save-why">
          <li>Everything you have built comes with you — nothing resets.</li>
          <li>The wider realm opens: the ladder, attacks, scouts and spies, the Bazaar, clans and the forum.</li>
          <li>Your realm is there on any device, and your account founds your empire in every age to come.</li>
        </ul>
        {devAuthEnabled() ? (
          <div className="gate-keys">
            <form action={devVerify}>
              <button className="gate-key" type="submit">
                <span className="gate-key-mark" aria-hidden>⚙</span>
                <span>Dev — save as a local account</span>
              </button>
            </form>
            <p className="gate-note">No Supabase keys are set; this stands in for a real sign-in.</p>
          </div>
        ) : (
          <SignInButtons next="/" />
        )}
      </div>
    </Panel>
  );
}
