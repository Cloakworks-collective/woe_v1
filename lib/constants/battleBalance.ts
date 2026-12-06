// ═══════════════════════════════════════════════════════════════════════════
// THE BATTLE BALANCE FILE — every number that decides a fight, in one place.
//
// THE MODEL (read this first; the whole engine is one line)
// ────────────────────────────────────────────────────────────────────────────
//
//     damage = basePower × (1 + Σ bonuses) × delivery
//
//   · basePower  — what a unit or engine is worth, raw. Everything that can
//                  attack has Power; everything that can be hurt has Health.
//                  Walls, buildings, troops and engines all live on ONE scale,
//                  so "damage" means the same thing everywhere.
//
//   · bonuses    — ADDITIVE. Race, veterancy (XP), research, wall edge, clan
//                  war, bloodlust, unit-role bonuses. They all sum into a
//                  single pool, so adding a new bonus later contributes exactly
//                  what it says and never multiplies the whole stack.
//
//   · delivery   — MULTIPLICATIVE, and only three things qualify. Each answers
//                  "what FRACTION of my power actually shows up?":
//                     stamina        how much power you can bring
//                     effectiveness  how much applies to THIS target
//                     luck           how much lands today
//                  These are ratios, not bonuses. Ratios don't add.
//
// WHY THE SPLIT MATTERS: a trebuchet is 30% effective against walls. Fold that
// into the additive pool as "−70%" and a maxed attacker's trebuchet does ~79%
// of a ram's wall damage instead of 30% — the ram/trebuchet distinction dies.
// Effectiveness must stay a ratio. Same for stamina (exhaustion would cost 15%
// instead of 50%) and luck (the ±10% fog of war would shrink to ±3%).
//
// THERE IS NO SINGLE ANCHOR ANY MORE. The siege numbers were once fitted to
// "40 trebuchets level a Citadel in 10 bombards". That target is retired: a
// bombardment now stops the wall at the breach (WALL_BREACH_PIVOT) and burns
// the town, rams are the wall-breakers, and the tower shoots first. Move
// TREBUCHET power or WALL_HP_CURVE against `SIM_ONLY=bombard pnpm sim`.
//
// Units convention: frac · fraction 0–1   × · multiplier (1 = neutral)
//                   pwr  · power/health points (one shared scale)
// ═══════════════════════════════════════════════════════════════════════════

import type { Curve } from "./curves";

/** Effect text inside these tables is computed (`get does()`), so it always
 *  states the numbers in force — including an age's own ruleset. */
const pc = (x: number) => `${Math.round(x * 100)}%`;
/** The share of a random bombardment that falls on storehouses. */
const storeShare = () => {
  const total = BOMBARDABLE.reduce((s, b) => s + b.weight, 0);
  return total > 0 ? BOMBARDABLE.filter((b) => b.kind === "stores").reduce((s, b) => s + b.weight, 0) / total : 0;
};

// ─── 1 · RANDOM BANDS ───────────────────────────────────────────────────────

/** A randomised range. ALWAYS rolled with the battle's injected RNG so tests
 *  and simulations stay reproducible — never Math.random inside the engine. */
export interface Band {
  min: number;
  max: number;
}

// ─── 2 · UNIT POWER & HEALTH ────────────────────────────────────────────────

/**
 * Every arm at every tier, POWER and HEALTH given outright.
 *
 * This replaced a single TIER_SCALE multiplier (×1 / ×1.8 / ×3) applied to a
 * light unit's stats. One multiplier could not say what the arms needed to say:
 * an archer's power climbs steeply while its health barely moves, and a
 * footman's does the reverse. Under one scale every arm had the same SHAPE and
 * differed only in starting numbers, which made the three arms interchangeable
 * once you had done the arithmetic.
 *
 * Read down a column to see what a tier buys; read across a row to see what an
 * arm IS:
 *
 *   footman   13/25 → 20/40 → 30/65    the line. Least power, most health.
 *   archer    20/16 → 30/30 → 55/40    the damage. Most power at every tier,
 *                                      least health — which is the check on
 *                                      it.
 *   cavalry   18/25 → 28/40 → 50/65    the hammer. A footman's health with
 *                                      most of an archer's power, dearest by
 *                                      far, and murderous in a sortie.
 *
 * Costs still scale flat by tier (TIER_COST_MULT ×1 / ×2 / ×4), so these
 * numbers alone decide whether a tier is worth its price.
 */
export const UNIT_STATS = {
  footman: {
    light: { power: 13, health: 25 },
    medium: { power: 20, health: 40 },
    heavy: { power: 30, health: 65 },
  },
  archer: {
    light: { power: 20, health: 16 },
    medium: { power: 30, health: 30 },
    heavy: { power: 55, health: 40 },
  },
  cavalry: {
    light: { power: 18, health: 25 },
    medium: { power: 28, health: 40 },
    heavy: { power: 50, health: 65 },
  },
} as const;

// Engineers have no stats of their own. They crew engines; when a sortie
// reaches the siege lines they fight and die as light footmen
// (UNIT_STATS.footman.light), and enemy fire kills them by ENGINEER_RISK.

// ─── 3 · THE EFFECTIVENESS MATRIX ───────────────────────────────────────────
// The single most important table in the game. Read a row to learn what a
// thing is FOR. A zero means "this weapon cannot touch that target at all".
//
// Rams read 1.00 against walls and 0 against everything else: they are the
// wall-breaker and nothing more. Trebuchets read 0.30 — inaccurate, but the
// only engine that reaches walls, buildings AND engines. That contrast IS the
// siege game.

export type TargetKind = "troops" | "walls" | "buildings" | "siege";

export const EFFECTIVENESS: Record<string, Record<TargetKind, number>> = {
  // Field troops — they fight men, never masonry.
  footman: { troops: 1.0, walls: 0, buildings: 0, siege: 0 },
  archer: { troops: 1.0, walls: 0, buildings: 0, siege: 0 },
  cavalry: { troops: 1.0, walls: 0, buildings: 0, siege: 0 },

  // Offensive engines.
  rams: { troops: 0, walls: 1.0, buildings: 0, siege: 0 },
  /** The dedicated anti-troop engine, and now the ONLY one: trebuchets gave up
   *  their share of this so each engine has exactly one job. 0.10 -> 0.60. */
  ballistae: { troops: 0.3, walls: 0, buildings: 0, siege: 0 },
  /** Walls, buildings and engines — never men. It used to read 0.15 against
   *  troops as well, which made it the only engine doing three jobs at once and
   *  left the ballista with no identity of its own. */
  trebuchets: { troops: 0, walls: 0.3, buildings: 0.2, siege: 0.2 },
  /** Escalade tools deal no damage — they carry troops over the wall. */
  ropes: { troops: 0, walls: 0, buildings: 0, siege: 0 },
  ladders: { troops: 0, walls: 0, buildings: 0, siege: 0 },
  siege_towers: { troops: 0, walls: 0, buildings: 0, siege: 0 },

  // Tower Catapults — purpose-built, point-blank, and they only ever shoot at
  // engines. 0.30 where a trebuchet reads 0.20: half again as accurate at the
  // one job they have. Not perfect: a machine throwing at a distant target
  // misses like any other. This is the LEVEL-0 figure; the research ramp lives
  // in SIEGE_ACCURACY.counterBattery (see counterBatteryDelivery).
  counter_engine: { troops: 0, walls: 0, buildings: 0, siege: 0.3 },
  /** A ballista on a wall: the same one job. */
  springalds: { troops: 0.3, walls: 0, buildings: 0, siege: 0 },
};

/** SIEGECRAFT raises the trebuchet's delivery against structures
 *  (and its counter-battery fire) — the ONE research that moves a gate rather
 *  than the additive pool, which is exactly why it is so strong. Interpolated
 *  linearly from level 0 to MAX_FIELD_LEVEL. */
export const SIEGE_ACCURACY = {
  walls: { from: 0.3, to: 0.6 },
  buildings: { from: 0.2, to: 0.5 },
  siege: { from: 0.2, to: 0.4 },
  /** The bolt-throwers — the besieger's ballistae and the wall's Springalds —
   *  against troops, on the same band as the Tower Catapults: all four
   *  throwers are aimed by the one field. */
  bolts: { from: 0.3, to: 0.6 },
  /**
   * The DEFENDER's counter-battery fire, on exactly the same shape as the
   * attacker's: half again the trebuchet's accuracy at level 0, doubling at
   * mastery, so the field is worth taking on both sides of a siege.
   *
   *   trebuchet vs engines   0.20 → 0.40
   *   counter   vs engines   0.30 → 0.60
   *
   * Was 1.00 → 1.30, which made the counter a perfect weapon and then a better
   * than perfect one. A delivery gate is "what FRACTION of my power shows up"
   * (see the header) and a fraction cannot exceed 1 — that entry was an
   * additive bonus wearing a gate's clothes, compounding where it should have
   * summed. Every gate in the file is under 1.0 again.
   */
  counterBattery: { from: 0.3, to: 0.6 },
};

// ─── 4 · WALLS ──────────────────────────────────────────────────────────────

