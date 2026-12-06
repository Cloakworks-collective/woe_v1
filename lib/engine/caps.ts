// How many of each specialist, and how many engines, a realm may keep.

import {
  COVERT_CAPS,
  ENGINEER_CAP,
  SIEGE_COUNTERS,
  SIEGE_GEAR,
  SIEGE_STOCK_RATIO,
  WALL_STORES,
  type CounterType,
} from "../constants";
import { level, totalPopulation, troopTotal, type Player } from "./types";
import { rebuiltOnRules } from "../constants/rules";

/**
 * How many spies, or scouts, of your OWN this realm may keep: a share of your
 * people each, and a smaller share together than the two added up. Hired ones
 * sit on top, under the ordinary hire ratio against these — so a small realm
 * cannot field a large shadow service however much gold it has.
 */
export function covertCap(p: Player, arm: "spy" | "scout"): number {
  const people = totalPopulation(p);
  const other = arm === "spy" ? p.army.scouts : p.army.spies;
  return Math.max(
    0,
    Math.min(Math.floor(people * COVERT_CAPS.PER_ARM), Math.floor(people * COVERT_CAPS.COMBINED) - other),
  );
}

/** Engine crews of your OWN: a twentieth of the regulars in your battle line (see
 *  ENGINEER_CAP). Hired crews are bounded separately, by the hire ratio against
 *  these. Losing soldiers never dismisses a crew — it only stops you raising
 *  more. */
export function engineerCap(p: Player): number {
  const regulars = troopTotal(p.army.footmen) + troopTotal(p.army.archers) + troopTotal(p.army.cavalry);
  return Math.floor(regulars * ENGINEER_CAP);
}

/**
 * How many MORE of one engine a realm may buy, offensive and defensive counted
 * apart. See SIEGE_STOCK_RATIO for why the yard is not allowed to be a bank.
 *
 * ONE crew-weight budget across the whole park, not an allowance per type. The
 * first cut of this computed each type's room as if every engineer manned that
 * type alone — so 100 crews could hold 100 rams AND 40 trebuchets AND 40
 * ballistae simultaneously, each inside its own dedicated 2×, and the storage
 * bank the cap exists to close was mostly reopened. The budget is
 *
 *     Σ (engines owned × crew each engine wants)  ≤  crews × SIEGE_STOCK_RATIO
 *
 * per side of the yard, which is what "twice the manned siege" actually means.
 */
export function siegeStockRoom(p: Player, which: "gear" | "counters", type: string): number {
  // Wall Works and Wall Stores need no crew, so the engineers cannot bound
  // them. The WALL does — see WALL_STORES.
  if (which === "counters") {
    const perLevel = WALL_ROOM[type];
    if (perLevel !== undefined) {
      return Math.max(0, perLevel * level(p, "walls") - (p.army.siegeCounters[type as CounterType] ?? 0));
    }
  }
  const crews = p.army.siegeEngineers + p.army.mercenaries.engineers;
  const table: Record<string, { crew: number }> = which === "gear" ? SIEGE_GEAR : SIEGE_COUNTERS;
  const owned: Record<string, number> = which === "gear" ? p.army.siegeGear : p.army.siegeCounters;
  const used = Object.entries(table).reduce((n, [t, spec]) => n + (owned[t] ?? 0) * spec.crew, 0);
  const budget = crews * SIEGE_STOCK_RATIO - used;
  return Math.max(0, Math.floor(budget / table[type].crew));
}

/** How many of each crewless piece a wall holds, per wall level. */
const WALL_ROOM: Record<string, number> = rebuiltOnRules(() => ({
  fire_pots: WALL_STORES.FIRE_POTS_PER_WALL_LEVEL,
  boiling_oil: WALL_STORES.BOILING_OIL_PER_WALL_LEVEL,
  hoardings: WALL_STORES.HOARDINGS_PER_WALL_LEVEL,
  rocks: WALL_STORES.ROCKS_PER_WALL_LEVEL,
  forkpoles: WALL_STORES.FORK_POLES_PER_WALL_LEVEL,
}));
