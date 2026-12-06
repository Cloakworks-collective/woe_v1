import Link from "next/link";
import { TICKS_PER_HOUR } from "@/lib/constants";
import type { Player } from "@/lib/engine";
import { Dismissible } from "@/components/Dismissible";

/**
 * The standing reminder on every page of a guest's kingdom: how long is left,
 * and the one thing that keeps it (spec/auth.md §4).
 *
 * Always red. Losing the whole kingdom is the gravest thing the game can tell
 * a player, so it is never shown as a mere caution.
 */
export function GuestBanner({
  player,
  tick,
}: {
  player: Player;
  tick: number;
}) {
  const hoursLeft = Math.max(
    0,
    Math.ceil((player.shieldUntilTick - tick) / TICKS_PER_HOUR),
  );
  return (
    <Dismissible>
      <div className="alert alert-danger" role="status">
        <span className="alert-icon">📜</span>
        <div>
          <div className="alert-title">
            Unsaved kingdom — {hoursLeft} {hoursLeft === 1 ? "hour" : "hours"}{" "}
            left, then it is gone
          </div>
          <div className="alert-body">
            You rule as a guest: your own realm is yours to build, but the
            ladder, attacks, the Bazaar and clans open only once the kingdom is
            saved.
          </div>
          <div className="alert-actions">
            <Link className="alert-cta" href="/save">
              📜 Save your kingdom
            </Link>
          </div>
        </div>
      </div>
    </Dismissible>
  );
}
