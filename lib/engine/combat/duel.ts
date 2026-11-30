// The engine duel — where sieges are actually decided (spec/combat.md).
//
// Counters do not "cancel" engines any more. They SHOOT at them. Each type
// trades fire with the one it answers, every round, and both sides come away
// with wreckage. That single change is what turns a bombard from one decisive
// volley into a war of attrition: an attacker must grind the battery down
// before the walls will come down, and a defender who mends between volleys
// can hold out indefinitely.
//
// It also removes the need for any "suppression" constant — a battery that has
// shot half your trebuchets to splinters suppresses you by arithmetic.

import {
  ARTILLERY_DUEL,
  CATAPULT_ORDERS,
  COUNTER_DUEL,
  COUNTER_TYPES,
  ENGINEER_RISK,
  PARAPET,
  PARAPET_ORDERS,
  type ParapetPiece,
  SIEGE_COUNTERS,
  SIEGE_DESTROYED_BELOW,
  SIEGE_FIRE,
  SIEGE_GEAR,
  SIEGE_STANCE,
  WALL_EDGE,
  WALL_STORES,
  type TrebuchetOrder,
} from "../../constants";
import type { CounterType } from "../../constants/buildings";
import { rollBand, rollCount, type Rng } from "../rng";
import { mercTroops, troopTotal, type Player, type SiegeGearType } from "../types";
import { counterBatteryDelivery, effectiveness, siegeBonusPool, siegeDelivery } from "./model";

export const GEAR_TYPES: SiegeGearType[] = [
  "trebuchets",
  "ballistae",
  "siege_towers",
  "rams",
  "ladders",
  "ropes",
];

/** Engines crewed heaviest-first — a crew of five is better spent on a
 *  trebuchet than on five grapple teams. */
export function crewGear(
  gear: Record<SiegeGearType, number>,
  engineers: number,
): Record<SiegeGearType, number> {
  const out = { ropes: 0, ladders: 0, siege_towers: 0, rams: 0, ballistae: 0, trebuchets: 0 };
  let left = engineers;
  for (const t of GEAR_TYPES) {
    const can = Math.min(gear[t], Math.floor(left / SIEGE_GEAR[t].crew));
    out[t] = can;
    left -= can * SIEGE_GEAR[t].crew;
  }
  return out;
}

export function crewCounters(
  counters: Record<CounterType, number>,
  engineers: number,
): Record<CounterType, number> {
  const out = {
    forkpoles: 0,
    fire_pots: 0,
    boiling_oil: 0,
    hoardings: 0,
    counter_engine: 0,
    springalds: 0,
    rocks: 0,
  };
  let left = engineers;
  for (const t of COUNTER_TYPES) {
    const crew = SIEGE_COUNTERS[t].crew;
    // Wall Works and Wall Stores need nobody: everything owned is in play.
    const can = crew === 0 ? counters[t] : Math.min(counters[t], Math.floor(left / crew));
    out[t] = can;
    left -= can * crew;
  }
  return out;
}

/** On defence the engineers man the Wall Engines, heaviest first (see
 *  COUNTER_TYPES), and nothing else. A garrison's own siege train stays in its
 *  sheds: Springalds are the wall's bolt-throwers now. */
export const defenderCrews = (p: Player, engineers: number) => crewCounters(p.army.siegeCounters, engineers);

/**
 * THE PARAPET: how many Fire Pots, cauldrons of Boiling Oil, Fork Poles and
 * Rocks the garrison brings to bear in this attack. Each is bounded by what is in store, by the length of
 * the wall (PARAPET.PER_WALL_LEVEL), by what there is to use it on, and by
 * HANDS — the footmen and cavalry it takes to work them. Hands go to the jobs
 * in the garrison's standing order until they run out.
 */