/**
 * The wall's defence edge, and the two things that dilute it.
 *
 * BASE is what a defender enjoys behind whole masonry, and it does NOT grow
 * with wall level — a standing wall is a standing wall. What level buys is
 * durability (WALL_HP_CURVE). Every defender behind
 * intact masonry gets the full edge, however many attackers come.
 *
 * Two dilutions, applied together:
 *
 *   TACKLE   troops carried over by rope, ladder or siege tower fight with no
 *            wall against them at all; the rest climb bare stone into BASE.
 *            Blended by how many of the host got over (blendWallEdge).
 *   NUMBERS  a wall has a LENGTH. Only so many attackers can be met at the
 *            parapet; the rest spill round and fight as if there were no wall
 *            at all.
 *
 * The second is the one that gives wall level a say in who WINS. Before it, a
 * 500-strong garrison fell to 500 attackers behind no wall and behind a Citadel
 * alike: the edge was the same +50% however many came, so level decided nothing
 * but how long the masonry lasted. It also makes NUMBERS the counter to walls
 * and quality not — three thousand heavy foot are covered where nine thousand
 * light are covered a third — which is exactly the right way round, and gives
 * cheap troops a job.
 */
export const WALL_EDGE = {
  /** Additive bonus to every defending unit behind an intact wall. */
  BASE: 0.5, // frac
  /** Troops carried over the wall per crewed escalade team. Whoever gets over
   *  — by rope, ladder or tower — fights the garrison on level terms: the
   *  wall gives no edge at all against them. Everyone else climbs bare stone
   *  into BASE. */
  TROOPS_PER_GRAPPLE: 10,
  TROOPS_PER_LADDER: 30,
  TROOPS_PER_TOWER: 100,
};

/** Wall HEALTH as a curve of x = wall level. Quadratic 30,000 × level²:
 *  a Timber Palisade (1) is 30,000 and falls to a few volleys; the Citadel (10)
 *  is 3,000,000. Damage persists between battles until repaired.
 *
 *  Raised from 10,000 to 30,000 in 2026-08 so that a siege is a campaign
 *  rather than an afternoon: a defender who mends between attacks (repair
 *  costs half the damage) can outlast a besieger who cannot keep engines in
 *  the field. Re-derive with `SIM_ONLY=bombard pnpm sim`
 *  before moving it again. */
export const WALL_HP_CURVE: Curve = { kind: "polynomial", coefficients: [0, 0, 30000] };

/** Bombard fire pounds the walls until integrity falls to this, THEN spills
 *  onto the town. Ram crews join the assault at the same threshold. */
export let WALL_BREACH_PIVOT = 0.5; // frac

// ─── 5 · BUILDINGS ──────────────────────────────────────────────────────────

/** Building HEALTH as a curve of x = building level. Buildings are softer than
 *  walls — they were never built to be shot at. Exactly a tenth of a wall at
 *  every level: same quadratic shape, a tenth the coefficient. */
export const BUILDING_HP_CURVE: Curve = { kind: "polynomial", coefficients: [0, 0, 3000] };

/**
 * Health per INSTANCE for the counted structures, which have no level to square.
 *
 * A quadratic read of a count is nonsense: `level()` on a counted building
 * returns how MANY you own, so BUILDING_HP_CURVE would price a 240-hall
 * barracks at 172,800,000 health — fifty-seven Citadels. Linear is the only
 * shape that means anything here. Twenty cottages are twenty cottages; they are
 * not one enormous cottage.
 *
 * A Muster Hall is twice a Hearthstead because it is built to house soldiers
 * and their kit rather than a family, and because losing beds costs an empire
 * more than losing housing does — the army cannot be replaced in a day.
 *
 * For scale: 100 Hearthsteads is 200,000, a level-8 building. A 240-hall
 * barracks is 960,000, a shade over three level-10 buildings — heavy, but they
 * are 240 separate structures and only reachable after the wall has fallen.
 */
export const COUNTED_HP_PER_UNIT: Record<string, number> = {
  hearthstead: 2000,
  muster_hall: 4000,
};

/** Artillery cracks a structure open but never levels it. */
export let BUILDING_INTEGRITY_FLOOR = 0.5; // frac

// ─── 6 · SIEGE ENGINES ──────────────────────────────────────────────────────
// Power feeds the effectiveness matrix above. Health is what counter-fire eats.
// Costs are gold/wood/ore only — stone belongs in buildings now.

/**
 * SIEGE IS NOT CHEAP. These prices were set by hand, piece by piece (2026-11),
 * replacing a flat ×5 placeholder: a trebuchet is 120,000 gold, and a siege
 * tower is worth twenty times the Fire Pots that burn it. The Battlements'
 * heavy pieces are the ones that cost STONE — they are built into the wall.
 */
export const SIEGE_GEAR = {
  // Ropes and ladders have no health: nothing can damage them. Their answer is
  // on the parapet (Rocks, Fork Poles), and it falls on the troops climbing.
  ropes: { power: 0, health: 0, crew: 1, gold: 300, wood: 0, stone: 0, ore: 200, foundryLevel: 1 },
  ladders: { power: 0, health: 0, crew: 1, gold: 500, wood: 2000, stone: 0, ore: 0, foundryLevel: 3 },
  /** The wall-breaker. Fragile, needs a footman crew to push it, and does
   *  nothing at all once the wall is down. */
  rams: { power: 300, health: 600, crew: 2, gold: 20000, wood: 5000, stone: 0, ore: 5000, foundryLevel: 5 },
  /** The engine that kills men — see SIEGE_FIRE for how hard. */
  ballistae: { power: 400, health: 800, crew: 3, gold: 30000, wood: 10000, stone: 0, ore: 5000, foundryLevel: 7 },
  /** The only engine that reaches walls, buildings and the Battlements. What
   *  lands is its power times the Siegecraft band for the target
   *  (SIEGE_ACCURACY). */
  trebuchets: { power: 400, health: 1000, crew: 5, gold: 120000, wood: 20000, stone: 0, ore: 10000, foundryLevel: 9 },
  /** Carries 100 troops over the wall — three ladders' worth in one engine, and
   *  they arrive fighting a much reduced wall edge. Fire is its answer. */
  siege_towers: { power: 0, health: 1500, crew: 4, gold: 100000, wood: 30000, stone: 0, ore: 8000, foundryLevel: 7 },
};

export type SiegeGearKey = keyof typeof SIEGE_GEAR;

/**
 * THE BATTLEMENTS — everything a garrison fights a siege with. Three kinds:
 *
 *   WALL ENGINES  crewed by engineers; they wear, and stand down when beaten
 *                 below COUNTER_DUEL.SILENCE_FLOOR until mended.
 *   WALL WORKS    built onto the wall; no crew. They are worn away by what
 *                 they stop.
 *   WALL STORES   ammunition. No crew, and SPENT when thrown — a pot or a
 *                 cauldron is used once. How much a wall can hold is capped by
 *                 its level (WALL_STORES).
 *
 * `does` is the one line a player reads in the shop.
 */
export const SIEGE_COUNTERS = {
  /** The artillery duel's other half: it shoots the besieger's engines, by the
   *  garrison's standing order (CATAPULT_ORDERS). 800 health against the
   *  trebuchet's 1,000 — it wins on rate of fire and the emplacement edge, not
   *  on being harder to break. Was "Counter-Engines". */
  counter_engine: { group: "engine", power: 400, health: 800, crew: 5, gold: 120000, wood: 20000, stone: 10000, ore: 10000, foundryLevel: 10, name: "Tower Catapults",
    does: "Stone-throwers on the towers. They shoot the besieger's trebuchets, ballistae and siege towers — which first is your standing order." },
  /** A ballista on the wall. Shoots the attacking HOST, and harder than a
   *  ballista in the field — see SIEGE_FIRE. */
  springalds: { group: "engine", power: 400, health: 800, crew: 3, gold: 30000, wood: 10000, stone: 5000, ore: 5000, foundryLevel: 8, name: "Springalds",
    does: "Bolt-throwers mounted on the wall. They shoot the attacking troops, and far harder than a ballista in the field." },
  /** The answer to ladders. A tool, not ammunition: it is not spent, and
   *  nothing shoots at it. The garrison's troops work it (PARAPET). */
  forkpoles: { group: "work", power: 0, health: 0, crew: 0, gold: 300, wood: 500, stone: 0, ore: 0, foundryLevel: 2, name: "Fork Poles",
    get does() { return `Each pushes one scaling ladder off the wall: its troops do not get over, and ${pc(PARAPET.PUSHED_KILLED)} of them are killed in the fall. Worked by ${PARAPET.HANDS.forkpoles} of your troops.`; } },
  /** Timber galleries over the parapet. Each shelters the garrison from a share
   *  of one ballista (HOARDING), and takes the fire it stops. */
  hoardings: { group: "work", power: 0, health: 1200, crew: 0, gold: 5000, wood: 2000, stone: 2000, ore: 2000, foundryLevel: 4, name: "Hoardings",
    get does() { return `Timber galleries that shelter your troops from ballistae. ${Math.round(1 / HOARDING.BALLISTAE_SHELTERED)} of them neutralise one ballista; the fire they stop wears them away.`; } },
  /** Ammunition against timber: ten pots burn a siege tower or a ram. */
  fire_pots: { group: "store", power: 0, health: 0, crew: 0, gold: 5000, wood: 0, stone: 0, ore: 1000, foundryLevel: 6, name: "Fire Pots",
    get does() { return `Ammunition, spent when thrown. ${WALL_STORES.POTS_PER_ENGINE} pots burn one siege tower or one battering ram — which first is your standing order. Each is thrown by ${PARAPET.HANDS.fire_pots} of your troops.`; } },
  /** Ammunition against the men on the beams — it does nothing to the ram. */
  boiling_oil: { group: "store", power: 0, health: 0, crew: 0, gold: 500, wood: 0, stone: 0, ore: 2000, foundryLevel: 3, name: "Boiling Oil",
    get does() { return `Ammunition, spent when poured. Each cauldron scalds ${pc(COUNTER_DUEL.OIL_SCALD_PER_CAULDRON)} of the troops pushing the rams. Poured by ${PARAPET.HANDS.boiling_oil} of your troops.`; } },
  /** Ammunition against the men on the ropes. Was Bill-hooks, which cut the
   *  rope; rocks kill the climber and leave the rope hanging. */
  rocks: { group: "store", power: 0, health: 0, crew: 0, gold: 100, wood: 0, stone: 100, ore: 0, foundryLevel: 1, name: "Rocks",
    get does() { return `Ammunition, spent when thrown. Every ${PARAPET.ROCKS_PER_KILL} rocks kill one soldier climbing a rope. Each is thrown by ${PARAPET.HANDS.rocks} of your troops.`; } },
} as const;

