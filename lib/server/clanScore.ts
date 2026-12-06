// A clan's score, in one place. The live clan ladder, the victory clock and the
// sealed end-of-age board all read this, so they can never rank clans
// differently. Kept apart from world.ts so eraTables.ts can import it without
// a cycle.

import { CLAN_BUILDING_POINTS } from "../constants";
import { rankingScore, type Clan } from "../engine";
import type { World } from "./store";

/** A clan's score: its members' plus its works'. Pass `scores` when the
 *  members have already been scored, so nobody is scored twice. */
export function clanScore(world: World, clan: Clan, scores?: Map<string, number>): number {
  let s = clan.members.reduce(
    (sum, id) => sum + (world.players[id] ? (scores?.get(id) ?? rankingScore(world.players[id])) : 0),
    0,
  );
  const b = clan.buildings;
  s += CLAN_BUILDING_POINTS.storage * b.storageLevel * b.integrity.storage;
  s += CLAN_BUILDING_POINTS.hall * b.hallLevel * b.integrity.hall;
  s += CLAN_BUILDING_POINTS.beacon * (b.beaconLevel ?? 0) * (b.integrity.beacon ?? 1);
  s += CLAN_BUILDING_POINTS.wonder * b.wonderLevel * b.integrity.wonder;
  return Math.round(s);
}
