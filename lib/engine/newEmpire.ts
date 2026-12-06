// Starting conditions for a new empire — every number from START in
// lib/constants/balance.ts (THE tuning file).

import { ACTION_TURNS, DEFAULT_TAX_RATE, NEWCOMER_SHIELD_HOURS, SPY_TURNS, TICKS_PER_HOUR } from "../constants";
import { HOUSING_PER_HEARTHSTEAD, LATE_START, START, TROOPS_PER_MUSTER_HALL } from "../constants/balance";
import type { Race } from "../constants/races";
import { emptyMercForce, emptySiegeCounters, emptySiegeGear, fullCounterIntegrity, fullGearIntegrity, type Player } from "./types";

export function newEmpire(opts: {
  id: string;
  name: string;
  race: Race;
  joinedAtTick?: number;
}): Player {
  const joinedAtTick = opts.joinedAtTick ?? 0;
  return {
    id: opts.id,
    name: opts.name,
    race: opts.race,
    clanDepartures: 0,

    idlePeasants: START.IDLE_PEASANTS,
    workers: {
      farmers: 0,
      quarrymen: 0,
      miners: 0,
      lumberjacks: 0,
      merchants: 0,
      researchers: 0,
    },
    army: {
      footmen: { light: START.LIGHT_FOOTMEN, medium: 0, heavy: 0 },
      archers: { light: 0, medium: 0, heavy: 0 },
      cavalry: { light: 0, medium: 0, heavy: 0 },
      siegeEngineers: 0,
      siegeGear: emptySiegeGear(),
      siegeCounters: emptySiegeCounters(),
      spies: 0,
      scouts: 0,
      siegeGearIntegrity: fullGearIntegrity(),
      siegeCounterIntegrity: fullCounterIntegrity(),
      mercenaries: emptyMercForce(),
      stamina: START.STAMINA,
      experiencePoints: 0,
      siegeExperiencePoints: 0,
    },

    gold: START.GOLD,
    bankedGold: 0,
    taxRate: DEFAULT_TAX_RATE,
    resources: {
      food: START.RESOURCES_EACH,
      wood: START.RESOURCES_EACH,
      stone: START.RESOURCES_EACH,
      ore: START.RESOURCES_EACH,
    },
    bankedResources: { food: 0, wood: 0, stone: 0, ore: 0 },
    turnsAvailable: ACTION_TURNS.START,
    spyTurnsAvailable: SPY_TURNS.START,
    onVacation: false,
    vacationTicksUsed: 0,
    starving: false,

    // Founding structures (START.BUILDINGS): level-1 banking so day-one raids
    // can't strip a newcomer bare, plus homes and barracks.
    buildings: { ...START.BUILDINGS },
    wallIntegrity: 1,
    buildingIntegrity: {}, // absent entries = full health

    research: { banked: {}, levels: {} },

    joinedAtTick,
    shieldUntilTick: joinedAtTick + NEWCOMER_SHIELD_HOURS * TICKS_PER_HOUR,
    recentAttackers: [],
    revengeUsed: [],

    battlesWon: 0,
    battlesLost: 0,
  };
}

/** Whole days between the age opening and this founding, capped where the
 *  head start stops growing. */
export function daysLate(foundedAtTick: number, ageStartedAtTick: number, turnsPerDay: number): number {
  const days = Math.floor((foundedAtTick - ageStartedAtTick) / turnsPerDay);
  return Math.max(0, Math.min(LATE_START.MAX_DAYS, days));
}

/**
 * The late joiner's head start (spec/ages.md §13): a SHARE of what a steady
 * player builds per day late, as people and an endowment of gold and goods.
 *
 * The people come in the starting empire's own proportions — a fifth of them
 * light footmen, so the garrison stays above the scatter line — and with the
 * Hearthsteads and Muster Halls to house them at the start's own spare room.
 * The gold and goods go into `endowment`, which only the realm's own works can
 * draw on. Nothing else: no buildings beyond housing, no research, no veterans.
 * A no-op when SHARE is 0 or the ruler is on time.
 */
export function grantLateStart(p: Player, days: number): Player {
  const share = LATE_START.SHARE;
  if (share <= 0 || days <= 0) return p;
  const people = Math.round(share * days * LATE_START.PEOPLE_PER_DAY);
  const troopShare = START.LIGHT_FOOTMEN / (START.LIGHT_FOOTMEN + START.IDLE_PEASANTS);
  const troops = Math.round(people * troopShare);
  p.idlePeasants += people - troops;
  p.army.footmen.light += troops;

  // Housing at the start's own ratio of beds to people.
  const bedsPerPeasant = ((START.BUILDINGS.hearthstead ?? 0) * HOUSING_PER_HEARTHSTEAD) / Math.max(1, START.IDLE_PEASANTS);
  const hearths = Math.ceil((p.idlePeasants * bedsPerPeasant) / HOUSING_PER_HEARTHSTEAD);
  p.buildings.hearthstead = Math.max(p.buildings.hearthstead ?? 0, hearths);
  const halls = Math.ceil(p.army.footmen.light / TROOPS_PER_MUSTER_HALL);
  p.buildings.muster_hall = Math.max(p.buildings.muster_hall ?? 0, halls);

  const gold = Math.round(share * days * LATE_START.GOLD_PER_DAY);
  const each = Math.round(share * days * LATE_START.RESOURCES_PER_DAY);
  p.endowment = { gold, resources: { food: each, wood: each, stone: each, ore: each } };
  return p;
}