export type CounterKey = keyof typeof SIEGE_COUNTERS;

/** An engine still standing but battered fires proportionally weaker — power
 *  scales with surviving health. Below this fraction it is wreckage: destroyed
 *  outright, not repairable. */
export let SIEGE_DESTROYED_BELOW = 0.2; // frac of max health

/** Mending an engine costs this share of its build cost, scaled by damage —
 *  so building from scratch is ~3× the price of repairing. */
export let SIEGE_REPAIR_COST_FACTOR = 1 / 3;

/** Selling an engine back returns this share of its build cost. The pressure
 *  valve when the treasury runs dry. */
export let SIEGE_SALVAGE_VALUE = 0.5; // frac

// ─── 7 · THE COUNTER DUEL ───────────────────────────────────────────────────
// Every round of a castle attack, revenge or bombard, each counter type trades
// fire with the engine it answers. Survivors go on to do their real job.

export const COUNTER_DUEL = {
  /** Defenders shoot from a fixed emplacement at a known range, against
   *  engines crawling toward them. Rolled once per battle. */
  DEFENDER_EDGE: { min: 0.1, max: 0.2 } as Band,
  /**
   * THE TOWER SHOOTS FIRST. Tower Catapults are sighted on ground they have
   * measured; trebuchets have to be wheeled up and ranged in under their fire.
   * This is the share of the catapults' damage that lands BEFORE the
   * trebuchets answer: at 1 the trebuchets reply only with what is still
   * standing, at 0 the two fire at the same moment (as they once did, which
   * made an even duel between masters mutual destruction). It is what makes
   * the defender win an even duel at every level of Siegecraft.
   */
  FIRST_STRIKE: 1, // frac

  /** Boiling oil is poured on the men pushing the rams, and it is the one
   *  thing in the Battlements that kills troops outright. Per cauldron POURED
   *  (each is spent), up to the cap — the garrison pours no more than it takes
   *  to reach it. The ram itself is not touched: fire does that. */
  OIL_SCALD_PER_CAULDRON: 0.1, // frac of the ram crew
  OIL_SCALD_CAP: 0.6, // frac

  /**
   * SILENCE. A counter ground below this share of its own health is wreckage,
   * and the crews are pulled back off it. It takes no further part — it neither
   * fires nor is fired at — until somebody mends it.
   *
   * PERSISTENT, and derived rather than stored: it is simply "is this type's
   * integrity under the floor", so a bombardment the next morning finds the guns
   * still silent, and `repairSiege` sets integrity to 1 and brings them back
   * with no flag to clear and nothing to keep in sync.
   *
   * Deliberately just ABOVE SIEGE_DESTROYED_BELOW (0.20), and the gap is the
   * whole design: engines are still wrecked on the way down, so a besieger can
   * really hurt a battery — but the survivors stand down before they can be
   * annihilated. You can break a battery; you cannot erase one. The price the
   * defender pays is that the wall is naked until they come back and pay for
   * the repairs.
   *
   * Defender-side only. An attacker's engines are in the field by choice and
   * have nowhere to be pulled back to.
   */
  SILENCE_FLOOR: 0.25, // frac of engine health
};

/**
 * WHEN ENGINEERS DIE. One rule, for every engine in the game and both sides.
 *
 * If a battle takes at least TRIGGER of the health of one kind of crewed
 * engine — the trebuchets, say, or the Tower Catapults — then a share of the
 * crews manning that kind die: CHANCE, rolled once. A scratch kills nobody.
 *
 * Crews need an army around them. If their side's troops number less than
 * COVER times its engineers (hired and raised counted alike, on both sides of
 * the comparison), the chance is UNCOVERED times as high. A siege park with no
 * host to guard it is a massacre waiting for someone to notice — which is also
 * what becomes of the crews of a ruler whose army has been cut from under
 * them. In a bombardment the besieger's army counts although it does not
 * fight: it is standing guard over the gun-line.
 *
 * Who the dead are is the ordinary casualty rule: the hired take MERC_SHARE,
 * your own cost HEARTHSWORN.RESOLVE times as much, and PEACE_MERCY spares a
 * share outside a declared war.
 */
export const ENGINEER_RISK = {
  TRIGGER: 0.1, // frac of that engine kind's health lost in the battle
  CHANCE: { min: 0.1, max: 0.2 } as Band, // frac of its crews
  COVER: 10, // troops per engineer
  UNCOVERED: 3, // × the chance without it
};

// ─── 8 · THE SORTIE ─────────────────────────────────────────────────────────
// Cavalry are useless on a wall and murderous in the open. That asymmetry is
// the point: a cavalry-heavy defender rides out; a footman-heavy one holds.
// The defender chooses whether to sortie at all (a standing order).

// A sortie is the cavalry and footmen steps fought AGAIN, in front of the
// siege lines, by the same rules as the main battle (see LINE_HOLD):
//
//   CAVALRY   held two-for-one by the besieger's horse; the rest ride round
//             into their footmen.
//   FOOTMEN   held two-for-one by the besieger's footmen; the rest go at their
//             horse.
//   THE REAR  whatever gets past BOTH line arms reaches the archers and
//             engineers standing at the engines. Half of what lands there goes
//             into the park, half into the men holding it.
//
// Both sides take losses, and the gates only open at all if the garrison
// clears TRIGGER_RATIO.
//
// The sally's own numbers belong to the garrison: SURPRISE on everything it
// lands, and ENGINE_WRECK on what reaches the siege park. The besieger's
// footmen and cavalry fight at flat power, and their archers and engineers —
// caught at the engines — fight and die as light footmen.

export const SORTIE = {
  /** Only worth attempting when the defender's field arm outweighs the
   *  attacker's screen by this much. */
  TRIGGER_RATIO: 1.5, // ×
  /**
   * A garrison will not open its gates below this much stamina. Tired men do
   * not counter-attack — they hold the wall and wait.
   *
   * Note how far ABOVE `STAMINA.MERCY_FLOOR` (40) this sits. Between the two a
   * defender is well enough to fight but not well enough to sally, which is the
   * band the whole clause exists to create: sorties are a FIRST answer, not a
   * last one. A garrison being ground down stops riding out long before it
   * stops fighting.
   */
  MIN_STAMINA: 70, // of STAMINA.MAX
  /**
   * …and not with a gutted screen. Measured against the hire cap in the arms
   * that actually ride out — footmen and cavalry — because sellswords absorb
   * CASUALTY_SPLIT.MERC_SHARE of every blow aimed at their rank, and riding out
   * without them means the charge is paid for in your own population.
   *
   * Archer and engineer sellswords are deliberately not counted: they stay
   * behind the wall and cannot cushion a charge they are nowhere near.
   */
  MIN_SCREEN: 0.7, // frac of the hire cap in footmen + cavalry
  /**
   * SURPRISE. A sally is the garrison choosing its moment: the gates open on
   * a besieger who was watching the wall. Everything the sallying cavalry and
   * footmen land is worth this much more — on the siege line and at the rear
   * alike. It belongs to the army riding out and to nobody else. (It replaces
   * the old +50% for sallying horse alone.)
   */
  SURPRISE: 1.0, // frac — the sally hits twice as hard
  /**
   * What a breakthrough is worth against the ENGINES themselves. Riders among
   * a siege park wreck it: a blow sized to kill a man is nothing to a
   * trebuchet's frame, so without this six hundred riders took 6% off forty of
   * them. This is the only number that says how good soldiers are at smashing
   * machines — the matchup bonuses against crews are for the crews.
   */
  ENGINE_WRECK: 10, // ×
  /** Of what the breakthrough lands, this share goes into the siege park and
   *  the rest into the people defending it — under the "Both" and "Engines and
   *  crews" orders (SALLY_ORDERS). Riders come for the engines, but they have
   *  to go through people to reach them. */
  ENGINE_SHARE: 0.5, // frac
  /**
   * What each side's order does to the ARCHERS' share of a breakthrough. They
   * take their full share by headcount when the sally is at "Both" and they
   * stand. Falling back (ARCHER_ORDERS) multiplies it by this, and so does a
   * sally at "Engines and crews" — full, half, half, a quarter. A sally never
   * spares the archers outright. What they do not take falls on the engineers.
   */
  ARCHER_STEP: 0.5, // frac
};

// ─── 9 · UNIT ROLES ─────────────────────────────────────────────────────────
// Where each arm earns its keep. Archers are lethal from a parapet; footmen
// hold it; cavalry are wasted on it but own the counter-charge. On the other
// side, footmen push rams best and archers barely at all.