export function manParapet(
  defender: Player,
  wallLevel: number,
  hands: number,
  train: Record<SiegeGearType, number>,
): Record<ParapetPiece, number> {
  const stock = defender.army.siegeCounters;
  const wanted: Record<ParapetPiece, number> = {
    fire_pots:
      (defender.army.firePotOrder ?? "towers") === "hold"
        ? 0
        : (train.siege_towers + train.rams) * WALL_STORES.POTS_PER_ENGINE,
    // No more oil than it takes to reach the scald cap, and none without rams.
    boiling_oil: train.rams > 0 ? Math.ceil(COUNTER_DUEL.OIL_SCALD_CAP / COUNTER_DUEL.OIL_SCALD_PER_CAULDRON) : 0,
    forkpoles: train.ladders,
    rocks: train.ropes * WALL_EDGE.TROOPS_PER_GRAPPLE * PARAPET.ROCKS_PER_KILL,
  };
  const out: Record<ParapetPiece, number> = { fire_pots: 0, boiling_oil: 0, forkpoles: 0, rocks: 0 };
  let left = Math.max(0, Math.floor(hands));
  for (const t of PARAPET_ORDERS[defender.army.parapetOrder ?? "towers"].order) {
    const n = Math.min(
      stock[t] ?? 0,
      PARAPET.PER_WALL_LEVEL[t] * wallLevel,
      wanted[t],
      Math.floor(left / PARAPET.HANDS[t]),
    );
    out[t] = n;
    left -= n * PARAPET.HANDS[t];
  }
  return out;
}

// ── Live engine state ───────────────────────────────────────────────────────

/** An engine park during a battle: how many are manned, and how whole they are.
 *  Power scales with health, so a battered park fires weaker — the attrition
 *  curve falls out of the model rather than being bolted on. */
export interface Park<T extends string> {
  crewed: Record<T, number>;
  integrity: Record<T, number>;
  destroyed: Partial<Record<T, number>>;
  worn: Partial<Record<T, number>>;
}

export function makePark<T extends string>(
  crewed: Record<T, number>,
  integrity: Record<T, number>,
): Park<T> {
  return { crewed: { ...crewed }, integrity: { ...integrity }, destroyed: {}, worn: {} };
}

const gearPower = (t: SiegeGearType, park: Park<SiegeGearType>) =>
  park.crewed[t] * SIEGE_GEAR[t].power * park.integrity[t];

const counterPower = (t: CounterType, park: Park<CounterType>) =>
  park.crewed[t] * SIEGE_COUNTERS[t].power * park.integrity[t];

/** Apply damage to one engine type. Health is a shared pool across the type;
 *  when it drains past the wreck threshold, engines are lost outright and the
 *  remainder carries over. Returns how many were destroyed. */
export function damagePark<T extends string>(
  park: Park<T>,
  t: T,
  damage: number,
  unitHealth: number,
): number {
  if (park.crewed[t] <= 0 || damage <= 0) return 0;
  const pool = park.crewed[t] * unitHealth * park.integrity[t];
  const remaining = Math.max(0, pool - damage);
  const newIntegrityAcrossAll = remaining / (park.crewed[t] * unitHealth);
  park.worn[t] = (park.worn[t] ?? 0) + (park.integrity[t] - newIntegrityAcrossAll);

  if (newIntegrityAcrossAll >= SIEGE_DESTROYED_BELOW) {
    park.integrity[t] = newIntegrityAcrossAll;
    return 0;
  }
  // Past the wreck line: engines are lost until the survivors are whole enough
  // to keep fighting.
  const survivors = Math.floor(remaining / (unitHealth * SIEGE_DESTROYED_BELOW));
  const lost = Math.max(0, park.crewed[t] - survivors);
  park.crewed[t] -= lost;
  park.destroyed[t] = ((park.destroyed[t] as number) ?? 0) + lost;
  park.integrity[t] =
    park.crewed[t] > 0 ? Math.min(1, remaining / (park.crewed[t] * unitHealth)) : 0;
  return lost;
}

// ── One round of the duel ───────────────────────────────────────────────────

