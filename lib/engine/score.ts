// Ranking score — martial strength and people (spec/overview.md).
//
// The ladder publishes ONE number, and many different empires produce the same
// number. A turtle behind a Citadel and a hammer with a huge field army can
// rank identically while needing opposite answers, so:
//
//     rank tells you WHETHER a target is worth your turns.
//     a scout tells you HOW to attack them.
//
// That is the whole design. It is why Map Army and Map Attacking Siege are
// worth paying spy turns for, and it is why what is EXCLUDED below matters as
// much as what is included.
//
// Units score tier, headcount and RACE. Race belongs here because it is public
// on every profile — a rival can already read it, so folding it in reveals
// nothing while making the number honest: a Dwarf shield wall and a Gnoll one
// are not the same wall, and the same is true of a Troll counter-engine and a
// Dwarf rampart.
//
// Research is scored SEPARATELY and explicitly, never folded into unit power.
// Veterancy is the exception and it is folded in deliberately — it has no line
// of its own, it just multiplies the regulars, because what veterancy IS on a
// ladder is stronger troops. See the note on the Battle line below.
// Mercenaries score at base — hired blades bring their arms and nothing else,
// exactly as the battle engine treats them.

import {
  RACES,
  RESEARCH_FIELDS,
  SCORE,
  SIEGE_COUNTERS,
  UNIT_STATS,
  WALL_STORES,
  wallsScoreAtLevel,
} from "../constants";
import { COUNTER_TYPES, type CounterType } from "../constants/buildings";
import type { RaceModifiers } from "../constants/races";
import { crewCounters } from "./combat/duel";
import { wallManning } from "./dailyReset";
import { level, military, veterancyBonus, type Player, type TroopCounts } from "./types";

type Arm = "footman" | "archer" | "cavalry";

/**
 * The race's effect on a unit's worth, as one number.
 *
 * Ranking is neither an attack nor a defence figure, so the global pair is
 * averaged and the per-arm modifier applied on top: a Dwarf footman is
 * ((1.00 + 1.05) / 2) × 1.30 = 1.33 of a human one, and their archer is 0.82.
 * Race is public on every profile, so this reveals nothing a rival could not
 * already work out — it just stops the ladder pretending a Dwarf shield wall
 * and a Gnoll one are the same wall.
 */
const raceUnitFactor = (race: RaceModifiers, arm: Arm): number =>
  ((race.attack + race.defence) / 2) * race.units[arm];

const armPower = (c: TroopCounts | undefined, arm: Arm, factor = 1): number => {
  if (!c) return 0;
  const at = (tier: "light" | "medium" | "heavy") => UNIT_STATS[arm][tier].power * factor;
  return n(c.light) * at("light") + n(c.medium) * at("medium") + n(c.heavy) * at("heavy");
};

/**
 * A score must never be NaN.
 *
 * This function reads a dozen fields off a saved Player, and a world that has
 * been through several schema changes will have empires missing some of them.
 * One `undefined` used to poison the whole sum — which is not a cosmetic
 * problem: the Records page filters on `rankingScore(p) > 0`, and `NaN > 0` is
 * false, so a single legacy empire showed as "NaN pts" and the Greatest Rulers
 * table rendered completely empty.
 */
const n = (v: number | undefined | null): number => (Number.isFinite(v) ? (v as number) : 0);

export interface ScorePart {
  label: string;
  points: number;
  /** What produced it, in the player's own numbers. */
  detail: string;
}

/**
 * The same sum as `rankingScore`, itemised.
 *
 * `rankingScore` delegates to this rather than duplicating the arithmetic, so
 * the tooltip can never quote a breakdown that does not add up to the number
 * beside it — the failure mode of every "explain this figure" panel written as
 * a second implementation.
 *
 * Only what a besieger could see from outside the gate is here. Gold, food,
 * housing, civilian buildings and your siege train are all excluded on
 * purpose, and the UI says so. (Spies and scouts DO count — hired ones at half.)
 */