/** Battering rams are pushed by hand. Crew is drawn footmen first, then
 *  cavalry, then archers — and how well the ram works depends on who is
 *  pushing it. Ram crews take no part in the assault until the wall is
 *  breached (WALL_BREACH_PIVOT), and boiling oil can kill them where they
 *  stand. */
export const RAM_CREW = {
  /**
   * Hands on the beams per ram — and therefore hands OUT of the battle line
   * until the gate gives.
   *
   * Was 20, which quietly decided sieges. Thirty rams committed 600 men drawn
   * FOOTMEN FIRST, so a besieger who brought a proper battering train had no
   * screen left standing when the defender rode out: the sortie met archers
   * and engineers directly however many footmen were mustered. At 6 the same
   * thirty rams cost 180 hands, the screen survives to hold the siege lines,
   * and the SORTIE hold multipliers mean what they say they mean.
   */
  TROOPS_PER_RAM: 6,
  /**
   * The ram's wall damage, multiplied. A ram reads 100% against masonry and is
   * described as THE wall-breaker, but at 300 power ten of them took 67 attacks
   * to breach a Stone Footing and 417 to breach a Citadel — which is not a
   * wall-breaker, it is a rounding error with a crew of 200.
   *
   * Applied to the wall damage ONLY, never to the ram's raw power, because
   * `parkStrength` sums that raw power for the crew-risk threshold and a 20x
   * ram would drown every other engine in it.
   */
  /** Raised from 20 (2026-11) so that TEN rams take about a tenth off a Citadel
   *  in one castle attack, and four tenths off a Curtain Wall — measured, with
   *  full crews and no oil: 10.2% and 40.8%. */
  WALL_MULTIPLIER: 85, // ×
  PRIORITY: ["footman", "cavalry", "archer"] as const,
  EFFECTIVENESS: { footman: 1.2, cavalry: 1.1, archer: 1.0 },
};

// ─── 9b · WHAT THE ENGINES AND THE BATTLEMENTS DO ───────────────────────────

/**
 * How hard the bolt-throwers hit TROOPS, as a multiple of the engine's plain
 * shot (power × effectiveness). At 1 ten ballistae killed less than one man in
 * a castle attack; they are meant to be the deadliest thing on the field.
 */
export const SIEGE_FIRE = {
  BALLISTA: 40, // × — the besieger's ballistae (50 until a 20% trim)
  /** Springalds shoot DOWN. This is their figure from an intact wall; it falls
   *  to the ballista's as the wall is broken under them. */
  SPRINGALD_ON_WALL: 64, // × (80 until the same trim)
  /**
   * BOLT-THROWERS ARE GLASS. A stone-thrower's fire is worth this much more
   * against one: Tower Catapults against ballistae, trebuchets against
   * Springalds. A ballista or a Springald is a light frame built to kill men,
   * and it does not survive being shot at by something built to kill engines —
   * so a ruler who brings ballistae without trebuchets to keep the catapults
   * busy, or mounts Springalds with no Tower Catapults in front of them, loses
   * them.
   */
  STONE_VS_BOLT_THROWERS: 3, // ×
  /** Of the trebuchet fire that MISSES the Battlements, the share that strikes
   *  the wall beneath them (and is then subject to the accuracy against walls).
   *  Fire that misses the wall itself is lost. */
  MISS_ONTO_WALL: 0.5, // frac
};

/** Each Hoarding shelters the garrison from this share of ONE ballista — five
 *  of them neutralise one. The fire they stop lands on the Hoardings. */
export const HOARDING = {
  BALLISTAE_SHELTERED: 0.2, // ballistae per hoarding
};

/**
 * WALL STORES — ammunition, and the works that need no crew. With nobody to
 * man them the "you may only keep what you can crew" rule cannot bound them, so
 * the WALL does: a higher wall has more room in its towers.
 */
export const WALL_STORES = {
  /** Pots it takes to burn one siege tower, or one ram. Fewer scorch it. */
  POTS_PER_ENGINE: 10,
  FIRE_POTS_PER_WALL_LEVEL: 200,
  ROCKS_PER_WALL_LEVEL: 200,
  BOILING_OIL_PER_WALL_LEVEL: 3,
  HOARDINGS_PER_WALL_LEVEL: 10,
  /** A Fork Pole is not spent, so a wall keeps exactly as many as it can use
   *  in one attack (PARAPET.PER_WALL_LEVEL). */
  FORK_POLES_PER_WALL_LEVEL: 2,
};

/**
 * THE PARAPET — what the garrison's own hands do in one attack. Fire Pots,
 * Boiling Oil, Fork Poles and Rocks need no engineers; they need TROOPS on the
 * wall, and a wall is only so long.
 *
 *   PER_WALL_LEVEL  the most of each a wall can bring to bear in one attack
 *   HANDS           troops it takes to work one — footmen and cavalry only;
 *                   the archers are busy shooting. They still fight afterwards.
 *
 * A garrison too thin to work all four mans them in its standing order
 * (PARAPET_ORDER, unless they have arranged their own) until it runs out of hands.
 */
export const PARAPET = {
  /** Oil's figure is its whole store: what limits the pouring is the scald
   *  cap (COUNTER_DUEL.OIL_SCALD_CAP), not the length of the wall. */
  PER_WALL_LEVEL: { fire_pots: 5, boiling_oil: 3, forkpoles: 2, rocks: 20 },
  HANDS: { fire_pots: 1, boiling_oil: 2, forkpoles: 4, rocks: 1 },
  /** Rocks it takes to kill one soldier on a rope. */
  ROCKS_PER_KILL: 5,
  /** Share of the troops on a pushed ladder who die in the fall. */
  PUSHED_KILLED: 0.1, // frac
};
export type ParapetPiece = keyof typeof PARAPET.HANDS;

/**
 * STANDING ORDERS for the siege. Each side directs its artillery before the
 * battle; the first of each is the default.
 *
 *   BESIEGER   where the trebuchets aim (a list — TREBUCHET_ORDER, BOMBARD_ORDER)
 *   GARRISON   where the Tower Catapults aim, as a share of their fire across
 *              the besieger's trebuchets / ballistae / siege towers — a target
 *              that is beaten or absent hands its share to the others
 *   GARRISON   what the Fire Pots are thrown at
 *   GARRISON   which job on the parapet is manned first (PARAPET_ORDER)
 */
/**
 * WHAT A TREBUCHET CAN AIM AT, and the lists the besieger arranges. Fire goes
 * at the first entry until it is wrecked — every engine, span or stone of it —
 * and what is left goes to the next. A castle attack and a revenge follow
 * TREBUCHET_ORDER; a bombardment follows BOMBARD_ORDER, where the wall is
 * always followed by the town — what breaches it burns the roofs behind.
 */
export const TREBUCHET_TARGETS = {
  counter_engine: { name: "Tower Catapults", does: "Wreck the engines that break yours." },
  springalds: { name: "Springalds", does: "Wreck the bolt-throwers that kill your troops." },
  hoardings: { name: "Hoardings", does: "Tear down the timber that shelters their garrison." },
  wall: { name: "The wall", does: "Bring down the stone their garrison fights behind." },
} as const;
export type TrebuchetTarget = keyof typeof TREBUCHET_TARGETS;
export const TREBUCHET_ORDER: readonly TrebuchetTarget[] = ["counter_engine", "springalds", "hoardings", "wall"];
export const BOMBARD_ORDER: readonly TrebuchetTarget[] = ["counter_engine", "wall", "springalds", "hoardings"];

/**
 * Where a bombardment leans once it is among the roofs. Each of its aiming
 * points goes to a building of the chosen kind with a chance equal to the
 * trebuchets' accuracy against buildings (SIEGE_ACCURACY.buildings — research
 * only); otherwise it falls as "random" does, by BOMBARDABLE's weights.
 */
export const TOWN_AIMS = {
  random: { name: "Random", get does() { return `Wherever the stones fall. Storehouses draw about ${pc(storeShare())} of them.`; } },
  stores: { name: "Storehouses", does: "Crack the stores open, so more spills out for a castle attack to carry off." },
  producers: { name: "Producers", does: "Break the farms, mills, quarries and mines, so the town makes less." },
} as const;
export type TownAim = keyof typeof TOWN_AIMS;

export const CATAPULT_ORDERS = {
  duel: { name: "Duel", does: "Silence their trebuchets first.", trebuchets: 0.7, ballistae: 0.2, siege_towers: 0.1 },
  troops: { name: "Protect the troops", does: "Break the ballistae that are killing your garrison.", trebuchets: 0.2, ballistae: 0.7, siege_towers: 0.1 },
  wall: { name: "Hold the wall", does: "Break the siege towers before they reach the parapet.", trebuchets: 0.2, ballistae: 0.1, siege_towers: 0.7 },
} as const;
export type CatapultOrder = keyof typeof CATAPULT_ORDERS;

/**
 * What a sally goes for once it is through the besieger's screen. `engines` is
 * the share of the breakthrough spent wrecking engines; the rest falls on the
 * people named, by headcount. When nothing an order names is left on the
 * field, the riders fall on whatever is.
 */