export interface DuelRound {
  notes: string[];
  /** Fire Pots thrown, and what they burnt outright. */
  pots: number;
  burnt: Partial<Record<SiegeGearType, number>>;
  /** Stone on engines: damage dealt to each kind, and how many it broke. */
  gearDamage: Partial<Record<SiegeGearType, number>>;
  gearBroken: Partial<Record<SiegeGearType, number>>;
  counterDamage: Partial<Record<CounterType, number>>;
  countersBroken: Partial<Record<CounterType, number>>;
}

/** `damagePark`, keeping count of what was dealt and what it broke. */
function shoot<T extends string>(
  park: Park<T>,
  t: T,
  damage: number,
  health: number,
  dealt: Partial<Record<T, number>>,
  broken: Partial<Record<T, number>>,
): number {
  const pool = park.crewed[t] * park.integrity[t] * health;
  const lost = damagePark(park, t, damage, health);
  dealt[t] = (dealt[t] ?? 0) + Math.min(pool, Math.max(0, damage));
  if (lost > 0) broken[t] = (broken[t] ?? 0) + lost;
  return lost;
}

export interface DuelContext {
  attacker: Player;
  defender: Player;
  atkPark: Park<SiegeGearType>;
  defPark: Park<CounterType>;
  war: boolean;
  rng: Rng;
  /** Rolled once per battle — defenders shoot from a fixed emplacement at a
   *  known range, and that is worth something every round. */
  defenderEdge: number;
  /** How many volleys' worth this single resolution represents. Bombard passes
   *  BOMBARD_INTENSITY; a field battle leaves it at 1. */
  intensity?: number;
  /**
   * What share of the attacker's engine power is aimed at the battery at all.
   *
   * A field battle leaves this undefined and the engines fire at everything in
   * parallel, as they always did. A BOMBARD sets it, because artillery can only
   * spend its fire once and the siege stance is the choice of where — see
   * SIEGE_STANCE. Their counters are unaffected either way: the defender never
   * has anything else to shoot at.
   */
  returnShare?: number;
  /**
   * Restrict the duel to these engine types. Omitted, every paired type
   * resolves — an assault brings the whole park to the wall.
   *
   * A BOMBARD passes `["trebuchets"]`: it is an artillery exchange with no
   * soldiers in it, so the rams are still in camp and the escalade tackle is
   * still on the carts. Neither should be taking fire, and neither should be
   * returning it.
   */
  only?: SiegeGearType[];
  /** Fire Pots the garrison has the wall and the hands to throw — see
   *  `manParapet`. Omitted (a bombard), none are thrown. */
  pots?: number;
}

/** A besieging engine type the Tower Catapults still bother with: standing,
 *  and not yet beaten below the same floor that silences a Wall Engine. */
const unbeaten = (park: Park<SiegeGearType>, t: SiegeGearType): boolean =>
  park.crewed[t] > 0 && park.integrity[t] >= COUNTER_DUEL.SILENCE_FLOOR;

/**
 * What the besieger's trebuchets shoot at in the Battlements, in the order
 * they take it: Tower Catapults, then Springalds, then the Hoardings. A Wall
 * Engine beaten silent is no longer a target; a Wall Work is one until it is
 * gone. Null when there is nothing left to duel.
 */
export function trebuchetTarget(defPark: Park<CounterType>): CounterType | null {
  for (const t of ["counter_engine", "springalds"] as const) {
    if (defPark.crewed[t] > 0 && !counterSilenced(defPark, t)) return t;
  }
  return defPark.crewed.hoardings > 0 ? "hoardings" : null;
}

/**
 * How a trebuchet barrage divides between the Battlements and the masonry, by
 * the besieger's standing order (TREBUCHET_ORDERS). A trebuchet can only throw
 * its stone at one thing.
 *
 *   balanced   the accuracy it has against engines goes at the Battlements,
 *              the rest at the wall
 *   duel       sharper at the Battlements by COUNTER_FOCUS_BONUS and nothing
 *              at the wall — until there is nothing left to duel
 *   wall       everything at the wall
 */