export function rankingBreakdown(p: Player, told = true): ScorePart[] {
  // The sentences are for the tooltip. The ladder, the crown and every tick
  // want only the points, for every empire at once — so they are not written
  // unless somebody is going to read them.
  const say = (line: () => string) => (told ? line() : "");
  const a = p.army;
  const race = RACES[p.race] ?? RACES.human;
  if (!a) return [];
  const parts: ScorePart[] = [];

  // People. Spies and scouts both count, the hired at half.
  const workers = Object.values(p.workers ?? {}).reduce((sum, w) => sum + n(w), 0);
  const civs = n(p.idlePeasants) + workers;
  parts.push({
    label: "Civilians",
    points: civs * SCORE.PER_CIVILIAN,
    detail: say(() => `${civs.toLocaleString("en-US")} peasants & workers`),
  });
  const agents = n(a.spies) + n(a.scouts);
  const hiredAgents = n(a.mercenaries?.spies) + n(a.mercenaries?.scouts);
  parts.push({
    label: "Spies & scouts",
    points: agents * SCORE.PER_AGENT + hiredAgents * SCORE.PER_MERC_AGENT,
    detail: say(() => `${agents.toLocaleString("en-US")} of your own, ${hiredAgents.toLocaleString("en-US")} hired`),
  });

  // The battle line — yours and the hired. Sellswords count: they hold a wall
  // and they die like anyone else, and gold spent on them is real strength.
  //
  // VETERANCY IS IN HERE, and nowhere else on the board. It used to be a line of
  // its own, which said a seasoned army was worth points for being seasoned;
  // what is actually true is that a seasoned army is worth points because its
  // men hit harder. So the bonus multiplies the power of the REGULARS who carry
  // it, exactly as it does in a battle, and the ladder reports one thing —
  // strength — instead of strength plus a separate note about strength.
  //
  // It does not touch the sellswords HERE. In the field a sellsword fights
  // exactly as a regular does (see bonusPool), but the ladder scores them flat
  // and at a discount on purpose: rank is meant to show what you have built,
  // and an afternoon's gold should not buy it.
  const vet = 1 + veterancyBonus(n(a.experiencePoints));
  const line =
    (armPower(a.footmen, "footman", raceUnitFactor(race, "footman")) +
      armPower(a.archers, "archer", raceUnitFactor(race, "archer")) +
      armPower(a.cavalry, "cavalry", raceUnitFactor(race, "cavalry"))) *
    vet;
  const hired =
    armPower(a.mercenaries?.footmen, "footman") +
    armPower(a.mercenaries?.archers, "archer") +
    armPower(a.mercenaries?.cavalry, "cavalry");
  parts.push({
    label: "Battle line",
    points: line * SCORE.PER_POWER_POINT,
    detail: say(() => vet > 1
        ? `${Math.round(line).toLocaleString("en-US")} power — tier, race, and +${((vet - 1) * 100).toFixed(1)}% veterancy`
        : `${Math.round(line).toLocaleString("en-US")} power, tier & race counted`),
  });
  parts.push({
    label: "Sellswords",
    points: hired * SCORE.PER_POWER_POINT * SCORE.MERC_POWER_FACTOR,
    detail: say(() => `${Math.round(hired).toLocaleString("en-US")} power at ${Math.round(SCORE.MERC_POWER_FACTOR * 100)}% — hired blades bring arms, not blood`),
  });

  // Engineers are why a bombardier is not invisible: the corps is dual-use, so
  // the INVESTMENT shows while the COMPOSITION stays dark.
  const ownEngineers = n(a.siegeEngineers);
  const hiredEngineers = n(a.mercenaries?.engineers);
  const engineers = ownEngineers + hiredEngineers;
  parts.push({
    label: "Engineers",
    points: ownEngineers * SCORE.PER_ENGINEER + hiredEngineers * SCORE.PER_MERC_ENGINEER,
    detail: say(() => `${ownEngineers.toLocaleString("en-US")} of your own, ${hiredEngineers.toLocaleString("en-US")} hired — the siege train itself is never shown`),
  });

  // The Battlements score; the siege train does not. Two things count: the
  // Wall Engines engineers can actually man, and the Hoardings the wall has
  // room for. Fork Poles and ammunition are not rank.
  const wallLvl = level(p, "walls");
  const owned = a.siegeCounters ?? ({} as Record<CounterType, number>);
  const crewed = SCORE.SIEGE_REQUIRES_CREW ? crewCounters(owned, engineers) : owned;
  let counterPower = 0;
  let crewedCount = 0;
  for (const t of COUNTER_TYPES) {
    if (SIEGE_COUNTERS[t].group !== "engine") continue;
    const k = n(crewed[t as CounterType]);
    crewedCount += k;
    counterPower += k * SIEGE_COUNTERS[t].power;
  }
  const hoardings = Math.min(n(owned.hoardings), WALL_STORES.HOARDINGS_PER_WALL_LEVEL * wallLvl);
  // Fork Poles and the stores score by what they cost — see SCORE.PER_STORE_COST.
  let storePoints = 0;
  let storeCount = 0;
  for (const t of COUNTER_TYPES) {
    const c = SIEGE_COUNTERS[t];
    if (c.group === "engine" || t === "hoardings") continue;
    const k = n(owned[t as CounterType]);
    storeCount += k;
    storePoints += k * (c.gold + c.wood + c.stone + c.ore) * SCORE.PER_STORE_COST;
  }
  parts.push({
    label: "Battlements",
    points:
      (counterPower * SCORE.PER_POWER_POINT * SCORE.COUNTER_POWER_FACTOR + hoardings * SCORE.PER_HOARDING + storePoints) * race.siege,
    detail: say(() => `${crewedCount.toLocaleString("en-US")} manned Wall Engines, ${hoardings.toLocaleString("en-US")} Hoardings, ${storeCount.toLocaleString("en-US")} stores & Fork Poles — unmanned engines score nothing`),
  });

  // Walls — quadratic in level, scaled by integrity, race, and the GARRISON.
  const manned = wallManning(p);
  parts.push({
    label: "Walls",
    points: wallsScoreAtLevel(wallLvl) * n(p.wallIntegrity) * race.walls * manned,
    detail: say(() => wallLvl > 0
        ? `level ${wallLvl}, ${Math.round(n(p.wallIntegrity) * 100)}% sound, ${Math.round(manned * 100)}% manned — an empty Citadel is masonry`
        : "no walls raised"),
  });

  // (No veterancy line. It is folded into the Battle line above, because what
  //  veterancy IS on a ladder is stronger troops — see the note there.)

  // Research: the ranked fields only. The covert studies stay off the board.
  let ranked = 0;
  for (const f of RESEARCH_FIELDS) if (f.ranked) ranked += n(p.research?.levels?.[f.id]);
  parts.push({
    label: "Research",
    points: ranked * SCORE.PER_RESEARCH_LEVEL,
    detail: say(() => `${ranked} ranked levels — Tradecraft, Pathfinding & the trade fields are hidden`),
  });

  return parts;
}

export function rankingScore(p: Player): number {
  const score = rankingBreakdown(p, false).reduce((sum, part) => sum + part.points, 0);
  // Civilian buildings, housing and liquid wealth are NOT counted. Ranking is
  // what you can put in the field, not how comfortable your town is.
  return Number.isFinite(score) ? Math.round(score) : 0;
}