export const SALLY_ORDERS = {
  both: { name: "Both", get does() { return `${pc(SORTIE.ENGINE_SHARE)} at the engines, the rest at the archers and engineers standing by them.`; }, get engines() { return SORTIE.ENGINE_SHARE; }, crews: true, archers: true },
  engines: { name: "Engines and crews", get does() { return `${pc(SORTIE.ENGINE_SHARE)} at the engines, the rest at their engineers. Their archers are hit at ${pc(SORTIE.ARCHER_STEP)}.`; }, get engines() { return SORTIE.ENGINE_SHARE; }, crews: true, archers: false },
  archers: { name: "Archers", does: "Everything at their archers. The engines and crews only once no archer is left.", engines: 0, crews: false, archers: true },
} as const;
export type SallyOrder = keyof typeof SALLY_ORDERS;

/**
 * The BESIEGER's answer to a sally: what the archers do when riders break
 * through to the engines. Standing, they share the blow with the engineers and
 * so shield them. Falling back, they take SORTIE.ARCHER_STEP as much and fight
 * nobody — and the engineers take what they dodged. They are always hit. There is no falling back
 * from a sally aimed at the archers, or with no engine or engineer left to
 * cover the retreat.
 */
export const ARCHER_ORDERS = {
  stand: { name: "Stand and fight", does: "Your archers stay with the engines and share the blow with the engineers." },
  fallback: { name: "Fall back", get does() { return `Your archers take ${pc(SORTIE.ARCHER_STEP)} as much and fight nobody; the riders chasing them turn on the engineers. No escape if the sally is aimed at the archers, or if no engine or engineer is left to cover them.`; } },
} as const;
export type ArcherOrder = keyof typeof ARCHER_ORDERS;

/**
 * The Fire Pots and the parapet are not presets but RANKED LISTS the ruler
 * arranges: the first entry is served first. These are the defaults.
 *
 *   FIRE_POT_ORDER  what the pots are thrown at; spare pots go to the next.
 *                   Holding fire altogether is a separate switch
 *                   (`army.firePotsHeld`).
 *   PARAPET_ORDER   which job gets the garrison's hands first.
 */
export const FIRE_POT_ORDER = ["siege_towers", "rams"] as const;
export type FirePotTarget = (typeof FIRE_POT_ORDER)[number];
export const PARAPET_ORDER: readonly ParapetPiece[] = ["fire_pots", "boiling_oil", "forkpoles", "rocks"];

/** A saved ranking, if it is a true reordering of `standard`; otherwise the
 *  standard one. Takes a list or a comma-separated string, so a form field, a
 *  stored order and an order written before the lists existed all go through
 *  the same door. */
export function ranked<T extends string>(saved: unknown, standard: readonly T[]): T[] {
  const list = typeof saved === "string" ? saved.split(",") : Array.isArray(saved) ? saved : [];
  const whole = list.length === standard.length && standard.every((t) => list.includes(t));
  return whole ? (list as T[]) : [...standard];
}

// ─── 10 · CASUALTIES ────────────────────────────────────────────────────────

/**
 * Who dies when a blow lands on an arm. Two rules, and nothing else:
 *
 *   BY RANK   light, then medium, then heavy (CASUALTY_TIER_ORDER). Everyone
 *             in a rank dies before the next rank is touched, hired and raised
 *             alike.
 *   IN A RANK where sellswords and your own stand together, the sellswords
 *             take MERC_SHARE of what lands and your own the rest. A rank
 *             holding only one kind takes all of it.
 *
 * So regulars are only ever hurt at their OWN rank: a hired rank in front of
 * them is a complete shield until it is dead, and hired men beside them take
 * most of what reaches it.
 */
export const CASUALTY_SPLIT = {
  MERC_SHARE: 0.9, // frac of what lands on a shared rank that the hired take
};

/**
 * HEARTHSWORN — why your own people are harder to kill than men you paid for.
 *
 * A regular was raised from your own Hearthsteads. He stands in the line beside
 * his neighbours and in front of his own roof, and when he goes down there are
 * hands to drag him back behind the shields. A sellsword who falls is stepped
 * over: nobody on that field is his kin, and the contract does not cover
 * carrying him.
 *
 * So it takes RESOLVE times the damage to kill one of your own. It is read in
 * the casualty rule and nowhere else — not health, not the dodge, not power —
 * so it changes how many regulars DIE and nothing about who wins, who yields or
 * how fast anyone tires. Sellswords die exactly as they did.
 */
export const HEARTHSWORN = {
  RESOLVE: 2, // × the damage it takes to kill a regular (1 = no different from the hired)
};

/**
 * The share of a blow that actually tells. Everything else is turned, ducked or
 * taken on a shield.
 *
 * Drilled soldiers turn a blow that would land square on a hireling — so this
 * is skill, not armour, and deliberately NOT extra health. The distinction
 * matters: health feeds `totalHealth`, which feeds the worth that decides when
 * a defender lays down arms. Making regulars tougher by giving them health
 * would raise the surrender threshold in step with their toughness, so they
 * would survive longer per strike and still capitulate having lost the same
 * fraction — duration bought, survival not. Mitigating the damage instead
 * leaves the yield line exactly where it was and lets the toughness show up
 * where it was meant to: in living soldiers.
 */
export const DAMAGE_TAKEN: Record<"footman" | "archer" | "cavalry", number> = {
  // Footmen live behind a shield and are drilled to use it: four blows in five
  // turned. Cavalry are moving targets but committed to a line once they
  // charge. Archers are the worst of the three — hands full of bow, no shield,
  // and standing still to shoot.
  footman: 0.2, // dodges 80%
  cavalry: 0.3, // dodges 70%
  archer: 0.4, // dodges 60%
};

/** The cheap ranks fall first — and completely, before the next is touched. */
export const CASUALTY_TIER_ORDER = ["light", "medium", "heavy"] as const;

/**
 * A bombardment is ONE exchange, like every other attack — this is how heavily
 * it lands. Five volleys' worth of stone, resolved in a single pass.
 *
 * Rounds are gone from bombard too. They bought nothing a multiplier does not:
 * a barrage has no manoeuvre and no decisions inside it, so ten iterations of
 * the same arithmetic were ten chances for the reader to lose the thread and
 * one long log nobody finished. What a sustained barrage actually IS — more
 * stone than a single throw — is a number, and this is the number.
 */
export let BOMBARD_INTENSITY = 5; // ×

/**
 * TEMPO — what fraction of an arm's power lands in the ONE exchange a battle is.
 *
 * ****  THE DIAL. If you want strikes to bite harder or softer, move this   ****
 * ****  and nothing else. Everything about how much a war costs runs        ****
 * ****  through this number.                                               ****
 *
 * The fourth delivery ratio. Power and Health share a scale but they are not the
 * same KIND of quantity — health is a pool spent once, power is spent every time
 * the armies meet. Read raw, a medium archer (30 power) kills 1.5 light footmen
 * (25 health, ~35 after bonuses) in a single volley, so an equal host is wiped
 * out before the cavalry have even moved. This is the ratio that turns a swing
 * into a bite instead of a beheading.
 *
 * Applied to ANTI-TROOP damage only — never to rams or trebuchets working
 * masonry. Wall and building health are calibrated against a separate anchor
 * (see the header: 40 trebuchets, one Citadel); scaling siege by this would move
 * that anchor and turn every siege into a month. It changes how fast men die,
 * and nothing else.
 *
 * NOT TUNED. 0.15 is a placeholder that produces sane-looking numbers, not a
 * fitted value — it was fitted to a ten-round model that no longer exists. What
 * one strike should cost, and how many strikes should break an empire, is a
 * question for `pnpm sim` and the person reading it. Sweep it; don't trust it.
 */
export let COMBAT_TEMPO = 0.10; // frac

/** Fog of war: ±this, rolled fresh per side per round. Delivery, not a bonus. */
export let LUCK_SWING = 0.1; // frac

// ─── 11 · STAMINA ───────────────────────────────────────────────────────────

