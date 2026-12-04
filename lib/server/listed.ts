// Which empires the rest of the realm can SEE.
//
// Its own file, with type-only imports, because the standalone world service
// and the analytics snapshot need it too and must not drag in React or Next.

import type { Player } from "../engine";
import type { World } from "./store";

/**
 * A guest's kingdom is unlisted until it is saved (spec/auth.md §4): absent
 * from the ladder, from target lists, from clan rosters and from the records.
 * Anything that shows empires to other players starts from this list, not
 * from `world.players`. The admin console is the one place that lists
 * everything.
 */
export function listedPlayers(world: World): Player[] {
  return Object.values(world.players).filter((p) => !p.guest);
}

/** Whether `viewerId` may be shown this empire at all. A guest sees their own. */
export function visibleTo(p: Player | undefined, viewerId: string | null): p is Player {
  return Boolean(p) && (!p!.guest || p!.id === viewerId);
}