export function trebuchetShares(attacker: Player, order: TrebuchetOrder, anythingToDuel: boolean) {
  if (order === "wall" || !anythingToDuel) return { counterShare: 0, structureShare: 1 };
  const base = siegeDelivery(attacker, "siege");
  if (order === "duel") {
    return { counterShare: Math.min(1, base * (1 + SIEGE_STANCE.COUNTER_FOCUS_BONUS)), structureShare: 0 };
  }
  return { counterShare: base, structureShare: 1 - base };
}

/** Fire Pots are thrown at one engine type: every ten burn one, and what is
 *  left over scorches the rest. Returns how many were burnt outright. */
function burn(park: Park<SiegeGearType>, t: SiegeGearType, pots: number): number {
  const burnt = Math.min(park.crewed[t], Math.floor(pots / WALL_STORES.POTS_PER_ENGINE));
  park.crewed[t] -= burnt;
  park.destroyed[t] = (park.destroyed[t] ?? 0) + burnt;
  const spare = pots - burnt * WALL_STORES.POTS_PER_ENGINE;
  if (spare > 0 && park.crewed[t] > 0) {
    const health = SIEGE_GEAR[t].health;
    damagePark(park, t, (spare / WALL_STORES.POTS_PER_ENGINE) * health * park.integrity[t], health);
  }
  return burnt;
}

/**
 * Resolve the siege duel: the Battlements against the besieger's train.
 *
 *   TOWER CATAPULTS  shoot trebuchets, ballistae and siege towers, shared out
 *                    by the garrison's standing order; a target that is beaten
 *                    or absent hands its share to the others.
 *   FIRE POTS        are thrown at siege towers and rams, and spent.
 *   TREBUCHETS       answer — at the Tower Catapults, then the Springalds,
 *                    then the Hoardings — with whatever share of their fire the
 *                    besieger's standing order allots to the duel.
 *
 * Everything is read before anything lands. Boiling Oil, the Springalds, the
 * Hoardings, Rocks and Fork Poles act on the HOST and are resolved by the
 * battle, not here.
 */