export const STAMINA = {
  MAX: 100,
  PASSIVE_RECOVERY_PER_TURN: 1,
  PASSIVE_FOOD_PER_TROOP: 0.02,
  /**
   * Resting is bought by the POINT, and it is bought with food alone.
   *
   * It used to be a single button: 5 action turns and 0.2 food a head for a
   * flat +20. Two things were wrong with that. The turns were the larger cost
   * by far — half an attack, spent on nothing that happens to anybody else —
   * which made the sensible play "attack tired" rather than "rest first", the
   * exact opposite of what stamina is for. And a flat +20 gave the ruler no
   * way to buy the 3 points that would carry them over a threshold, nor to top
   * a nearly-full army up without overpaying.
   *
   * So: no turns at all, and a price per point of the army you are actually
   * feeding. Regulars and engineers — the standing army in the Muster Hall.
   * Sellswords eat at their employer's expense.
   */
  REST_FOOD_PER_POINT_PER_TROOP: 10,

  /**
   * THE STAMINA DIAL, per ARM. How tiring a battle is, as a multiplier on the
   * work each part of the host actually did.
   *
   * Drain is "what fraction of the enemy did I get through", read onto the
   * stamina scale — cut through the whole host and you are spent. This weights
   * that by WHO did the cutting, so an army's tiring rate follows its shape:
   *
   *   archers  1.8  loose from a standing line and never close
   *   cavalry  2.4  one committed charge, then a fight on horseback
   *   footmen  3.0  the melee, where the work is hardest and longest
   * (Each raised 20% from 1.5 / 2.0 / 2.5, so a grind reaches the mercy floor
   * in fewer strikes and less of it is paid for in regulars.)
   *
   * Engine fire is NOT in this table and contributes nothing. A windlass being
   * cranked does not tire the men standing in the line, and stamina measures
   * how hard your soldiers swung.
   *
   * ONE stamina pool still — the weights are averaged by damage contribution,
   * NOT by headcount. Archers deal roughly double a footman's damage per head,
   * so a host that is a third bowmen by bodies can be two thirds bowmen by
   * drain, and its tiring rate drifts toward its footmen as the archers fall.
   *
   * Deliberately separate from COMBAT_TEMPO. Drain used to be nothing but
   * `MAX × damage ÷ enemy health`, which made it a hostage of the tempo:
   * lowering the tempo to make battles less decisive also made every battle
   * less tiring, so a long grind could never grind anyone down.
   */
  DRAIN_RATE: {
    archer: 1.8,
    cavalry: 2.4,
    footman: 3.0,
  } as Record<"archer" | "cavalry" | "footman", number>,
  /**
   * Delivery gate: staminaMod = MOD_BASE + MOD_PER_POINT × stamina.
   *
   * STRAIGHT PROPORTION. Stamina now IS the intensity — 100% fights at 100%,
   * 70% fights at 70%, and an army on its knees brings nothing.
   *
   * It used to read 0.5 + 0.005×s, a floor of half your power no matter how
   * spent you were: at 70 stamina you still swung at 85%, and even at zero you
   * hit for half. That floor made resting nearly pointless and made grinding a
   * tired defender almost as good as fighting a fresh one, because the thing
   * you had ground down still fought at half strength forever.
   */
  MOD_BASE: 0,
  MOD_PER_POINT: 0.01,
  /** Below this a defender yields to anything but revenge. With stamina
   *  driving intensity in a straight line, an army at 40 is fighting at two
   *  fifths, and grinding it further buys the attacker nothing but corpses —
   *  the defender's regulars, lost in fights already decided. Killing regulars
   *  is what a REVENGE is for. */
  MERCY_FLOOR: 40,
  /** …and in a declared clan war, where both sides chose the fight: they hold
   *  out longer before laying down arms. */
  MERCY_FLOOR_WAR: 30,

  // Where the troops START LOOKING tired (components/TiredArt.tsx). Art only —
  // no engine code reads these, and moving them changes no arithmetic.
  //
  // Placed on thresholds that already mean something rather than on round
  // numbers. Below ART_SPENT_BELOW an army is well under the MERCY_FLOOR and
  // will lay down arms rather than be cut apart. (The floors have since moved
  // to 40 in peace and 30 in war; the sprite still turns at 25.)
  ART_WORN_BELOW: 70,
  ART_SPENT_BELOW: 25,
};

// ─── 10b · MATCHUPS ─────────────────────────────────────────────────────────

/**
 * What one arm's blow is worth against another. Each is a fraction ADDED to 1
 * and multiplied onto the part of a blow that actually lands on that target —
 * so an archer on a wall shooting at footmen deals 1 + 0.20 + 0.15.
 *
 * They change how much damage LANDS, never how tiring the work was: stamina
 * drain is read off the blow as thrown.
 */
export const MATCHUP = {
  /** Defending archers shooting down from a standing wall, at everyone. Scales
   *  with the wall's integrity, like its defence edge: none from rubble. Castle
   *  attack and revenge only — a raid is open field. */
  ARCHERS_ON_WALL: 0.2,
  /** A volley finds men on foot, and to a lesser degree men on horseback. */
  ARCHERS_VS_FOOTMEN: 0.15,
  ARCHERS_VS_CAVALRY: 0.1,
  /** Whoever gets past the line — round it, or over its dead — to the bows. */
  FOOTMEN_VS_ARCHERS: 0.2,
  CAVALRY_VS_ARCHERS: 0.3,
  /** Footmen against horse in a castle attack or a revenge (and the sortie
   *  that comes out of one): cavalry are no use among walls and ditches. */
  FOOTMEN_VS_CAVALRY_AT_WALLS: 0.15,
  /** Cavalry against footmen in open country: a raid, and a sortie. */
  CAVALRY_VS_FOOTMEN_IN_OPEN: 0.2,
  /** A sortie that reaches the siege park, against the engineers standing at
   *  the engines. (The engines themselves are SORTIE.ENGINE_WRECK's business.) */
  CAVALRY_VS_CREWS: 0.4,
  FOOTMEN_VS_CREWS: 0.15,
};

/**
 * MERCY IN PEACE. Outside a declared clan war fewer men die of the same blow —
 * a raiding party takes prisoners and lets the routed run; warring clans do
 * not. Read only where deaths are counted (it takes 1 ÷ (1 − FEWER_DEATHS)
 * times the damage to kill anyone), so like HEARTHSWORN it changes how many die
 * and nothing about who wins, who yields or how fast anyone tires. Applies to
 * everyone — hired, raised and crews — and not to engines or walls.
 */
export const PEACE_MERCY = {
  FEWER_DEATHS: 0.2, // frac fewer dead, in any battle not between warring clans
};

// ─── 11b · HOLDING THE LINE ─────────────────────────────────────────────────

/**
 * An arm can only occupy so many of the enemy — counted in MEN, not in power.
 * One rule for raid, castle attack, revenge and sortie:
 *
 *   A CAVALRY strike   each enemy horseman holds CAVALRY riders. Of those that
 *                      ride round the horse, each enemy footman holds
 *                      FOOTMEN_VS_CAVALRY. Whatever is left reaches the archers
 *                      (in a sortie: the rear guard and the engines).
 *   A FOOTMEN strike   each enemy footman holds FOOTMEN of them. Of those
 *                      that get past the foot, each enemy horseman holds
 *                      CAVALRY_VS_FOOTMEN. Whatever is left reaches the archers.
 *
 * An arm's hold is its heads times the ratio, ROUNDED UP to a whole man: 277
 * horse at 1.5 hold 416 riders.
 *
 * Before this a charge spent itself ENTIRELY on the enemy's horse until the
 * last of them was dead, so fifty riders "screened" an army from five hundred
 * — at the price of being annihilated — and nothing behind them was touched.
 *
 * Regulars and sellswords of an arm count alike; a man holding a rider is a
 * man holding a rider. An arm holds its own kind better than the other kind:
 * horse answer horse and a shield wall answers a shield wall better than
 * either answers the other.
 */
export const LINE_HOLD = {
  CAVALRY: 1.5, // enemy riders held per horseman
  FOOTMEN: 1.5, // enemy footmen held per footman
  FOOTMEN_VS_CAVALRY: 1, // riders held per footman, of those past the horse
  CAVALRY_VS_FOOTMEN: 1, // footmen held per horseman, of those past the foot
};

// ─── 12 · THE BATTLEFIELD YIELD ─────────────────────────────────────────────

export const YIELD = {
  /**
   * Lay down arms once the attacker outweighs the defender by this much on
   * POWER + HEALTH together — the whole worth of a host, not half of it.
   *
   * Both halves, because either one alone rates an army by an accident of its
   * composition. Against POWER only, a tanky host is judged on a number it was
   * never built to maximise; against HEALTH only, a glass-cannon host is judged
   * on the one it deliberately gave up. Summed, a heavy archer (55 + 40) and a
   * heavy footman (30 + 65) come out identical at 95, which is the honest
   * answer — they cost the same and they are worth the same, they simply spend
   * it differently.
   *
   * Same quantity on both sides, so the constant finally means what it says: an
   * attacker needs 1.4 times the host's worth, whatever either side is made of.
   */
  WORTH_ADVANTAGE: 1.4,
  /**
   * How much of the WALL'S edge counts toward that comparison. The wall makes
   * a garrison harder to kill in any fight that happens — that is untouched —
   * but at 1 it also makes them feel half again as tough when deciding whether
   * to fight at all, so a beaten garrison stands behind stone and loses battles
   * (and regulars) it would have declined in the open. At 0 a garrison decides
   * exactly as it would on a raid; the wall then protects only those who would
   * have fought anyway. Half: stone buys some resolve, but not all it is worth.
   */
  WALL_SHARE: 0.5, // frac of the wall edge counted when weighing a surrender
};

// ─── 12b · STRIPPING THE DEAD ───────────────────────────────────────────────

/**
 * SALVAGE — what the victor picks up off the field itself, and it is NOT loot.
 *
 * Whoever holds the ground walks it afterwards and strips the fallen: their
 * enemy's dead and their own alike. Two sources, one rate each:
 *
 *   DEAD REGULARS give back ORE, at ORE_SHARE. Mail, plate and blades outlive
 *   the man wearing them, so this is the generous one.
 *   DEAD SELLSWORDS give back GOLD, at GOLD_SHARE. They were bought rather than
 *   built; their whole cost was coin, and coin is what their bodies return.
 *
 * Nothing else is stripped. Not engineers, not timber (arrows are loosed and
 * staves splinter), and a regular's muster gold stays spent.
 *
 * Kept deliberately apart from LOOT, in its own report line and its own field:
 *
 *   LOOT comes out of the DEFENDER'S STOREHOUSES. Capped, size-scaled, halved on
 *   a surrender, and revenge and bombard take none of it.
 *
 *   SALVAGE comes off the BODIES. It scales with nothing but how many died, and
 *   does not care which mode was fought — so REVENGE, which carries nothing home
 *   by design, still pays for the armour of the men it killed. A punishment
 *   should cost the attacker something less than everything, without ever
 *   becoming the efficient way to farm somebody.
 *
 * Bombard has no salvage at all: it kills engineers, and engineers are not
 * stripped.
 */
