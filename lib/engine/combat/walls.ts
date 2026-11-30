// Walls, escalade, and what a wall is actually worth (spec/combat.md).
//
// The defence edge per defender is FLAT — a standing wall is a standing wall.
// What wall LEVEL buys is durability (it is harder to knock down) and REACH:
// how much of an attacking host the wall can meet at once.
//
// Two things thin that edge, and they multiply:
//
//   TACKLE   grapple parties, ladder parties and siege towers each put troops
//            OVER the wall, where it gives the garrison nothing; the host
//            fights at the blended average. Bring enough tackle and the wall
//            stops mattering; bring none and you are climbing sheer stone.
//   NUMBERS  a wall is only so long. Attackers beyond what it can hold off
//            spill round and fight as if it were not there.
//
// The second was added in 2026-08 because without it wall level decided nothing
// about who won — only how long the masonry lasted. A 500-strong garrison fell
// to 500 attackers behind no wall and behind a Citadel alike.

import { evalCurve } from "../../constants/curves";
import {
  BUILDING_HP_CURVE,
  COUNTED_HP_PER_UNIT,
  RACES,
  WALL_EDGE,
  WALL_HP_CURVE,
} from "../../constants";
import { isCounted, type BuildingId } from "../../constants/buildings";
import { level, type Player, type SiegeGearType } from "../types";

/** How much punishment this wall absorbs before it is rubble. Level is the
 *  whole story: quadratic, so a Citadel soaks 100× a Timber Palisade. */
export function wallHealth(p: Player): number {
  const lvl = level(p, "walls");
  if (lvl <= 0) return 0;
  return evalCurve(WALL_HP_CURVE, lvl) * RACES[p.race].walls;
}

/**
 * How much punishment a BUILDING absorbs before it hits its floor.
 *
 * Two shapes, because the game has two kinds of building:
 *
 *   LEVELLED   one structure that grows — quadratic in level, exactly a tenth
 *              of a wall at the same level.
 *   COUNTED    many structures side by side — LINEAR in how many you own,
 *              because twenty cottages are twenty cottages. Squaring a count
 *              would read a 240-hall barracks as fifty-seven Citadels.
 */
export function buildingHealth(p: Player, id: BuildingId): number {
  const n = level(p, id);
  if (n <= 0) return 0;
  if (isCounted(id)) return (COUNTED_HP_PER_UNIT[id] ?? 0) * n;
  return evalCurve(BUILDING_HP_CURVE, n);
}

/** Convert raw damage into the 0–1 integrity the rest of the game speaks in.
 *  This is the ONLY place the absolute-health model meets the fractional one,
 *  which is why population growth, storage capacity, ranking and repair costs
 *  all keep working untouched. */
export function damageToIntegrity(p: Player, damage: number): number {
  const hp = wallHealth(p);
  return hp <= 0 ? 0 : damage / hp;
}

export interface EscaladeResult {
  /** The wall edge every defender actually enjoys, blended across the host:
   *  nothing against troops who got over, the full edge against the rest. */
  blendedEdge: number;
  grappled: number;
  laddered: number;
  towered: number;
  unaided: number;
}

/**
 * Blend the wall's edge across the attacking host.
 *
 * Troops fill the biggest tackle first — towers, then ladders, then ropes —
 * and whoever it carries is OVER: the wall is worth nothing against them.
 * Anyone left is climbing bare stone into the full edge. `surviving` is what
 * reached the wall: towers the duel left standing, ladders the Fork Poles did
 * not push off.
 */
export function blendWallEdge(
  defender: Player,
  troops: number,
  surviving: Record<SiegeGearType, number>,
  /** How whole each kind of tackle is, 0–1. Capacity scales with it: a siege
   *  tower shot to half its health carries half as many men over. Ropes and
   *  ladders are never damaged, so in practice this is about towers. Defaults
   *  to whole for callers that do not track it. */
  integrity?: Partial<Record<SiegeGearType, number>>,
): EscaladeResult {
  const wallLvl = level(defender, "walls");
  const base = wallLvl > 0 ? WALL_EDGE.BASE : 0;
  if (wallLvl <= 0 || troops <= 0) {
    return { blendedEdge: 0, grappled: 0, laddered: 0, towered: 0, unaided: troops };
  }

  const whole = (t: SiegeGearType) => Math.max(0, Math.min(1, integrity?.[t] ?? 1));
  let left = troops;
  const towered = Math.min(left, surviving.siege_towers * WALL_EDGE.TROOPS_PER_TOWER * whole("siege_towers"));
  left -= towered;
  const laddered = Math.min(left, surviving.ladders * WALL_EDGE.TROOPS_PER_LADDER * whole("ladders"));
  left -= laddered;
  const grappled = Math.min(left, surviving.ropes * WALL_EDGE.TROOPS_PER_GRAPPLE * whole("ropes"));
  left -= grappled;
  const unaided = left;

  const weighted = unaided * base;

  // EVERY defender behind intact masonry gets the full edge, however many come.
  // There used to be a length rule here — `wallLvl × 300` attackers met at the
  // parapet, the rest diluting the edge — which meant a big enough host walked
  // up to a Citadel as though it were open ground. Wall level now buys
  // durability and nothing else about the field fight.
  return {
    blendedEdge: weighted / troops,
    grappled,
    laddered,
    towered,
    unaided,
  };
}