export function runDuelRound(ctx: DuelContext): DuelRound {
  const { attacker, defender, atkPark, defPark, war, rng } = ctx;
  const intensity = ctx.intensity ?? 1;
  const out: DuelRound = {
    notes: [], pots: 0, burnt: {}, gearDamage: {}, gearBroken: {}, counterDamage: {}, countersBroken: {},
  };

  const atkSiege = siegeBonusPool(attacker, war);
  const defSiege = siegeBonusPool(defender, war);
  // A BOMBARD passes `only`: an artillery exchange with no soldiers in it, so
  // the rams are in camp and the escalade tackle is on the carts.
  const here = (t: SiegeGearType) => !ctx.only || ctx.only.includes(t);
  // ── Read the field ────────────────────────────────────────────────────────
  const trebPower = here("trebuchets") ? gearPower("trebuchets", atkPark) : 0;
  const catapultFire = counterSilenced(defPark, "counter_engine")
    ? 0
    : counterPower("counter_engine", defPark) * (defSiege + ctx.defenderEdge) * counterBatteryDelivery(defender) * intensity;
  const target = trebuchetTarget(defPark);
  const returnFire = trebPower * atkSiege * (ctx.returnShare ?? siegeDelivery(attacker, "siege")) * intensity;

  // ── Tower Catapults ───────────────────────────────────────────────────────
  if (catapultFire > 0) {
    const order = CATAPULT_ORDERS[defender.army.catapultOrder ?? "duel"];
    const TARGETS = ["trebuchets", "ballistae", "siege_towers"] as const;
    const standing = TARGETS.filter((t) => here(t) && atkPark.crewed[t] > 0);
    // The unbeaten share it out; once every one of them is beaten, the fire
    // goes on whatever is still standing and finishes it.
    const live = standing.some((t) => unbeaten(atkPark, t)) ? standing.filter((t) => unbeaten(atkPark, t)) : standing;
    const weight = live.reduce((sum, t) => sum + order[t], 0);
    for (const t of live) {
      // A ballista is a light frame, and stone goes through it.
      const keen = t === "ballistae" ? SIEGE_FIRE.STONE_VS_BOLT_THROWERS : 1;
      const lost = shoot(
        atkPark, t, ((catapultFire * order[t]) / weight) * keen, SIEGE_GEAR[t].health, out.gearDamage, out.gearBroken,
      );
      if (lost > 0) out.notes.push(`Their Tower Catapults answer stone for stone and smash ${lost} of our ${label(t)}.`);
    }
  }

  // ── Fire Pots — thrown, and spent ─────────────────────────────────────────
  const potOrder = defender.army.firePotOrder ?? "towers";
  const pots = Math.min(ctx.pots ?? 0, defPark.crewed.fire_pots);
  if (potOrder !== "hold" && pots > 0) {
    const first = potOrder === "towers" ? "siege_towers" : "rams";
    let thrownInAll = 0;
    for (const t of [first, first === "rams" ? "siege_towers" : "rams"] as const) {
      if (!here(t) || atkPark.crewed[t] <= 0) continue;
      const thrown = Math.min(pots - thrownInAll, atkPark.crewed[t] * WALL_STORES.POTS_PER_ENGINE);
      if (thrown <= 0) continue;
      thrownInAll += thrown;
      const burnt = burn(atkPark, t, thrown);
      if (burnt > 0) out.burnt[t] = burnt;
      out.notes.push(
        burnt > 0
          ? `${thrown} fire pots burst against our ${label(t)} — ${burnt} of them burn to the axles.`
          : `${thrown} fire pots burst against our ${label(t)} and the timber is left scorched.`,
      );
    }
    out.pots = thrownInAll;
    defPark.crewed.fire_pots -= thrownInAll;
    defPark.destroyed.fire_pots = (defPark.destroyed.fire_pots ?? 0) + thrownInAll;
  }

  // ── The trebuchets answer ─────────────────────────────────────────────────
  if (returnFire > 0 && target) {
    // …and so is a Springald.
    const keen = target === "springalds" ? SIEGE_FIRE.STONE_VS_BOLT_THROWERS : 1;
    const lost = shoot(
      defPark, target, returnFire * keen, SIEGE_COUNTERS[target].health, out.counterDamage, out.countersBroken,
    );
    if (lost > 0) {
      out.notes.push(
        target === "hoardings"
          ? `Our engines tear ${lost} ${COUNTER_PLURAL[target]} off the parapet.`
          : `Our fire wrecks ${lost} ${COUNTER_PLURAL[target]}.`,
      );
    }
  }

  return out;
}

// ── Crews ───────────────────────────────────────────────────────────────────

/** How much health each crewed kind of engine had, and how many of it were
 *  manned — taken before a battle so `crewsKilled` can tell what was hit. */
export function parkHealth<T extends string>(park: Park<T>): Record<T, { manned: number; pool: number }> {
  const out = {} as Record<T, { manned: number; pool: number }>;
  for (const t of Object.keys(park.crewed) as T[]) {
    out[t] = { manned: park.crewed[t], pool: park.crewed[t] * park.integrity[t] };
  }
  return out;
}

/** Troops per engineer: is there an army around the crews? See ENGINEER_RISK. */
export function crewsCovered(p: Player): boolean {
  const troops =
    troopTotal(p.army.footmen) + troopTotal(p.army.archers) + troopTotal(p.army.cavalry) + mercTroops(p.army.mercenaries);
  return troops >= ENGINEER_RISK.COVER * (p.army.siegeEngineers + p.army.mercenaries.engineers);
}

/**
 * ENGINEER_RISK, applied to one side's park after a battle: for each crewed
 * kind of engine that lost at least TRIGGER of the health it started with, a
 * rolled share of the crews that manned it are killed. Returns the dead, to be
 * divided between hired and raised by the ordinary casualty rule.
 *
 * For PROJECTILES — the duel, the bombardment, Fire Pots. A sally kills crews
 * in the fight itself and is not judged here.
 */