export const SALVAGE = {
  /** Share of a dead SELLSWORD's hire price, recovered as gold. */
  GOLD_SHARE: 0.4, // frac
  /** Share of a dead REGULAR's ore, recovered as ore. Higher, because steel
   *  outlives the soldier. */
  ORE_SHARE: 0.7, // frac
};

// ─── 13 · LOOT ──────────────────────────────────────────────────────────────
// Raids take goods. Castle attacks take gold. Neither takes both — which is
// what makes "bombard the storehouses open, then raid, then castle" a plan
// rather than a single button.

/**
 * THE FOUR NUMBERS, and nothing else decides a share:
 *
 *                      FOUGHT AND LOST      LAID DOWN ARMS
 *   at war                    100%                50%
 *   at peace              up to 50%        up to 25%
 *
 * Two rules produce that whole table, which is why there are not four bands:
 *
 *   WAR removes the roll, the size-scaling and the relief. Everything outside
 *   the vault is simply gone, and the vault becomes the only defence there is.
 *
 *   SURRENDER always costs half of what fighting would have. One factor, applied
 *   last, in war and peace alike. It used to be a separate pair of bands that
 *   happened to work out at 0.6–0.71× a win, and in WAR it did not apply at all
 *   — `lootShare` returned WAR_SHARE before it ever looked at whether the
 *   defender had yielded, so laying down arms in wartime cost exactly as much as
 *   dying. Half is the point of surrendering.
 */
export const LOOT = {
  /** Won the field outright. Rolled, then scaled by size, then relieved, then
   *  clamped to PEACE_CEILING. */
  RAID_WIN: { min: 0.5, max: 0.7 } as Band,
  CASTLE_WIN: { min: 0.5, max: 0.7 } as Band,

  /** Laying down arms costs half of what fighting to the end would have —
   *  in war and in peace alike. Applied last, after the ceiling. */
  YIELD_FACTOR: 0.5, // ×

  /** Size scaling, applied to the rolled band. Punching up pays; farming
   *  minnows does not. */
  BIG_TARGET_RATIO: 1.5, // ×  target this much stronger…
  BIG_TARGET_BONUS: 1.25, // …× this much loot
  SMALL_TARGET_RATIO: 0.5, // ×  target this much weaker…
  SMALL_TARGET_PENALTY: 0.75, // …× this much loot

  /**
   * PEACETIME RELIEF. Applied to every peacetime share. Losing a raid should
   * sting without emptying you — the whole point of the war rules is that they
   * are worse, and they can only be worse if peace is survivable.
   */
  PEACE_MULTIPLIER: 0.85,

  /**
   * The hard ceiling on any peacetime share, applied after the roll, the size
   * scaling and the relief. Without it the big-target bonus carried a peacetime
   * raid to 74.4%, which is war money for a peacetime blow — and it left war
   * with nothing to escalate TO.
   *
   * Half in peace, all of it in war: that gap is the entire incentive to declare.
   */
  PEACE_CEILING: 0.5, // frac

  /**
   * CLAN WAR — the gloves come off, but only on the modes that already loot.
   * Between members of two clans formally at war, a raid or a castle attack
   * takes everything left outside the vault. No roll, no size-scaling, no
   * relief, no ceiling.
   *
   *              PEACE_MERCY            WAR
   *   raid       goods ≤50%   →   goods 100%
   *   castle     gold  ≤50%   →   gold  100%
   *   bombard    nothing      →   nothing    (2× damage instead)
   *   revenge    nothing      →   nothing    (2× damage instead)
   *
   * War changes the SHARE and the ferocity, never the character of the blow.
   * Bombard stays a setup move and revenge stays a punishment — if war made
   * every mode loot, the bombard → raid → castle campaign would collapse into
   * one button, and revenge would become the efficient way to farm someone.
   *
   * The vault is therefore the only defence in wartime, and it is a real one:
   * shelter is flat per level, so war punishes hoarding above your cap far
   * more than it punishes being small.
   */
  WAR_SHARE: 1.0,
};

// ─── 14 · EXPERIENCE ────────────────────────────────────────────────────────

/**
 * Attacking is refused outright above this score ratio — it is what stops small
 * accounts harassing large ones. Applies to bombard too (engineers count toward
 * ranking, so a siege specialist is not locked out of their own strategy).
 * Revenge is exempt.
 *
 * It is also the top of the MATCHUP ladder below: the most you can ever be
 * punching up by is the most the gate will let you attack.
 */
export let ATTACK_REFUSAL_RATIO = 1.75; // ×

/**
 * EXPERIENCE POINTS — a ledger, not a pool.
 *
 * Veterancy used to be a 0–100 pool that decayed PROPORTIONALLY: `xp × (1 −
 * lost/before)`. Two things were wrong with that, and they were structural
 * rather than a matter of tuning.
 *
 *   It compounded. A flat +5 for being attacked was a rounding error when a
 *   battle was a ten-round engagement you fought once. Once a strike became one
 *   exchange and an empire could throw 28 of them a day, that +5 became the
 *   largest force in the game — measured at 80 XP for the defender against 9
 *   for the attacker after twelve strikes between IDENTICAL armies. Attacking
 *   somebody trained them.
 *
 *   It saturated. At 100 there was nowhere left to go, so the difference
 *   between a seasoned army and a legendary one was nothing at all.
 *
 * The ledger fixes both. Points have no ceiling, and nobody is paid merely
 * for being attacked.
 *
 *     gained = (casualties×PER_CASUALTY + attackerVeteranBonus) × matchup × outcome × luck
 *     lost   = points × veterans lost ÷ veterans owned      ← never scaled
 *     after  = points − lost + min(cap, gained)
 *     cap    = the larger of CAP_FLOOR and CAP_SHARE × points
 *
 * EXPERIENCE LIVES IN THE MEN. Lose a tenth of your veterans and a tenth of
 * what the army knew dies with them. The share is taken from what you had
 * BEFORE the battle, so a battle never taxes what it has just paid. It is not
 * scaled by the matchup: scale it and punching up would make your own
 * casualties cheaper, which is backwards and farmable.
 *
 * A RECRUIT is a regular trained less than RECRUIT_HOURS ago. Recruits carry
 * no experience: they fight at plain strength, cost nothing when they die or
 * are sent home, and pay their killer no more than a sellsword does.
 */
export const EXPERIENCE = {
  /** Points that buy +100% to power and health. The bonus is CONTINUOUS —
   *  `points / POINTS_FOR_DOUBLE` — and has no ceiling: 10,000,000 is +200%.
   *  2% per 100,000 points, which is where this figure comes from. */
  POINTS_FOR_DOUBLE: 5_000_000,

  /** 100,000 points = +2%. PURELY a display granularity — the bonus itself is
   *  continuous, and the engine never reads this. It exists so the UI can say
   *  "34,000 to your next 2%" instead of drawing a bar against a ceiling that
   *  does not exist. */
  POINTS_PER_STEP: 100_000,

  /** Every enemy soldier who falls to you, regular or sellsword alike. */
  PER_CASUALTY: 45,

  /**
   * ATTACKER ONLY, and on VETERAN regulars only — on top of PER_CASUALTY, so
   * a veteran is worth six times a sellsword to the one who marched on him.
   *
   * Withheld from defenders on purpose. If killing regulars paid the defender,
   * two players could collude: march an army into a friend's garrison, let it
   * die, and hand them the points. Withheld for recruits for the same reason
   * from the other side: a friend could train cheap levies to be slaughtered,
   * and lose nothing by it.
   */
  ATTACKER_PER_VETERAN: 225,

  /** Discharging is cheaper than dying — you keep some of what they knew. */
  DISCHARGE_FACTOR: 0.5, // ×

  /** A new regular is a recruit this long: no veterancy, and no experience to
   *  lose. Those trained in the same hour come of age together. */
  RECRUIT_HOURS: 24,

  /** Outcome. Attackers take 20% more than defenders for the same work; losing
   *  still teaches you something, but half as much. */
  WON_ATTACK: 1.2, // ×
  WON_DEFENCE: 1.0, // ×
  LOST: 0.5, // ×

  /**
   * MATCHUP, on `ratio = theirScore ÷ yourScore` — and read from EACH SIDE'S
   * OWN point of view, so one table serves both. Punching up pays; repelling
   * somebody bigger than you pays the same way. Crushing a minnow costs you,
   * whether you marched on them or they were foolish enough to march on you.
   *
   * Breakpoints, linear between:
   *
   *   ratio  ×        what it is
   *   0.00   −1.0     bullying — the more you massacre, the more you LOSE
   *   0.50    0.0     nothing to learn here
   *   0.75    1.0     ─┐
   *   1.25    1.0     ─┘ "in your range", FLAT — an even fight is ×1
   *   1.25+   2.0     punching up starts
   *   1.75    3.0     the most the gate will even permit
   *
   * The in-range band is deliberately FLAT rather than a ramp. Ramping it read
   * an even fight at ×0.75, which quietly undercut every point target the
   * system is calibrated against — ratio 1.0 has to be exactly ×1 or nothing
   * else means what it says.
   *
   * Two boundaries are steps rather than slopes, and both come straight from
   * the spec: ×0.5→×1 at 0.75, and ×1→×2 at 1.25. A hair of score either side
   * of those changes the award sharply. Deleting the `1.2501` row smooths the
   * upper one; moving `0.75` down to `mult: 0.5` smooths the lower.
   */
  MATCHUP: [
    { ratio: 0.0, mult: -1.0 },
    { ratio: 0.5, mult: 0.0 },
    { ratio: 0.75, mult: 1.0 },
    { ratio: 1.25, mult: 1.0 },
    { ratio: 1.2501, mult: 2.0 },
    { get ratio() { return ATTACK_REFUSAL_RATIO; }, mult: 3.0 }, // always the refusal ratio
  ] as { ratio: number; mult: number }[],

  /**
   * Revenge never reads below "in your range".
   *
   * Without this, a big empire raided by a small one would be PENALISED for
   * answering — the bully band would fire on a blow they did not choose. Revenge
   * already skips the refusal gate for the same reason. Not in the original
   * spec; delete it if retaliation should carry the bully penalty too.
   */
  REVENGE_MATCHUP_FLOOR: 1.0, // ×

  /** Fog of war on the award, rolled once per side per battle. */
  LUCK: 0.1, // ± frac

  /**
   * The most one battle can pay: CAP_SHARE of what the army already knows, and
   * never less than CAP_FLOOR. A green army climbs fast; a seasoned one grows
   * only through clean wins, because what it loses has no ceiling at all.
   */
  CAP_SHARE: 0.05, // frac of your own points
  CAP_FLOOR: 60_000,
};