export function crewsKilled<T extends string>(
  rng: Rng,
  before: Record<T, { manned: number; pool: number }>,
  park: Park<T>,
  crewOf: (t: T) => number,
  covered: boolean,
): number {
  let dead = 0;
  for (const t of Object.keys(before) as T[]) {
    const crew = crewOf(t);
    const { manned, pool } = before[t];
    if (crew <= 0 || pool <= 0) continue;
    const lost = 1 - (park.crewed[t] * park.integrity[t]) / pool;
    if (lost < ENGINEER_RISK.TRIGGER) continue;
    const chance = rollBand(rng, ENGINEER_RISK.CHANCE) * (covered ? 1 : ENGINEER_RISK.UNCOVERED);
    dead += rollCount(rng, manned * crew, Math.min(1, chance));
  }
  return dead;
}

// ── Artillery strength & the give-up rule ───────────────────────────────────

export const parkStrength = (park: Park<SiegeGearType>): number =>
  GEAR_TYPES.reduce((s, t) => s + gearPower(t, park), 0);

export const batteryStrength = (park: Park<CounterType>): number =>
  COUNTER_TYPES.reduce((s, t) => s + counterPower(t, park), 0);

/**
 * Has this counter type been beaten into silence?
 *
 * Per TYPE rather than per battery, because a defender may hold fresh Boiling
 * Oil beside shattered Counter-Engines and only the shattered ones should stand
 * down. Derived from integrity, so mending clears it — see SILENCE_FLOOR.
 */
export const counterSilenced = (park: Park<CounterType>, t: CounterType): boolean =>
  park.crewed[t] > 0 && park.integrity[t] < COUNTER_DUEL.SILENCE_FLOOR;

/** Whether ANY of the battery still answers. */
export const batteryAnswers = (park: Park<CounterType>): boolean =>
  COUNTER_TYPES.some((t) => park.crewed[t] > 0 && !counterSilenced(park, t));

/**
 * A battery falls silent only when BOTH conditions hold: seven-tenths of it is
 * wreckage AND what remains is at most half the attacker's strength.
 *
 * Requiring both is deliberate. With an OR, a defender who kept almost no
 * counters would qualify immediately and lose nothing — turtling by
 * under-investing would be free. Requiring 70% destroyed means you cannot
 * reach the give-up state without first being ground down to it, and paying
 * the engineers and engines on the way. Once silent, no more of either is
 * lost — but walls and buildings take fire freely.
 */
export function batterySilenced(startStrength: number, now: number, attackerStrength: number): boolean {
  if (startStrength <= 0) return true;
  const lost = 1 - now / startStrength;
  return lost >= ARTILLERY_DUEL.GIVE_UP_LOSS && now <= ARTILLERY_DUEL.GIVE_UP_STRENGTH * attackerStrength;
}

export function rollDefenderEdge(rng: Rng): number {
  return rollBand(rng, COUNTER_DUEL.DEFENDER_EDGE);
}

/** Battlement names as a COUNTED noun. `SIEGE_COUNTERS[ct].name` is the shop
 *  label, and half of it does not take a number — "3 Boiling Oil" reads as a
 *  typo. */
const COUNTER_PLURAL: Record<CounterType, string> = {
  rocks: "rocks",
  forkpoles: "fork poles",
  fire_pots: "fire pots",
  boiling_oil: "cauldrons",
  hoardings: "spans of hoarding",
  counter_engine: "Tower Catapults",
  springalds: "Springalds",
};

const LABELS: Record<SiegeGearType, string> = {
  ropes: "grapple teams",
  ladders: "ladder parties",
  siege_towers: "siege towers",
  rams: "battering rams",
  ballistae: "ballistae",
  trebuchets: "trebuchets",
};
const label = (t: SiegeGearType) => LABELS[t];