// ─── 15 · CIVILIAN LOSSES ───────────────────────────────────────────────────
// Every successful attack drives people off — they flee a sacked town. This is
// separate from (and compounds with) peasant scattering at the daily reset.

export const CIVILIAN_LOSS = {
  /** Share of civilians driven off by a successful attack, by mode. Bombard
   *  is on the list on purpose: terror does not require a swordsman. */
  RAID: { min: 0.01, max: 0.03 } as Band,
  CASTLE: { min: 0.03, max: 0.06 } as Band,
  REVENGE: { min: 0.04, max: 0.08 } as Band,
  BOMBARD: { min: 0.01, max: 0.02 } as Band,
  /** A yield spares the people along with the soldiers. */
  YIELD_FACTOR: 0.5, // ×
};

// ─── 16 · MERCENARIES ───────────────────────────────────────────────────────

export const MERCENARIES = {
  /** Sellswords may not exceed this share of the REGULARS of the same
   *  category — footmen gate merc footmen, scouts gate merc scouts, and so on.
   *  0.33 means a 75/25 army at full strength. */
  /**
   * Hired blades per REGULAR of the same arm — so 3/7 here is 30% of the HOST,
   * which is the figure the cap is actually chosen against:
   *
   *     merc / (reg + merc)  =  (3/7) / (10/7)  =  0.30
   *
   * Worth stating because the two readings differ by a lot and the constant is
   * the less intuitive of the pair: at 1/3 (the old value) only a QUARTER of a
   * host was hired.
   */
  CAP_RATIO: 3 / 7,
  /** Enforced continuously, not just at hire. When regulars die — in battle,
   *  to an assassin, to starvation, to a discharge — the sellswords they can
   *  no longer command are paid off and leave. This is what makes killing
   *  regulars cascade: kill three, lose four. Disbanded mercs are simply gone
   *  and must be re-hired with gold. */
  DISBAND_ON_REGULAR_LOSS: true,
  /** Hired blades earn no veterancy and cost none when they die. */
  EARNS_XP: false,
};

// ─── 17 · SIEGE GEAR ON DEFEAT ──────────────────────────────────────────────

// ─── 18 · REVENGE & PROTECTION ──────────────────────────────────────────────

export let REVENGE_WINDOW_HOURS = 18;
export let ATTACK_HISTORY_HOURS = 72;

/**
 * BLOODLUST — what an avenging host hits for above its ordinary weight.
 *
 * Men who have come to answer a blow struck against them fight harder than the
 * same men marching out for plunder. It is the only damage bonus in the game
 * that is bought with nothing: no research, no building, no gold. You earn it
 * by being hit.
 *
 * Additive into the bonus pool like every other modifier, so it contributes
 * exactly what it says and never multiplies the whole stack — see the note at
 * the top of `bonusPool`. It is applied to the ATTACKING side only, and only
 * when the mode is a revenge.
 *
 * It matters more than 20% sounds. A revenge is the one attack that cannot be
 * answered with a yield and the one that takes no loot: the payment IS dead
 * regulars. This is the dial that decides whether that payment is ever
 * actually collected.
 */
export let REVENGE_BLOODLUST = 0.2; // frac, additive

/**
 * Once the walls are breached, stray bombard fire lands on a random building,
 * weighted — storages take the most, because that is where the loot is, and
 * cracking them spills goods out for a follow-up raid.
 *
 * A bombard burns the TOWN, never the army. What it can touch is the civilian
 * economy and nothing else:
 *
 * - **Stores** (weight 3) — the loot is behind those doors.
 * - **Producers** (weight 2) — the yield that refills them.
 * - **Collegium and Market Square** (weight 1) — knowledge and trade, the slow
 *   hurts.
 *
 * Deliberately immune, and they must stay that way:
 *
 * - **The Walls** — damaged, but on their own `wallIntegrity` field, and they
 *   have to come down BEFORE any of this is reachable. Never list them here.
 * - **The war yards** (Drill Yard, Fletcher's Range, Knight's Stables, Forge,
 *   Armoury, Engine Yard) — an enemy may not disarm you by shelling; you break
 *   an army by killing it, not by cracking the sheds that made it. This matters
 *   more since the Forge and Armoury started granting combat bonuses outright:
 *   shelling them would let a besieger weaken the garrison they are about to
 *   fight, which is precisely the lever this rule exists to deny.
 * - **Shadow Guild and Ranger's Lodge** — spies and scouts are the intel game,
 *   and blinding someone from outside the walls would gut it.
 * (Hearthsteads and Muster Halls WERE immune, on the grounds that terror already
 * displaces civilians and their roofs should not be a second lever on the same
 * thing. They are targetable as of 2026-08 because the lever turned out to be a
 * different one: shelling them does not evict anybody, it closes the gates. See
 * COUNTED_HP_PER_UNIT and vacantHousing.)
 *
 * Everything listed here needs an integrity EFFECT wired somewhere, or damage
 * to it is inert and the sprite lies to the player.
 */
export const BOMBARDABLE: { id: string; weight: number; kind?: "stores" | "producers" }[] = [
  { id: "granary", weight: 3, kind: "stores" },
  { id: "timberyard", weight: 3, kind: "stores" },
  { id: "masons_yard", weight: 3, kind: "stores" },
  { id: "ironhold", weight: 3, kind: "stores" },
  { id: "counting_house", weight: 3, kind: "stores" },
  { id: "grange", weight: 2, kind: "producers" },
  { id: "masons_quarry", weight: 2, kind: "producers" },
  { id: "deepvein_mine", weight: 2, kind: "producers" },
  { id: "sawyers_mill", weight: 2, kind: "producers" },
  { id: "collegium", weight: 1 },
  { id: "market_square", weight: 1 },
  /**
   * Housing and barracks. Weight 2 — worth more of a besieger's attention than
   * the Collegium, less than a storehouse full of loot.
   *
   * What shelling them does is NOT eviction. Nobody already under a roof is
   * turned out: the peasants stay, the garrison stays. What falls is CAPACITY,
   * so tomorrow's settlers find no bed and are turned away, and no fresh troops
   * can be mustered until the roofs are mended. A slow strangling rather than a
   * massacre — which is a different lever from the terror that displaces
   * civilians outright, and why they are fair game after all.
   */
  { id: "hearthstead", weight: 2 },
  { id: "muster_hall", weight: 2 },
];

// ─── AGES (spec/ages.md) ────────────────────────────────────────────────────
// The single-number rules above are `let`, not `const`, so an age's ruleset can
// set them: an imported binding follows the module's own. Only
// lib/constants/rules.ts calls these. Tables are set in place there and need
// nothing here.

/** Set one of this file's single-number rules. False for a name it does not own. */
export function __setBattleRule(name: string, value: number): boolean {
  switch (name) {
    case "ATTACK_HISTORY_HOURS": ATTACK_HISTORY_HOURS = value; break;
    case "ATTACK_REFUSAL_RATIO": ATTACK_REFUSAL_RATIO = value; break;
    case "BOMBARD_INTENSITY": BOMBARD_INTENSITY = value; break;
    case "BUILDING_INTEGRITY_FLOOR": BUILDING_INTEGRITY_FLOOR = value; break;
    case "COMBAT_TEMPO": COMBAT_TEMPO = value; break;
    case "LUCK_SWING": LUCK_SWING = value; break;
    case "REVENGE_BLOODLUST": REVENGE_BLOODLUST = value; break;
    case "REVENGE_WINDOW_HOURS": REVENGE_WINDOW_HOURS = value; break;
    case "SIEGE_DESTROYED_BELOW": SIEGE_DESTROYED_BELOW = value; break;
    case "SIEGE_REPAIR_COST_FACTOR": SIEGE_REPAIR_COST_FACTOR = value; break;
    case "SIEGE_SALVAGE_VALUE": SIEGE_SALVAGE_VALUE = value; break;
    case "WALL_BREACH_PIVOT": WALL_BREACH_PIVOT = value; break;
    default:
      return false;
  }
  return true;
}

/** Recompute the values this file derives from its rules. */
export function __deriveBattle(): void {
  // nothing derived here
}
