// ═══════════════════════════════════════════════════════════════════════════
// THE BALANCE FILE — every number that shapes how the game plays, in one place.
//
// This is the single tuning surface for an era: change a value here, restart
// the dev server (or reseed the world if the change invalidates old saves),
// and the next age behaves differently. Everything is PURE DATA — numbers,
// strings, tables; no functions — so a future per-era override layer can diff
// and merge it (see spec/overview.md).
//
// What does NOT live here: display text (descriptions.ts), structural identity
// (building/field/race IDs, counter pairings, phase order), formula SHAPES
// (those live in the engine and read their parameters from here).
//
// Units convention: every value is commented with its unit —
//   /turn  · per 10-minute game turn        gold/wood/stone/ore/food · units
//   frac   · fraction 0–1                   ×  · multiplier (1 = neutral)
//   turns/hours/days · durations            pts · ranking score points
// ═══════════════════════════════════════════════════════════════════════════

import { ATTACK_HISTORY_HOURS } from "./battleBalance";
import type { BuildingId } from "./buildings";
import type { Curve } from "./curves";
import type { Race, RaceModifiers } from "./races";

// ─── 1 · TIME & PACING ──────────────────────────────────────────────────────

/** Minutes of real time per game turn. FIXED for every age (spec/ages.md):
 *  the heartbeat cron runs on it, and catch-up caps are counted in turns. The
 *  day and the hour below are derived from it, never typed. */
export const TURN_MINUTES = 10;
export const TICKS_PER_HOUR = 60 / TURN_MINUTES; // 6
export const TURNS_PER_DAY = 24 * TICKS_PER_HOUR; // 144 — one game "day" (dawn to dawn)

/** How many game days the FULL report of a battle can be opened for. After
 *  that only its one-line entry in the chronicles remains. */
export let BATTLE_REPORT_DAYS = 3; // days

/** How long a newly founded empire cannot be attacked, scouted or spied on,
 *  from the turn it is founded. The only opening protection: there is no
 *  age-wide peace (removed 2026-12-05) — everyone who founds on the first day
 *  is shielded together. Attacking drops your own shield. A guest's whole life
 *  is this long too (spec/auth.md). */
export let NEWCOMER_SHIELD_HOURS = 72; // hours

// ─── 2 · STARTING EMPIRE ────────────────────────────────────────────────────

/** What every new banner begins with (lib/engine/newEmpire.ts). */
export const START = {
  GOLD: 5000, // gold
  /** Doubled 2026-08-17 alongside PRODUCER_COST — the opening keeps its old
   *  shape: the first producer consumes the whole starting wood+stone pile. */
  RESOURCES_EACH: 2000, // food/wood/stone/ore, each
  IDLE_PEASANTS: 80,
  LIGHT_FOOTMEN: 20, // total starting pop = peasants + footmen = 100
  STAMINA: 100,
  /** Founding structures — level-1 banking so day-one raids can't strip a
   *  newcomer bare, plus homes and two barracks. */
  BUILDINGS: {
    hearthstead: 15,
    muster_hall: 2,
    counting_house: 1,
    granary: 1,
    timberyard: 1,
    masons_yard: 1,
    ironhold: 1,
  } as Partial<Record<BuildingId, number>>,
};

/**
 * THE LATE JOINER'S HEAD START (spec/ages.md §13). Someone founding N whole
 * days after the age opened gets, on top of START, a SHARE of what a steady
 * player builds in that time: more people, and an ENDOWMENT of gold and goods.
 *
 * The endowment is a purse only its owner can spend, on the realm's own
 * building, training, research and repairs. Nothing can loot it, steal it,
 * gift it, deposit it or sell it — so an unplayed second account holds nothing
 * worth farming. The extra people come housed and guarded, or the first dawn
 * would scatter them.
 *
 * The per-day figures describe a steady player, measured by the bot sandbox
 * (`pnpm bots:sim`, spec/ages.md §13). SHARE 0 is the rule before this
 * existed: everyone starts from START alone.
 */
export const LATE_START = {
  /** How much of a steady player's growth is handed over (0–1). */
  SHARE: 0,
  PEOPLE_PER_DAY: 31,
  GOLD_PER_DAY: 90_000,
  /** Of each of food, wood, stone and ore. */
  RESOURCES_PER_DAY: 50_000,
  /** The grant stops growing after this many days late. */
  MAX_DAYS: 30,
};

// ─── 3 · POPULATION & GROWTH ────────────────────────────────────────────────

export let HOUSING_PER_HEARTHSTEAD = 10; // beds per hearthstead

/**
 * DAILY SETTLER INTAKE — four things people look at before moving in.
 *
 *     per day = BASE + safety + prosperity + walls     clamped to [MIN, MAX]
 *                10  +  ≤10   +    ≤40      +  ≤40   =  10 … 100
 *
 * Additive on purpose, and each term answers a different question a settler
 * asks: is there a garrison, is there work, is there a wall. None of them
 * multiplies another, so no single stat can be stacked into runaway growth and
 * none of them can zero the others out — the floor of 10 means an empire that
 * has lost everything still repopulates.
 *
 * Housing gates the result separately: arrivals that find no vacant bed are
 * turned away, not queued. Build Hearthsteads or the intake is theoretical.
 */
export const POP_GROWTH = {
  /** Everyone gets this, regardless of anything else. Also the hard floor. */
  BASE: 10, // people/day
  MIN: 10,
  MAX: 100,
  /**
   * SAFETY — the guard-to-civilian ratio, cumulative as it rises. A town with
   * no garrison attracts nobody; the returns taper because the first soldiers
   * do most of the reassuring.
   *
   *   < 20%      →  +0        ≥ 25%  →  +8
   *   ≥ 20%      →  +4        ≥ 30%  →  +10  (max)
   *
   * Deliberately the same ratio the scattering check uses (SCATTERING.TROOP_RATIO
   * = 0.2): the level at which people stop fleeing is the level at which they
   * start arriving. Sellswords count — a hired blade on the gate reassures a
   * farmer exactly as well as a levied one.
   */
  SAFETY_TIERS: [
    { ratio: 0.2, add: 4 },
    { ratio: 0.25, add: 4 },
    { ratio: 0.3, add: 2 },
  ],
  /** PROSPERITY — one settler per level of the four RESOURCE buildings (not
   *  storage: a full granary is not a job). Four buildings × 10 levels = +40. */
  PROSPERITY_PER_LEVEL: 1,
  PROSPERITY_MAX: 40,
  /** WALLS — settlers pay for stone they can stand behind. Scaled by wall
   *  integrity, so a rubbled wall reassures nobody until it is rebuilt. */
  WALLS_PER_LEVEL: 4,
} as const;

/**
 * Peasants scatter at the daily reset when the guard falls below this share of
 * them. Regulars AND mercenaries both count — a sellsword on the gate reassures
 * a farmer just as well as a levyman does.
 *
 * Sitting exactly on the line is fatal. 1,000 civilians needs 200 troops to
 * satisfy it, but a bad night costs 30–40 troops and the mercenary cascade
 * takes more on top — so the real floor a ruler should hold is nearer 250.
 */
export const SCATTERING = {
  TROOP_RATIO: 0.2, // frac
  EXEMPT_BELOW_POPULATION: 500, // empires under this total pop never scatter
};

/** Settlement titles by total civilian levels (cosmetic-but-visible). */
export const SETTLEMENT_TITLES = [
  { title: "Village", min: 0 },
  { title: "Town", min: 40 },
  { title: "City", min: 90 },
] as const;

// ─── 4 · ECONOMY ────────────────────────────────────────────────────────────

/**
 * Gold per civilian per turn at 100% tax.
 *
 * 40 → 0.4 (2026-07, sim-driven), then 0.4 → 400 (2026-08), then 400 → 50
 * (2026-08, harness-driven). The age still runs COIN-RICH and GOODS-POOR —
 * gold is the thing you spend rather than the thing you hoard — but 400
 * overshot, and the buildings harness showed exactly how far.
 *
 * The swing paired a tenfold CUT to what a worker digs (WORKER_OUTPUT_CURVE,
 * 50 → 5) with a thousandfold RISE in what a civilian pays. That left the two
 * sides a hundredfold apart, and the Black Market — which converts one into the
 * other at a price fixed long before (BLACK_MARKET.BUY_PRICE) — was never
 * re-tuned to match. The result, at the default tax rate:
 *
 *   · a peasant's own taxes bought 10 goods/turn with NO building at all,
 *     which is what a level-4 producer yields — so producer levels 1–4 earned
 *     less than nothing, and a maxed level 10 beat buying by only 2.5×;
 *   · for a mid-sized empire the fence supplied ~44% of all goods, making it
 *     the main road rather than the "floor and ceiling" §11b describes.
 *
 * At 50 a peasant pays 25 gold/turn at the default rate, buying 1.25 goods
 * against the 2.5 they dig at a level-1 building: digging leads from the first
 * level and the ladder spans 2× → 20× as it climbs, so every level is worth
 * wanting. The fence falls to ~9% of a mid empire's goods — a real lifeline
 * when you are stuck, never the economy itself.
 *
 * Still 125× the pre-swing 0.4: this corrects the magnitude, it does not undo
 * the swing. Re-derive with `SIM_ONLY=buildings pnpm sim` — the slider section
 * prints this trade-off level by level for a range of candidate values.
 */
export let GOLD_PER_CIVILIAN_AT_FULL_TAX = 50; // gold/turn

export let DEFAULT_TAX_RATE = 0.5; // frac

/**
 * The production model: workers are UNLIMITED; each building level lifts every
 * worker's output. y = units/turn per worker at 0% tax, as a CURVE of
 * x = building level. Linear 10 × level — 10/turn at level 1 up to 100/turn at
 * level 10.
 *
 * 50 → 5 (2026-08) was the other half of the coin-rich, goods-poor swing: what
 * you dig became scarce and what you tax did not. 5 → 10 (2026-08, later the
 * same month) came with PRODUCER_COST: the producers were taken off the shared
 * civilian ladder and made a real investment, so what they return had to double
 * to be worth the new price.
 *
 * LINEAR is a deliberate choice and a known compromise. It keeps the number a
 * player can read off the building card — "+10 a level, 100 at the top" — at the
 * cost of a FLAT marginal return, which is what makes payback degrade across the
 * ladder (see PRODUCER_COST for the arithmetic and why 2.0 is the rate that
 * keeps every rung reachable anyway).
 */
export const WORKER_OUTPUT_CURVE: Curve = { kind: "linear", base: 0, perX: 10 };

/**
 * Research points per scholar per turn, as a curve of x = Collegium level.
 * Linear 10 × level — 10/turn at level 1 up to 100/turn at level 10.
 *
 * Was 50 × level. Cut fivefold alongside COLLEGIUM_COST, which took the
 * Collegium off the shared civilian ladder and made it a real investment: the
 * old rate finished a research level in minutes and made the Collegium's own
 * level nearly irrelevant to what you could reach.
 *
 * Research prices are GLOBAL and progressive (RESEARCH_COST_CURVE, 2000 × 1.3^n),
 * so what this really sets is HOW FAR UP that curve an age can climb. The tree
 * is not meant to be finished — the order you research in is the strategy — and
 * this rate decides where the wall stands.
 */
export const RESEARCH_OUTPUT_CURVE: Curve = { kind: "linear", base: 0, perX: 10 };

/** Food consumed per person (civilians + regular troops) per turn. */
export let FOOD_UPKEEP_PER_PERSON = 0.1; // food/turn

/**
 * WORKING costs more than living. Every ASSIGNED worker eats this on top of the
 * per-person figure above — a labourer at a quarry face eats like a labourer,
 * not like an idle peasant.
 *
 * This is what makes food a live constraint rather than a rounding error. At the
 * default 50% tax a worker's output is 10 × building level × 0.5, so:
 *
 *     L1  produces  5/turn — eats 5. EXACTLY break-even.
 *     L3  produces 15/turn — nets +10
 *     L10 produces 50/turn — nets +45
 *
 * A level-1 building therefore feeds its own worker and nothing more, and every
 * level after that is real surplus. It also gives the tax dial teeth in a new
 * direction: at 100% tax nobody produces anything but everybody still eats, so
 * squeezing the realm dry now starves it rather than merely stalling it.
 *
 * Farmers are the counterweight — an L10 human farmer grows 62.5/turn and so
 * carries roughly twelve other workers. That ratio IS the food economy.
 */
export let WORKER_FOOD_PER_TURN = 5; // food/turn per assigned worker

// Vacation — stepping away from the age entirely. Not to be confused with a
// battlefield yield (see YIELD below): vacation is a standing state you choose
// out of combat, gutting your economy and locking your sword arm in exchange
// for being untouchable by everything but revenge.
//
// THE THREE DIALS MOVE BY DIFFERENT AMOUNTS, ON PURPOSE. An empty town still
// pays its taxes, its fields still yield something without a steward standing
// over them, and its scholars — who need only bread and a library — barely
// notice the regent is gone. So:
//
//     tax          ×0.5   the collectors keep their rounds
//     production   ×0.2   the yards go quiet
//     research     ×0.3   the Collegium reads on
//
// Research is deliberately the softest of the three. Study is the one thing a
// player can meaningfully leave running while they are away, and it keeps a
// long absence from being a dead loss — but it is still a real cut, so nobody
// treats vacation as a research strategy. It runs on food like everything else:
// a STARVING empire researches nothing, away or not (see processTurnTick).
export let VACATION_TAX_FACTOR = 0.5; // × on tax income
export let VACATION_PRODUCTION_FACTOR = 0.2; // × on resource production (−80%)
export let VACATION_RESEARCH_FACTOR = 0.3; // × on research points (−70%)
export let VACATION_DAYS_PER_ERA = 20; // days, cumulative per era
export let VACATION_TICKS_PER_ERA = VACATION_DAYS_PER_ERA * TURNS_PER_DAY; // derived
/** After returning from vacation, no fresh attacks for this long (revenge exempt). */
export let VACATION_REATTACK_COOLDOWN_HOURS = 18; // hours
export let VACATION_REATTACK_COOLDOWN_TICKS = VACATION_REATTACK_COOLDOWN_HOURS * TICKS_PER_HOUR; // derived

// Coming home. The moment vacation lifts you are a target again, and a ruler
// who logs in to a raid already in their inbox has been punished for coming
// back — which is exactly the behaviour that keeps people hiding.
//
// So a real absence buys a short shield: one hour to bank your gold, muster,
// and look at the board before anybody may march. It is deliberately SHORT (an
// attack costs 10 action turns; an hour is 6 turns) so it cannot be farmed as a
// rolling immunity, and it is gated behind a MINIMUM absence so that hopping
// out and back for a minute earns nothing at all.
/** You must have been away at least this long for the return shield to apply. */
export let VACATION_RETURN_SHIELD_MIN_HOURS = 6; // hours
export let VACATION_RETURN_SHIELD_MIN_TICKS = VACATION_RETURN_SHIELD_MIN_HOURS * TICKS_PER_HOUR; // derived
/** How long that shield lasts — one hour. */
export let VACATION_RETURN_SHIELD_HOURS = 1; // hours
export let VACATION_RETURN_SHIELD_TICKS = VACATION_RETURN_SHIELD_HOURS * TICKS_PER_HOUR; // derived

// Mercenaries — instant strength you rent. They cost no population and no
// training time, which is their whole appeal; everything else about them is
// expensive. They now take barracks space like any other soldier (a sellsword
// still needs a bed), they are paid off automatically when the regulars who
// commanded them die (see MERCENARIES.CAP_RATIO in battleBalance), and their
// upkeep re-pays their purchase price every few days.
/**
 * RETIRED (kept at 0 so nothing that reads it has to change).
 *
 * Sellswords used to draw a wage every turn and desert as one body the first
 * turn it went unpaid. Hiring is now a single up-front price: you buy the
 * contract, not the month. The real check on a mercenary army was never the
 * wage — it is MERCENARIES.CAP_RATIO, which ties their number to the regulars
 * of the same arm and pays them off the instant those regulars fall. They cost
 * gold to GET, not to KEEP.
 */
export let MERC_UPKEEP_GOLD_PER_TURN = 0; // gold/turn — retired, see above

/**
 * Up-front gold for ONE sellsword of each arm, at light tier — the mercenary
 * counterpart to TRAINING_COSTS. Gold only: no timber, no ore, no peasant, no
 * training time. That is their whole appeal, and the price is where it is paid.
 *
 * EVERY ARM IS EXACTLY MERC_PRICE_MULTIPLE × its raised gold cost, and
 * `mercenaryPricing.test.ts` fails if that stops being true. It had already
 * stopped: the line troops were repriced in the 2026-08 pass and these were
 * not, leaving a footman at 9× and a horseman at 5.8× — so hiring foot was the
 * worst deal on the board and hiring horse the best, the exact inverse of the
 * raised ordering, and a player doing the arithmetic would never hire foot.
 *
 * Written out as literal numbers rather than computed from TRAINING_COSTS,
 * because this file is pure data a per-era layer can diff and merge (see the
 * header) — and because an era may well want to make one arm's sellswords dear
 * without touching the rest. The test is what keeps the default honest.
 *
 * Then multiplied by race mercCost, the tier multiplier (battle line only), the
 * Clan Wonder discount and Free Companies — see mercPrice() in commands.ts,
 * which is the ONE place that arithmetic lives.
 */
export let MERC_PRICE_MULTIPLE = 6; // × the arm's raised gold cost

export const MERC_PRICE_BY_ARM = {
  footman: 600, // 100 raised
  archer: 900, // 150
  cavalry: 1440, // 240
  engineer: 42000, // 7,000
  // Held at MERC_PRICE_MULTIPLE × the raised cost, which mercenaryPricing.test
  // enforces. When spies went to 5,000 and rangers to 3,000 these had to follow,
  // or hiring a knife would have been cheaper than training one — and there
  // would be no reason left to raise either.
  spy: 30000, // 5,000
  scout: 18000, // 3,000
};

/**
 * Protected capacity as a CURVE of x = storage-building level (× integrity
 * applied by the engine). GEOMETRIC, doubling every level: 20,000 at level 1
 * up to 10,240,000 at level 10.
 *
 * It was linear (+20,000 a level, flat) and that could not survive the wall
 * repricing. A maxed store sheltered 200,000 against a Citadel's 26,000,000
 * stone bill — 132× more than could ever be protected — so anyone climbing the
 * top of the wall ladder carried a fortune in the open for weeks with no play
 * available to them. Storage that cannot keep pace with the things you save FOR
 * is not a decision, it is a tax on ambition.
 *
 * Doubling also fixes the shape. Flat capacity under a geometric cost curve
 * meant the price of sheltering one more unit rose 38× across the ladder;
 * matched growth holds it constant, so every level of a store is the same
 * proposition as the last.
 */
export const STORAGE_SHELTER_CURVE: Curve = { kind: "expr", formula: "20000 * 1.9 ^ (x - 1)" };

/**
 * The Counting House shelters COIN, and starts higher — 50,000 at level 1,
 * doubling to 25,600,000 at level 10.
 *
 * Gold is the abundant resource by design (see GOLD_PER_CIVILIAN_AT_FULL_TAX)
 * and walls alone cost more in coin than in materials, so a vault sized to a
 * granary would leave every treasury permanently overflowing.
 */
export const GOLD_SHELTER_CURVE: Curve = { kind: "expr", formula: "50000 * 1.9 ^ (x - 1)" };

/**
 * THE STOREHOUSES — priced apart, like the walls, and for the same reason.
 *
 * On the shared civilian ladder (800 base × 1.5) the whole five-store ladder
 * cost 453,330 goods — less than a single level-5 wall. Storage was free in
 * practice, so "can I protect this?" was never a question anyone asked.
 *
 *   BASE        1,000 gold and 900 goods at level 1, ore included from the
 *               start — a store is a real building, not a shed.
 *   RATE        2.4 per level against shelter's 1.9, so each level is ~1.26×
 *               dearer per unit protected than the last. Storage stays a
 *               decision at the top of the ladder rather than an automatic buy.
 *   MAX_LEVEL   12, two beyond every other civilian building.
 *
 * The gap between 2.4 and 1.9 is the whole design. Matched rates would make
 * every level an identical trade and maxing stores a formality; too wide a gap
 * (2.4 against 1.8) pushes the top levels past 1.0 goods per unit sheltered,
 * where a level costs more than the capacity it buys and nobody sane builds it.
 * 1.9 keeps every rung worth having while making the last few cost real thought.
 */
export const STORAGE_COST = {
  BASE: { gold: 1000, wood: 400, stone: 400, ore: 100 },
  RATE: 2.4,
  MAX_LEVEL: 12,
} as const;

/**
 * THE FOUR PRODUCERS — the Grange, Sawyer's Mill, Mason's Quarry and Deepvein
 * Mine, priced apart like the walls and the storehouses.
 *
 * On the shared civilian ladder (800 × 1.5) the whole four-producer tree cost
 * 362,664 goods — less than a single level-6 wall. The buildings that generate
 * the entire economy were the cheapest ladder in the game.
 *
 * THE RATE IS THE WHOLE DESIGN, and it is chosen against a hard constraint:
 * WORKER_OUTPUT_CURVE is linear, so each level adds a FLAT +10 per worker while
 * cost multiplies. Payback therefore degrades by the cost rate to the ninth
 * power, and the only question that matters is whether the top of the ladder is
 * still reachable by an empire that actually exists:
 *
 *     rate   L10 cost      diggers to repay L10 in a day
 *     2.6    5,972,454     4,148   — unreachable
 *     2.5    4,196,167     2,914   — unreachable
 *     2.0    1,126,400       782   — reachable
 *
 * A season's empire fields roughly 1,400 workers per resource (harness D), so
 * 2.0 is the rate at which every rung can actually be paid for. Above it the
 * last two or three levels are arithmetic nobody can complete — not a hard
 * choice, an impossible one.
 *
 * Doubling the base instead buys the same weight without that cost — and the
 * 2026-08-17 pass doubled it AGAIN, everything including gold: a level-1
 * producer is a real building at 4,400 goods + 4,000 gold rather than pocket
 * change at 800.
 */
export const PRODUCER_COST = {
  BASE: { gold: 4000, wood: 2000, stone: 2000, ore: 400 },
  RATE: 2.0,
} as const;

/** Cost MULTIPLIER for a producer as a curve of x = target level. */
export const PRODUCER_COST_CURVE: Curve = {
  kind: "expr",
  get formula() { return `${PRODUCER_COST.RATE} ^ (x - 1)`; },
};

/** Cost MULTIPLIER for a storehouse as a curve of x = target level. */
export const STORAGE_COST_CURVE: Curve = {
  kind: "expr",
  get formula() { return `${STORAGE_COST.RATE} ^ (x - 1)`; },
};

// ─── 5 · BUILDING COSTS ─────────────────────────────────────────────────────
// resourceCost(level) = baseCost × BUILDING_COST_CURVE(level), split by ratio
// bands. goldCost(level) = GOLD_COST_SHARE × resourceCost(level).

/** Cost MULTIPLIER as a curve of x = target level. Default: ×1.5 per level. */
export const BUILDING_COST_CURVE: Curve = { kind: "expr", formula: "1.5 ^ (x - 1)" };
export let GOLD_COST_SHARE = 0.5; // frac of the resource cost, paid in gold

export const BASE_COSTS = {
  /**
   * UNUSED as of the 2026-08 pass, and kept only as the reference point every
   * bespoke ladder was priced against.
   *
   * All thirteen levelled civilian buildings now have their own cost block —
   * PRODUCER_COST, STORAGE_COST, MARKET_COST, COLLEGIUM_COST, GUILD_COST,
   * LODGE_COST — because a single 800 × 1.5 ladder could not serve buildings
   * whose returns range from accelerating (the Market Square) to flat (the
   * Ranger's Lodge). Nothing reads this; `buildingCost` has no civilian
   * fall-through left.
   */
  civilian: 800, // levelled civilian buildings — see above, no longer read
  military: 1200, // levelled/tiered military buildings
  hearthstead: 300, // UNUSED — see HOUSING_COSTS
  muster_hall: 500, // UNUSED — see HOUSING_COSTS
};

/**
 * [wood, stone, ore] shares of the non-gold cost.
 *
 * The arc of a realm, read in materials: you begin in TIMBER, you grow into
 * STONE, and the last few levels of anything demand EVERYTHING at once —
 * seasoned beams, dressed masonry and iron fittings together. That final band
 * is the wall an empire hits at levels 7–10, and it is deliberate: nothing is
 * maxed cheaply.
 *
 * Stone carries more weight here than it used to, because siege engines no
 * longer consume any — quarries feed buildings now, forges feed war.
 */
export type RatioBand = [number, number, number];

/** Civilian: timber village → stone town → iron-fitted city. */
export const CIVILIAN_BANDS: RatioBand[] = [
  [0.7, 0.3, 0.0], // levels 1–3  — timber frames and thatch
  [0.35, 0.65, 0.0], // levels 4–6  — the realm's stone age
  [0.25, 0.6, 0.15], // levels 7–8  — ironwork enters the bill
  [0.2, 0.55, 0.25], // levels 9–10 — everything, all at once
];

/** Military: stone-heavier throughout — these are fortifications, and their
 *  late levels are the most demanding structures in the game. */
export const MILITARY_BANDS: RatioBand[] = [
  [0.55, 0.45, 0.0], // levels 1–3  — palisade and drill yard
  [0.3, 0.7, 0.0], // levels 4–6  — curtain walls and towers
  [0.2, 0.65, 0.15], // levels 7–8  — machicolation, portcullis, iron
  [0.15, 0.55, 0.3], // levels 9–10 — the Citadel's price
];

/** Tiered trainers (3 levels): which cost band each tier level uses. */
export const TIERED_BAND_INDEX: Record<number, number> = { 1: 0, 2: 1, 3: 3 };

/**
 * Tiered trainers (Drill Yard, Fletcher's Range, Knights' Stables) — priced
 * apart in the 2026-08-17 pass. On the shared military ladder a tier gate cost
 * less than the first batch of troops it unlocked (1,200 goods and 600 gold for
 * level 1); these multiply that ladder per level, gold on its own steeper
 * scale, so unlocking an arm's next tier is a real campaign decision:
 * level 1 ≈ 120k goods + 120k gold, level 2 ≈ 432k + 675k, and level 3 —
 * the heavy tier of an arm — ≈ 810k goods + 1.215M gold (raised again
 * 2026-08-17: levels 2–3 goods ×2, gold ×3 on top of the first pass).
 */
export const TRAINER_COST_MULT: Record<number, { res: number; gold: number }> = {
  1: { res: 100, gold: 200 },
  2: { res: 240, gold: 750 },
  3: { res: 300, gold: 900 },
};

/**
 * THE WALLS — priced apart from every other structure, on purpose.
 *
 * Walls used to ride the shared military ladder (BASE_COSTS.military on
 * BUILDING_COST_CURVE), and the pacing harness showed where that led: an empire
 * that never fought finished the entire wall ladder, Citadel included, on
 * DAY EIGHT. A 500-strong realm went level 6 → 10 in 41 turns — under three
 * hours. The most formidable structure in the game was an afternoon's errand.
 *
 * Three departures from the shared machinery, each doing a different job:
 *
 *   BASE_GOODS  a level-1 Palisade costs 4,000 goods rather than 1,200, so the
 *               first wall is a real decision on day one instead of pocket
 *               change.
 *   GOLD_SHARE  walls cost MORE in coin than in materials (1.25× the resource
 *               bill, against GOLD_COST_SHARE's 0.5 everywhere else). They are
 *               the one thing a coin-rich empire should pour its treasury into.
 *   RATE        a single flat step per level, steeper than the 1.5 everything
 *               else climbs, and capped so no rung is ever a cliff.
 *
 * The rate is what makes the upper levels a campaign rather than a purchase —
 * and it deliberately outruns storage. A Citadel's stone bill is far beyond what
 * a maxed Mason's Yard can shelter (STORAGE_SHELTER_CURVE), so the pile you are
 * saving sits loose and raidable. Building the greatest wall in the realm should
 * mean surviving the window in which you are visibly carrying a fortune.
 *
 * Re-derive with `SIM_ONLY=pacing pnpm sim`, which reports the day each ladder
 * tops out. The target is a season that ends with everything BARELY finished.
 */
export const WALLS_COST = {
  BASE_GOODS: 4000, // goods at level 1 — 2,000 wood + 2,000 stone
  GOLD_SHARE: 1.25, // × the resource cost, paid in gold — 5,000 at level 1
  /**
   * What each level costs relative to the one below it. FLAT — every rung is
   * the same step, and no rung may exceed 3×.
   *
   * This replaced a pivot-and-steepen shape (ordinary 1.5 through level 6, then
   * a compounding ×5.5, then a gentler top). It priced the season correctly and
   * was still wrong: it made levels 7, 8 and 9 cost 8.25× the rung below, so the
   * ladder had a cliff in the middle that no amount of planning could smooth.
   * A ruler saving for Concentric Walls was not climbing, they were stopped.
   *
   * A single rate has no cliff anywhere by construction, and it is the whole
   * shape in one number — there is no interaction between three regimes to
   * reason about when this moves.
   */
  RATE: 2.8,
} as const;

/** Cost MULTIPLIER for walls as a curve of x = target level: RATE per level,
 *  the same at every rung. */
/** Written as an `expr` like every other cost ladder, not a `geometric` with
 *  base 1/RATE — that division put 0.35714285714285715 in the constant, which
 *  is float dust a reader of the Codex should never see. */
export const WALLS_COST_CURVE: Curve = {
  kind: "expr",
  get formula() { return `${WALLS_COST.RATE} ^ (x - 1)`; },
};

/**
 * Walls' own [wood, stone, ore] bands. Level 1 is an even split of timber and
 * stone; stone takes over as the realm grows into masonry.
 *
 * From level 7 the mix is PINNED — stone at 2.5× the wood, ore at 0.5× — and it
 * does not keep tilting toward stone and iron the way MILITARY_BANDS does. Ore
 * is the war-metal: troops and siege engines both eat it, and a wall ladder that
 * demanded ever more of it would quietly price an empire out of the army it
 * needs to fight behind that wall.
 */
export const WALLS_BANDS: RatioBand[] = [
  [0.5, 0.5, 0.0], // levels 1–3  — palisade, rampart, motte
  [0.3, 0.7, 0.0], // levels 4–6  — the realm's stone age
  [0.25, 0.625, 0.125], // levels 7–8  — stone 2.5× wood, ore 0.5× wood
  [0.25, 0.625, 0.125], // levels 9–10 — the same mix, at the Citadel's scale
];

/**
 * The two COUNTED structures, priced per instance and flat forever — a tenth
 * Hearthstead is another cottage, not a grander one, so there is no curve.
 *
 * Both dearer than they were (300 and 500 goods on the old shared split): they
 * are the two things an empire builds hundreds of, and at the old price the
 * hundredth cost the same as the first while housing exactly as many people.
 * A Muster Hall is dearer than a Hearthstead and stone-heavier — a barracks is
 * built to be defended, a cottage is not.
 */
export const HOUSING_COSTS = {
  hearthstead: { gold: 2000, wood: 500, stone: 500, ore: 0 },
  muster_hall: { gold: 3000, wood: 500, stone: 700, ore: 0 },
} as const;

export let TROOPS_PER_MUSTER_HALL = 10; // beds per hall

/** Wall repair: damagedFraction × wall build cost × this factor. */
export let WALL_REPAIR_COST_FACTOR = 0.5; // frac

// ─── 6 · RESEARCH ───────────────────────────────────────────────────────────

export const MAX_FIELD_LEVEL = 5; // levels per field

/** The DEFAULT per-level effect: +20%, so a maxed field is +100%. */
export let EFFECT_PER_LEVEL = 0.2; // frac

/**
 * Per-field overrides. One global rate stopped being workable once fields
 * started doing different KINDS of thing: Free Companies at +100% would make
 * mercenaries free, and Siegecraft's accuracy half moves a delivery gate (30%→60%) rather
 * than adding to the bonus pool at all. Anything absent here uses
 * EFFECT_PER_LEVEL.
 */
export const RESEARCH_EFFECT_PER_LEVEL: Record<string, number> = {
  /** Cuts the price of hiring sellswords — −50% at level 5. The field that
   *  makes a long war affordable, since mercenaries now churn constantly. */
  free_companies: 0.1,
  /** Deeper vaults: +5% protected capacity per level, +25% at level 5. Modest
   *  on purpose — shelter already doubles-ish with each storehouse level, so a
   *  research field that moved it 20% a level would outrun the building it is
   *  meant to supplement. */
  granarycraft: 0.05,
};

/**
 * Research cost is GLOBAL and progressive: the price of your x-th research
 * level overall (any field) is this CURVE, in research points — the ORDER you
 * research in is the strategy. Geometric 1000 × 1.2^(x−1). (Engine rounds to
 * whole points.)
 *
 * The BASE (1000) and the EXPONENT (1.2) do different jobs, and it is worth
 * keeping them straight. The base scales every price uniformly, so halving it
 * is exactly equivalent to doubling everyone's research output — it shifts the
 * ceiling by a fixed ~3.8 levels and changes nothing about the shape. The
 * exponent decides how steeply the ladder climbs, and therefore how much any
 * investment in scholars is ever worth. Reach for the base to move the whole
 * game a notch; reach for the exponent to change what research IS.
 *
 * 1.3 → 1.2 (2026-08). At 1.3 the tree cost 2.34 TRILLION points and a 60-day
 * age reached 33 levels of 80: over half the tree was decorative, unreachable
 * by any empire at any size, and 10× more research output bought only 8.8 more
 * levels — so investing in scholars barely moved the ceiling.
 *
 * THIS EXPONENT IS THE ONLY LEVER ON THAT CEILING. The Collegium sets the speed;
 * this sets how far up the price an age can climb, and nothing else does. At 1.2
 * the same age reaches ~45, a committed one ~67, and 10× output buys 12.6
 * levels — so scale finally tells.
 *
 * The trade, deliberately accepted: research responds ~43% more to investment,
 * which favours whoever is already largest. Art of War, Shieldcraft and
 * Siegecraft are all +100% fields, so a big empire now maxes more of the
 * military tree where before it had to choose.
 */
export const RESEARCH_COST_CURVE: Curve = { kind: "expr", formula: "1000 * 1.2 ^ (x - 1)" };

/** Fraction of the CURRENT field's banked progress LOST when the scholars are
 *  re-pointed to a different field. */
export let RESEARCH_SWITCH_LOSS = 0.5; // frac, before Scholarship

/**
 * SCHOLARSHIP — endowed chairs, a standing faculty, and a library that keeps
 * its notes when the scholars are re-pointed.
 *
 * Two effects, and the SMALLER number is the one that matters:
 *
 *   OUTPUT       +20% a level, ×2.00 at mastery. Reads like the headline and is
 *                nearly decorative. Research prices climb 1.3× a level, so
 *                breaking even on five levels spent would need 1.3^5 = 3.71×
 *                output. Doubling buys back 2.6 levels against the 5 it cost —
 *                a net loss of about two. It is here because it makes the field
 *                feel like something, not because it pays.
 *   SWITCH LOSS  −10 POINTS a level, so 50% → 0% at mastery. This is the real
 *                product. Every ill-timed redirection currently burns half of
 *                whatever is banked toward the current field — up to half a
 *                level, a quarter on average — and twenty of those across an age
 *                is the five levels the field costs.
 *
 * Deliberately NOT a counter to espionage, though it was considered. Scouts are
 * the only defence against spies (see covertBalance.ts) and the whole covert
 * economy rests on that: a research field granting free, agentless mitigation
 * would have half-obsoleted Pathfinding.
 */
export const SCHOLARSHIP = {
  /** Off RESEARCH_SWITCH_LOSS per level, in ABSOLUTE fractions: 50% → 0%. */
  SWITCH_LOSS_PER_LEVEL: 0.1,
  /** Added to every scholar's output per level. ×2.00 at mastery. */
  OUTPUT_PER_LEVEL: 0.2, // frac
};

// ─── 7 · UNITS & TRAINING ───────────────────────────────────────────────────

// Unit power/health and tier scaling now live in battleBalance.ts, on the same
// shared scale as walls, buildings and siege engines (see UNIT_POWER,
// TIER_SCALE). Re-exported at the foot of this file.

/**
 * Per-LIGHT training costs; medium ×2, heavy ×4 (TIER_COST_MULT), except where
 * TRAINING_COST_BY_TIER overrides a line.
 *
 * Ore is the war-metal — no building needed any until the 2026-08 pass, and
 * troops have always eaten it. Note NO troop costs stone: quarries feed
 * masonry, forges feed war.
 *
 * The footman is the cheapest power in the game by design (10 gold a point at
 * light) — the line every realm can afford. The archer is dearer per point and
 * hungrier for timber, and pays for it with the lowest health of the three;
 * the horseman is dearest of all and buys the
 * health and the sortie.
 */
export const TRAINING_COSTS = {
  footman: { gold: 100, wood: 20, stone: 0, ore: 90 }, // muster + sword, shield, mail
  archer: { gold: 150, wood: 50, stone: 0, ore: 55 }, // muster + arrowheads + bow
  cavalry: { gold: 240, wood: 30, stone: 0, ore: 100 }, // muster + barding, lance, blade
  // 7,000 as of 2026-08-17 — a crew is a specialist, not a levy. Priced in the
  // spy/scout band rather than the footman band: engineers gate the entire
  // siege game, and the engines themselves are cheap on purpose (the cost of a
  // siege park is the CREWS, not the timber).
  siegeEngineer: { gold: 7000, wood: 0, stone: 0, ore: 0 },
  // The shadow war is a SPECIALIST'S game, and the price says so. A spy or a
  // ranger costs no timber, no ore and no barracks bed — only coin and a head of
  // population — so gold is the only dial that can make an intelligence service
  // a real investment rather than something every empire trivially maxes.
  // 5,000 buys one knife: roughly fifty footmen's worth of muster.
  spy: { gold: 5000, wood: 0, stone: 0, ore: 0 },
  scout: { gold: 3000, wood: 0, stone: 0, ore: 0 },
};

/** Equipment cost multiplier per tier. */
export const TIER_COST_MULT = { light: 1, medium: 2, heavy: 4 } as const;

/**
 * Lines that do NOT follow the flat tier multiplier, given per tier outright.
 *
 * The archer's timber climbs 50 → 110 → 250 rather than 50 → 100 → 200: a
 * heavier bow is not simply four bows' worth of stave, and the top tier wants
 * seasoned yew rather than more of the same. Everything unlisted still scales
 * ×1 / ×2 / ×4, so this stays the exception it reads as.
 *
 * Anything named here replaces the scaled figure entirely — it is not a
 * surcharge on top.
 */
export const TRAINING_COST_BY_TIER: Partial<
  Record<keyof typeof TRAINING_COSTS, Partial<Record<"light" | "medium" | "heavy", Partial<Record<"gold" | "wood" | "stone" | "ore", number>>>>>
> = {
  /** Timber climbs 50 → 110 → 250, not 50 → 100 → 200: a heavier bow is not
   *  four bows' worth of stave, and the top tier wants seasoned yew. */
  archer: {
    medium: { wood: 110 },
    heavy: { wood: 250 },
  },
  /** EVERY line climbs slower than ×4: gold 240 → 440 → 840, timber
   *  30 → 50 → 100, ore 100 → 200 → 350. A barded warhorse is mostly gold — the
   *  smith's bill and the beast itself, not four ponies' worth of lumber and
   *  iron — and cavalry are the one arm whose higher tiers are discounted on
   *  every resource. That is what keeps them a premium rather than a luxury:
   *  dearest per point of power in the game, but not by so much that fielding
   *  them is a statement instead of a choice. */
  cavalry: {
    medium: { gold: 440, wood: 50 },
    heavy: { gold: 840, wood: 100, ore: 350 },
  },
};

// ─── 8 · BATTLE ─────────────────────────────────────────────────────────────

/** The army's clock. Espionage runs on its own, scarcer clock — see
 *  SPY_TURNS in covertBalance.ts. */
export const ACTION_TURNS = {
  PER_GAME_TURN: 2, // regained each game turn — 288/day
  START: 200,
  CAP: 500,
  ATTACK_COST: 10, // resting the army costs food, not turns
  /** One bombardment of an enemy clan's work (clans.md). */
  CLAN_BOMBARD_COST: 10,
};

// Everything that decides a fight now lives in battleBalance.ts, and everything
// that decides the shadow war in covertBalance.ts. Both are re-exported at the
// foot of this file, so `lib/constants` remains the single import surface.
//
// Why they moved: the combat rework put walls, buildings, troops and engines on
// ONE shared power/health scale, and that model needs to be documented as a
// whole rather than scattered through a general-purpose balance file.

export let ATTACK_HISTORY_TICKS = ATTACK_HISTORY_HOURS * TICKS_PER_HOUR; // derived from battleBalance's hours

// ─── 11 · MARKET (the Grand Bazaar) ─────────────────────────────────────────

/** Caravan capacity per merchant = this × Market Square level. 10,000 at level
 *  1 up to 100,000 at level 10 — a caravan is a real shipment, not a cart. */
export let CARAVAN_CAPACITY_PER_MARKET_LEVEL = 10000; // units

/**
 * THE MARKET SQUARE — its own ladder, apart from the other civilian buildings.
 *
 * It earned one: it is the only building whose return ACCELERATES. Every level
 * raises capacity AND cuts the road time, and throughput is their product, so
 * the last level adds +9,167 units/turn where the first added 167. A ×2.0 cost
 * rate against a 100× throughput range leaves value degradation at ~5.7× — and
 * the top of the ladder is the best-value rung on it, which is true of nothing
 * else in the game.
 */
export const MARKET_COST = {
  BASE: { gold: 6000, wood: 2000, stone: 2000, ore: 500 },
  RATE: 2.0,
} as const;

export const MARKET_COST_CURVE: Curve = {
  kind: "expr",
  get formula() { return `${MARKET_COST.RATE} ^ (x - 1)`; },
};

/**
 * THE COLLEGIUM — off the shared ladder, on its own ×1.9.
 *
 * Gentler than the Market Square's ×2.0 on purpose. The Market's return
 * accelerates (capacity × speed), so it can carry a steep price; the Collegium's
 * is FLAT at +10 RP a level, and it is spending those points against a cost
 * curve that climbs 1.3× per research level. Its late levels are therefore
 * fighting an exponential from both sides, and pricing them like the Market's
 * would make the last two or three worth nobody's stone.
 */
export const COLLEGIUM_COST = {
  BASE: { gold: 6000, wood: 2000, stone: 2000, ore: 500 },
  RATE: 1.9,
} as const;

export const COLLEGIUM_COST_CURVE: Curve = {
  kind: "expr",
  get formula() { return `${COLLEGIUM_COST.RATE} ^ (x - 1)`; },
};

/**
 * THE SHADOW GUILD and THE RANGER'S LODGE — the last two off the shared ladder.
 *
 * All four of the old shared buildings now climb at their OWN rate, and the
 * order is not arbitrary — it tracks how much a level actually returns:
 *
 *     Market Square    2.0   return ACCELERATES (capacity × road speed)
 *     Collegium        1.9   flat +10 RP, against a 1.2 price curve
 *     Shadow Guild     1.8   flat +10% to spy work
 *     Ranger's Lodge   1.7   flat +10% to scout work
 *
 * The Lodge is the cheapest deliberately. Scouts are the ONLY defence against
 * spies (covertBalance.ts) as well as the whole intelligence arm, so its levels
 * are the ones a player cannot opt out of — and defence a newcomer cannot afford
 * is defence that does not exist. The Guild sits a rung above it because
 * espionage is a campaign you choose to run.
 *
 * These two also carry a HEAVIER BASE than the Market and Collegium — 9,500 and
 * 7,000 goods at level 1 against 4,500 — paired with the two softest rates.
 * That is the right shape for a flat return: weight at the ENTRY, where
 * committing to a covert arm at all is the real decision, rather than in a tail
 * where a level costs a fortune for the same +10% the first one gave. Steeper
 * rates were considered and rejected for exactly that reason — ×1.9 put the
 * Guild's last level at 2.26M goods and its degradation at 323×, which nobody
 * without a dedicated spy game would ever buy.
 *
 * The Guild's entry is dearer than the Lodge's on both axes now: a third more
 * base as well as the steeper rate. Watching is something every ruler must be
 * able to afford; going over the wall is a campaign, and it should cost like one
 * from the first stone.
 */
export const GUILD_COST = {
  BASE: { gold: 12000, wood: 4000, stone: 4000, ore: 1500 },
  RATE: 1.8,
} as const;

export const LODGE_COST = {
  BASE: { gold: 9000, wood: 3000, stone: 3000, ore: 1000 },
  RATE: 1.7,
} as const;

/**
 * THE FORGE and THE ARMOURY — the war-works.
 *
 * The Forge used to be a second gate on troop tiers, level-for-level alongside
 * the Drill Yard, Fletcher's Range and Knights' Stables. That was two buildings
 * asking the same question: you always needed both, in the same order, with no
 * choice between them. The three trainers gate light → medium → heavy on their
 * own now, and the Forge does something it alone can do.
 *
 * Both are ten-level ladders adding a flat percentage to every unit you field —
 * the Forge to what they deal, the Armoury to what they endure. They are the
 * only buildings that touch combat directly, and they are deliberately a matched
 * pair: an empire that forges swords and neglects mail is a real choice, and so
 * is the reverse.
 *
 * ORE-HEAVY by design: 3,000 of the 5,000 goods at level 1, against 1,000 each
 * of wood and stone. Everything else in the game spends timber and masonry;
 * these two eat the war-metal, and they compete directly with the troops and
 * siege engines that need it. Arming your army better and arming it wider draw
 * on the same vein.
 *
 * The Ranger's Lodge rate (1.7) — the gentlest ladder in the game — because
 * the return is FLAT at +5% a level and a steep tail would price the last
 * levels out of anyone who was not already winning.
 */
export const WARWORKS_COST = {
  BASE: { gold: 20000, wood: 2000, stone: 2000, ore: 6000 },
  /** The Lodge's rate, always (see above). */
  get RATE() { return LODGE_COST.RATE; },
} as const;

/**
 * THE WAR FOUNDRY — the siege ladder, off the shared military path.
 *
 * The dearest ENTRY of any building on a LEVELLED ladder for its time (15,000
 * gold, 8,000 goods) on the gentlest rate — the 2026-08 trainer repricing has
 * since passed it, but the shape still holds. That shape is the point: on the shared ladder the whole
 * ten-level ladder came to 135,998 goods — less than a level-6 wall — so every
 * gate on an empire's offensive capability was nearly free. A Trebuchet, the
 * engine that breaches a Citadel, was unlocked by a 30,754-goods building.
 *
 * Weight at the entry rather than the tail, because what the Engine Yard sells is
 * PERMISSION, and permission at the bottom of the ladder is what decides
 * whether an empire fights sieges at all. The levels above it alternate offence
 * and defence, so a soft rate keeps both sides of that exchange reachable — an
 * empire that can afford Trebuchets but not Counter-Engines is a bad trade for
 * everyone.
 *
 * ORE-heavy like the war-works, and for the same reason: engines are iron.
 *
 * Note the building is still the small half of a siege. Forty crewed trebuchets
 * cost 80,000 gold and 44,000 goods on their own, plus 200 engineers.
 */
export const FOUNDRY_COST = {
  BASE: { gold: 15000, wood: 3000, stone: 2000, ore: 3000 },
  /** A tenth gentler than the war-works' 1.7 — the softest ladder in the game.
   *  Written as a literal rather than `WARWORKS_COST.RATE - 0.1`, because that
   *  subtraction yields 1.5999999999999999 and the float noise reaches the
   *  Codex and the Workbench slider. */
  RATE: 1.6,
} as const;

export const FOUNDRY_COST_CURVE: Curve = {
  kind: "expr",
  get formula() { return `${FOUNDRY_COST.RATE} ^ (x - 1)`; },
};

export const WARWORKS_COST_CURVE: Curve = {
  kind: "expr",
  get formula() { return `${WARWORKS_COST.RATE} ^ (x - 1)`; },
};

/** Added to the attack (Forge) or defence (Armoury) bonus pool per level.
 *  +50% at level 10 — half what a maxed Art of War or Shieldcraft gives, so
 *  the buildings support the research rather than replacing it. */
export let WARWORKS_BONUS_PER_LEVEL = 0.05; // frac

export const GUILD_COST_CURVE: Curve = { kind: "expr", get formula() { return `${GUILD_COST.RATE} ^ (x - 1)`; } };
export const LODGE_COST_CURVE: Curve = { kind: "expr", get formula() { return `${LODGE_COST.RATE} ^ (x - 1)`; } };

/** Delivery time (turns) as a curve of x = Market Square level, floored at
 *  MIN_TURNS by the engine. Default: 110 − 10×level — 100 turns at L1 down to
 *  10 at L10. Goods aren't buyable (and don't count toward price/supply)
 *  until they arrive. */
export const CARAVAN_DELIVERY_CURVE: Curve = { kind: "linear", base: 66, perX: -6 };
export let CARAVAN_DELIVERY_MIN_TURNS = 6; // turns floor — level 10 sits on it

/**
 * Fee on every sale, paid by the seller, BURNED (the gold sink).
 *
 * 5% → 20%, and now fully removable: The Merchants' Charter cuts it by
 * MARKET_FEE_PER_RESEARCH_LEVEL a level and reaches ZERO at mastery. A flat 5%
 * was too small to notice and too small to sink meaningful gold; a fifth of
 * every sale is a real cost, and buying your way out of it is a real reward.
 */
export let MARKET_FEE = 0.2; // frac, before The Merchants' Charter

/** Ask prices are whole gold per unit, bounded to this band. The band sits
 *  strictly INSIDE the Black Market's spread (see §11b): the system pays
 *  BLACK_MARKET.SELL_PRICE and charges BLACK_MARKET.BUY_PRICE, so player asks
 *  are always better for both sides than dealing with the fence. */
export let MARKET_PRICE_MIN = 2; // gold
export let MARKET_PRICE_MAX = 19; // gold

/** Fraction of a recalled caravan's remaining goods LOST on the road home.
 *  Turning a caravan around costs you — it stops the Bazaar being a free
 *  parking space you can pull goods out of the moment a raid is inbound. */
export let MARKET_RECALL_LOSS = 0.5; // frac, before The Merchants' Charter

// ─── 11c · THE TWO TRADE FIELDS ─────────────────────────────────────────────
//
// Every other economic pillar had a research field behind it — four for
// production, one for the treasury, one for storage — and trade had none. These
// two fill that gap, and they are deliberately shaped so neither is a strict
// upgrade of the other: one shortens the ROAD, the other changes the TERMS.
//
// Both are unranked. What they publish is how efficiently you trade and how
// cheaply you muster, and neither is martial strength (see SCORE).

/**
 * THE KING'S ROADS — metalled roads and a courier chain.
 *
 * Cuts BOTH the muster bill and the road time, because they are the same
 * problem: moving people and goods across your own territory. The delivery cut
 * compounds with the Market Square's own curve, so a maxed market on maxed
 * roads runs 6 turns → 5 (Math.ceil keeps every figure a whole turn — a caravan
 * arrives in 18 turns, never 18.45).
 */
export const KINGS_ROADS = {
  /** Off the gold+goods cost of training regulars, per level. −25% at mastery. */
  TROOP_COST_PER_LEVEL: 0.05, // frac
  /** Off caravan delivery turns, per level. −25% at mastery, then rounded UP. */
  DELIVERY_PER_LEVEL: 0.05, // frac
};

/**
 * THE MERCHANTS' CHARTER — guild privileges, bonded warehouses, safe passage.
 *
 * Three things at once, all about the TERMS of trade rather than its speed:
 * the Bazaar's cut, how much a caravan carries, and how much survives a recall.
 * The fee reaching exactly zero at mastery is the headline — it turns the
 * Bazaar from something you pay to use into something you own.
 */
export const MERCHANTS_CHARTER = {
  /** Off MARKET_FEE, per level, in ABSOLUTE fractions. 0.04 × 5 = the whole
   *  0.20 fee, so mastery trades free. */
  FEE_PER_LEVEL: 0.04,
  /** Added to caravan capacity, per level. +25% at mastery. */
  CAPACITY_PER_LEVEL: 0.05, // frac
  /** Off MARKET_RECALL_LOSS, per level, in ABSOLUTE fractions: 50% → 25%.
   *  Turning a caravan around stays costly — it must never become a free undo,
   *  or the Bazaar is a raid-proof warehouse again (see cancelOrder). */
  RECALL_LOSS_PER_LEVEL: 0.05,
};

// ─── 11b · THE BLACK MARKET (the fence) ─────────────────────────────────────
//
// A SYSTEM counterparty, not a player one: instant, unlimited, anonymous, and
// deliberately the worst price in the game. It exists to put a hard floor and
// ceiling under the Bazaar rather than to be used.
//
//     sell to the fence ──►  1 gold/unit   (floor: goods are never worthless)
//     player Bazaar     ──►  2 … 19        (where trade actually happens)
//     buy from the fence ─► 20 gold/unit   (ceiling: gold can always buy bread)
//
// The spread is what makes it safe. Every round trip through the fence loses
// money — buy at 20 and dump at 1 and you are down 19 a unit — so there is no
// arbitrage loop, and no path that mints either resource or gold for free.
// Selling is a gold faucet and a resource sink; buying is the exact reverse.

export const BLACK_MARKET = {
  /** Gold paid per unit when you dump resources on the fence. */
  SELL_PRICE: 1, // gold / unit
  /** Gold charged per unit when you buy from the fence. Above MARKET_PRICE_MAX
   *  by design — the fence must never undercut a player caravan. */
  BUY_PRICE: 20, // gold / unit
} as const;
// Siege salvage is also fenced here, but the rate lives with the engines it
// values (SIEGE_SALVAGE_VALUE, battleBalance.ts) — one number, one home.

// ─── 12 · CLANS ─────────────────────────────────────────────────────────────

/**
 * What Clan Storage holds, per resource, by level. Deeper from DEEP_FROM_LEVEL
 * on, and gold always holds GOLD_MULTIPLE times a resource, so the dearest
 * works (Hall 4, Wonder 3) fit in the pool they are paid from.
 */
export const CLAN_STORAGE = {
  MAX_LEVEL: 10,
  PER_LEVEL: 250000, // units per resource, per level
  DEEP_FROM_LEVEL: 6,
  DEEP_MULTIPLE: 2, // × from DEEP_FROM_LEVEL up
  GOLD_MULTIPLE: 2, // × for gold, at every level
};
export let WITHDRAW_MULTIPLE = 3; // withdrawable = this × lifetime deposits − withdrawn

/** Clan Hall (levels 1–4): member cap, officer seats, tax-penalty shelter. */
export const HALL = [
  { level: 1, memberCap: 4, officers: 0, taxPenaltyFelt: 1.0 },
  { level: 2, memberCap: 8, officers: 1, taxPenaltyFelt: 0.83 },
  { level: 3, memberCap: 12, officers: 2, taxPenaltyFelt: 0.66 },
  { level: 4, memberCap: 16, officers: 3, taxPenaltyFelt: 0.5 },
];

/** The Wonder: every benefit scales with its health. */
export let WONDER_DISCOUNT_PER_LEVEL = 0.1; // frac/level off merc/troop/siege costs
export let WONDER_RESEARCH_DISCOUNT_PER_LEVEL = 0.02; // frac/level off research costs
export const WONDER_REQUIRES_STORAGE = { 1: 4, 2: 7, 3: 10 } as const;
/** The Wonder's zenith, and the clan victory clock's price of entry. */
export const WONDER_MAX_LEVEL = 3;
/** Below this health the Wonder no longer holds the clan clock. It pauses. */
export let WONDER_CLOCK_MIN_HEALTH = 0.7;

/**
 * What it costs to move goods. All of it is burned.
 *   WITHDRAW      from Clan Storage, less WITHDRAW_OFF_PER_WONDER a Wonder level
 *   GIFT_BY_WONDER  member to member, by Wonder level (0 to 3)
 *   OUTSIDE_GIFT  to a member of an allied clan; no Wonder helps
 */
export const CLAN_TAX = {
  WITHDRAW: 0.2,
  WITHDRAW_OFF_PER_WONDER: 0.02,
  GIFT_BY_WONDER: [0.5, 0.35, 0.2, 0.05],
  OUTSIDE_GIFT: 0.5,
};

/**
 * Breaking a truce is remembered. Each break marks the clan and, harder, the
 * member who struck; every point is tax on what the marked RECEIVE. Personal
 * points follow a ruler to any banner; both reset with the era.
 */
export const TRUST = {
  CLAN_POINTS_PER_BREAK: 1,
  MEMBER_POINTS_PER_BREAK: 2,
  TAX_PER_POINT: 0.01,
  TAX_CAP: 0.3,
};

/** Aid to a member of an allied clan. The daily limit grows with the era. */
export const OUTSIDE_AID = {
  PER_ERA_DAY: 5000, // sender's daily limit per resource = this × days since the era began
  GOLD_MULTIPLE: 2, // × for gold, on both limits
  ERA_TOTAL: 2000000, // most one ruler may be sent from outside their clan, per resource
};

export const ALLIANCE = {
  MAX: 2,
  ENDING_HOURS: 24, // notice before an ended alliance stops binding
  AFTER_WAR_DAYS: 7, // two clans that fought cannot ally this soon
};

/** A truce between two clans at war (see clanPolitics.ts). */
export const TRUCE = {
  HARD_HOURS: 24, // no blow can land
  TOTAL_HOURS: 72, // unbroken this long, the war is over
  QUEUE_HOURS: 72, // a truce that cannot start in this time lapses
  AFTER_BREAK_DAYS: 7, // no new truce between the two
};

/** Mending a bombarded clan work costs this fraction of its current-level build
 *  cost, scaled by the damage taken (1 − integrity). Mirrors the empire wall
 *  repair factor. */
export let CLAN_REPAIR_COST_FACTOR = 0.5;

/** A clan work has this many times the health of a ruler's building of the same
 *  level, so no one siege train can crack it alone. */
export let CLAN_BUILDING_HEALTH_MULTIPLE = 20;
/** Revenges a bombardment of a clan work hands the clan, and the most it holds. */
export let CLAN_REVENGES_PER_BOMBARD = 2;

/** Shared scout and spy reports a clan keeps, newest first. */
export let CLAN_REPORTS_KEPT = 50;
/** Chat messages a clan may pin; a new pin pushes out the oldest. */
export let CLAN_PINS = 2;

/** Clan build costs — pure data (`each` = wood AND stone AND ore, per level).
 *  hall[1].gold is the solo founding fee. Derived accessors in clans.ts. */
/**
 * THE CLAN BEACON — the horns that sound when war is declared.
 *
 * A declared war does not turn lethal at once. Every clan gets a grace period
 * in which attacks between the two sides still resolve at PEACETIME rates —
 * normal damage, normal loot bands — and the Beacon buys more of it:
 *
 *     no Beacon →  6h      L1 → 12h      L2 → 18h      L3 → 24h
 *
 * The grace is PER CLAN and protects that clan's own members. Attacks on you
 * stay peaceful until YOUR horns have finished sounding, whatever the other
 * side has built. So a clan with taller Beacons than its enemy gets a genuine
 * one-sided window: it can strike at full war rates while blows against it are
 * still landing at peacetime rates.
 *
 * That asymmetry is the point, and it is what makes the Beacon worth its price
 * — it is not a shield, it is the drum you beat first. The counter is to build
 * your own, or to not be at war with someone who has.
 */
export const CLAN_BEACON = {
  MAX_LEVEL: 3,
  /** Grace every clan gets, Beacon or not. */
  BASE_GRACE_HOURS: 6,
  GRACE_HOURS_PER_LEVEL: 6,
  /** Hard ceiling, so raising MAX_LEVEL alone cannot make wars unfightable. */
  MAX_GRACE_HOURS: 24,
  /** Every member's watch against scouts and spies, per level. Not capped by
   *  the watch's own ceiling. */
  WATCH_PER_LEVEL: 0.1,
};

/** What founding a clan costs. A clan is founded WITH Hall 1, so this is also
 *  Hall 1's price below (what its repairs are reckoned from) — one number. */
export let CLAN_FOUNDING_GOLD = 50000;

export const CLAN_BUILD_COSTS = {
  storagePerLevel: { gold: 100000, each: 50000 },
  /** Dearer than Storage, cheaper than a Wonder: it wins no points on the
   *  ladder to speak of, it buys tempo. */
  beacon: [
    null,
    { gold: 400000, each: 200000 }, // L1 — 12h
    { gold: 1000000, each: 500000 }, // L2 — 18h
    { gold: 2000000, each: 1000000 }, // L3 — 24h
  ],
  hall: [
    null,
    { get gold() { return CLAN_FOUNDING_GOLD; }, each: 0 }, // L1 — the founding fee
    { gold: 500000, each: 250000 },
    { gold: 1500000, each: 750000 },
    { gold: 3000000, each: 1500000 },
  ],
  wonder: [
    null,
    { gold: 1000000, each: 500000 },
    { gold: 2500000, each: 1250000 },
    { gold: 5000000, each: 2500000 },
  ],
};


export const WAR = {
  DAMAGE_BONUS: 1.0, // frac — +100% damage DEALT by both sides; nobody's health moves
  /** A clan's score is the enemy regulars its members killed in their OWN
   *  attacks. The first clan this far ahead wins. */
  NET_REGULAR_KILLS_TO_WIN: 2000,
  /** This share of every loser's experience is pooled and split equally
   *  among the winners. */
  XP_TRANSFER: 0.05, // frac
  /** Reparations: this share of what each loser's realm makes each turn… */
  TRIBUTE_RATE: 0.2, // frac
  /** …for one day, into the winner's Clan Storage. No ceiling. */
  TRIBUTE_HOURS: 24, // hours
  /** Whoever was a member of the losing clan within this long before the
   *  defeat pays with it, wherever they are now. */
  LOSER_LOOKBACK_HOURS: 24,
  /** Wars won and lost that a clan keeps on show. */
  HISTORY_KEPT: 10,
  /** After any war ends, neither clan may declare on the other this long; a
   *  beaten clan's victory clocks are frozen for it too. */
  NO_REDECLARE_HOURS: 48,
  /** A war with no blows struck between the two clans for this long ends in
   *  peace, with no winner, no loser and nothing on either record. */
  STALE_HOURS: 72,
};

export const CHURN = {
  REJOIN_COOLDOWN_HOURS: 48, // after leaving or being kicked
  MAX_DEPARTURES_PER_ERA: 2, // leaves + kicks both count
};

/** Chat retention. A clan hall keeps a rolling window of its own talk — older
 *  words are dropped for good. TOTAL is the backstop across every channel. */
/** Characters in one letter, clan-hall message or clan order line, counted
 *  as the composer counts them (charCount). A product limit, not balance: it
 *  is FIXED (rules.ts), so no age's stored ruleset can raise it, and the
 *  browser, which never applies a ruleset, always agrees with the server. */
export const MESSAGE_MAX_CHARS = 280;

export const CHAT = {
  CLAN_HISTORY: 200, // messages kept per clan channel
  TOTAL_HISTORY: 2000, // hard cap across all channels combined
};

/**
 * How often one ruler may speak in a PUBLIC room (era hall and clan hall).
 *
 * Three windows, all enforced together, because one limit only stops one shape
 * of spam: the burst catches a flood, the hour catches a steady drip, and the
 * day catches someone who paces themselves all afternoon. Letters are exempt —
 * a private thread with one other player is not a room anyone can be shouted
 * out of.
 */
export const CHAT_LIMITS = {
  BURST: { messages: 3, minutes: 5 },
  HOURLY: { messages: 20, minutes: 60 },
  DAILY: { messages: 50, minutes: 60 * 24 },
};

/**
 * Clan-hall silences a leader may hand out. They stop POSTING, never reading —
 * a member who cannot see the hall cannot follow the war they are fighting in.
 */
export const CLAN_MUTE_DAYS = [1, 3] as const;

/**
 * MEDICINE — the field hospital, and the only research that gives you back
 * something you have already lost.
 *
 * A share of the SELLSWORDS who fall defending you are carried off the field
 * alive instead of buried. It reads as mercy and works as arithmetic: hired
 * blades die before or beside your own (see CASUALTY_SPLIT), so a screen that
 * survives a raid is a screen still standing in front of
 * your regulars during the next one. Medicine does not save a single regular
 * directly — it makes the thing that saves them last longer.
 *
 * WHO IT SAVES. Both your own dead and the hired dead, each from its own
 * budget, and for both armies — see "TWO BUDGETS, AND BOTH ARMIES" below. (It
 * began as sellswords only, and on defence only; neither limit survives.)
 *
 * THE FLOOR MATTERS AS MUCH AS THE RATE. 4% of a small skirmish rounds to
 * nothing, and a research that visibly does nothing in the fights a new player
 * actually has is a research nobody takes. So each level guarantees one head.
 *
 * TWO BUDGETS, AND BOTH ARMIES.
 *
 * The share is worked out for YOUR OWN dead and the HIRED dead separately, each
 * with its own floor. Pooling them was a real fault rather than a rounding one:
 * a screen dying in bulk bought a budget far larger than the regular casualties
 * it was spent on, and since regulars are treated first, a big enough sellsword
 * massacre recovered every single regular who fell. Your own people were being
 * saved by other men dying, which is exactly backwards.
 *
 * And it runs for BOTH sides now, each at its own research level. It used to be
 * the defender's alone — "a hospital, not a baggage train" — but an army that
 * marches carries its surgeons with it, and a field nobody can use on the
 * attack is half a field.
 *
 * One granary feeds both pools, so food is the only thing they compete for, and
 * your own are treated first when it runs short.
 */
export const MEDICINE = {
  /** Share of the fallen recovered per level — 20% at mastery. Applied to
   *  your own dead and the hired dead SEPARATELY, never to the two pooled. */
  RECOVER_PER_LEVEL: 0.04, // frac
  /** …but never fewer than this many heads per level, if that many fell.
   *  Per pool, for the same reason the floor exists at all: a share of a small
   *  skirmish rounds to nothing, and that is as true of five dead regulars as
   *  of five dead sellswords. */
  MIN_PER_LEVEL: 1,
  /** Food per head the surgeons spend. Partial treatment is allowed: a granary
   *  that covers three of five saves three. Food because a hospital runs on
   *  stores and hands, not coin — and because it gives the granary a martial
   *  use beyond not starving. */
  FOOD_PER_RECOVERY: 50,
};

/**
 * DIRECT AID between clanmates — the two rules that stop it being a funnel.
 *
 * The abuse both exist to kill is the same one: a second account founded for no
 * reason but to feed a first. Each closes a different half of it.
 *
 * AID_SCORE_BAND — you may only aid an empire within ±30% of your own ranking
 * score. A freshly-made alt is tiny, so it simply cannot reach the main it was
 * made to serve; and a giant cannot bankroll a minnow into the top ten. This is
 * the load-bearing rule, because it needs no history to work — it bites on the
 * very first gift.
 *
 * AID_LEDGER_MULTIPLE — aid is written to the SAME per-member ledger the clan
 * vault uses, and capped in BOTH directions:
 *
 *     given    ≤ 3 × received      you cannot pour out what you never took in
 *     received ≤ 3 × given         you cannot be propped up beyond your keep
 *
 * The vault's own rule (`WITHDRAW_MULTIPLE`) is the second of those and is
 * unchanged. What is new is the first, which is what an alt violates: it gives
 * and gives and never receives.
 *
 * NOTE the bootstrap this implies. A member who has neither given nor received
 * can do neither by gift — their on-ramp is the vault, where DEPOSITING is
 * deliberately uncapped. Put something in the pool and you have headroom to be
 * helped; draw something out and you have headroom to help. That is a real
 * constraint on a brand-new clan and the number to loosen if it bites too hard.
 */
export let AID_SCORE_BAND = 0.3; // frac — ±30% of your ranking score
export let AID_LEDGER_MULTIPLE = 3; // × — both directions, on the clan ledger

/**
 * The seed the two-way cap needs to be usable at all.
 *
 * Capping BOTH directions on a ledger that starts empty is a deadlock: a member
 * who has neither given nor received may do neither, so no gift can ever be the
 * FIRST transaction in a new clan and a freshly founded banner cannot help its
 * own members. This is headroom on both caps:
 *
 *     given    ≤ 3 × received + seed
 *     received ≤ 3 × given    + seed
 *
 * It is safe against the abuse the caps exist for, because the ±30% score band
 * is the rule actually holding that door: an alt cannot reach its main at ALL,
 * seed or no seed. What the seed can be worth to a funnel is this much, once,
 * per resource, per member — and only between empires already of a size to be
 * helping each other legitimately.
 *
 * Per resource, not in total: gold and grain are different problems.
 */
export let AID_SEED_ALLOWANCE = 10_000; // units per resource, per member

// ─── 13 · VICTORY & RANKING ─────────────────────────────────────────────────

export const HOLD_CLOCKS = {
  CUMULATIVE_HOURS: 72, // at #1, never resets
  STREAK_HOURS: 12, // consecutive at #1, resets when knocked off
};

/**
 * The FLOORS to be eligible for a victory clock — counted in PEOPLE.
 *
 * Every one of your own people counts (victoryHeadcount): civilians of every
 * kind and your own troops, engineers, spies and scouts. Only HIRED hands —
 * mercenary troops, engineers, spies and scouts — are left out: a war chest
 * hires sellswords in an afternoon, and gold should not buy a throne.
 * (The name is kept: ages store their frozen rules under it.)
 */
export const ARMY_FLOORS = {
  INDIVIDUAL: 2400, // people, for a lone empire's clock
  CLAN: 25000, // people summed across the clan's members
};

/**
 * Ranking score weights — MARTIAL STRENGTH AND PEOPLE, nothing else.
 *
 * The ladder publishes ONE number, and many different empires produce the same
 * number. A turtle behind a Citadel and a hammer with a huge field army can
 * rank identically while needing opposite answers — so rank tells you WHETHER
 * a target is worth your turns, and only a scout tells you HOW to attack.
 * That is deliberate: it is what keeps Map Army and Map Attacking Siege
 * worth paying for.
 *
 * COUNTED: troops (regulars AND mercenaries), engineers, defensive counters,
 * walls, spies and scouts (by head), army veterancy, population, research.
 *
 * NOT COUNTED — and this is the load-bearing part:
 *   · OFFENSIVE siege gear. Your siege train is the single most valuable thing
 *     a rival could know about you, so it never appears. Engineers DO count
 *     (they are dual-use — they crew your counters when you are not attacking),
 *     which means the investment shows without the composition showing.
 *   · What the spies and scouts are DOING. They are counted by head — 60 each,
 *     30 for the hired (PER_AGENT, PER_MERC_AGENT) — and nothing more is shown.
 *   · Civilian buildings, housing, and liquid wealth.
 *
 * BALANCE CONDITION: these weights must stay roughly gold-equivalent per point.
 * If any one path buys rank appreciably cheaper than the others, everyone
 * builds that one thing, every empire converges on one shape, and the
 * "many compositions, same score" property — the thing protecting scouting —
 * collapses. The sim checks points-per-gold across every path for outliers.
 */
export const SCORE = {
  PER_CIVILIAN: 20, // pts
  /** Troops and engineers score their COMBAT POWER directly — the same number
   *  the battle engine uses, so there is one source of truth. */
  PER_POWER_POINT: 1, // pts per point of unit power
  /** Sellswords count, at half: they hold a wall and die like anyone else, but
   *  rank is meant to show what you built, not what an afternoon's gold hired. */
  MERC_POWER_FACTOR: 0.5, // ×
  /** The WALL ENGINES — Tower Catapults and Springalds — score their power
   *  times this, and only when engineers man them: 1,000 points apiece at 400
   *  power. Ten times the old figure, set when a Tower Catapult went to
   *  120,000 gold and was still scoring like three footmen. */
  COUNTER_POWER_FACTOR: 2.5, // ×
  /** Hoardings score flat, and only as many as the wall has room for
   *  (WALL_STORES.HOARDINGS_PER_WALL_LEVEL). */
  PER_HOARDING: 200, // pts
  /** Fork Poles and the Wall Stores — Fire Pots, Boiling Oil, Rocks — score by
   *  what they cost: this many points per gold-equivalent (gold + wood + stone
   *  + ore). They used to score nothing, and since they are what a growing
   *  realm actually puts on its wall, the Battlements line sat at zero for
   *  every race and the siege bonuses decided nothing. 0.01 = 1 point per 100. */
  PER_STORE_COST: 0.01, // pts per gold-equivalent
  /** Siege scores ONLY when crewed — forty uncrewed trebuchets are lumber, and
   *  this stops rank-farming by hoarding engines you cannot man. */
  SIEGE_REQUIRES_CREW: true,
  /** Spies and scouts — twice an engineer, and the hired ones half of that.
   *  Spies used to stay off the ladder altogether; they are counted now, as a
   *  headcount only: what they are doing stays dark. */
  PER_AGENT: 60, // pts — your own spies and scouts
  PER_MERC_AGENT: 30, // pts — hired
  /** Engineers score as a corps rather than as fighters (their combat power is
   *  zero by design). This is what keeps a bombardier visible on the ladder
   *  without revealing whether their engines throw stones or pour fire. */
  PER_ENGINEER: 30, // pts — your own
  PER_MERC_ENGINEER: 25, // pts — hired
  PER_RESEARCH_LEVEL: 1000, // pts, ranked fields only
  /**
   * Regulars needed PER WALL LEVEL for the wall to score its full worth; below
   * that it counts pro rata.
   *
   * A Citadel wants 2,000 — near the solo victory floor of 2,400, so the empire
   * claiming the tallest wall on the ladder must have an army to match. The
   * same principle as SIEGE_REQUIRES_CREW: an unmanned wall is masonry, not
   * strength, and without this walls were the cheapest rank in the game to
   * fake. It also closes the gap the coverage rule opened — a wall that can
   * hold off level × 300 attackers is worth nothing with nobody on it.
   */
  WALL_TROOPS_PER_LEVEL: 200, // regulars per wall level
};

/** Walls ranking score (pts) as a curve of x = wall level (× integrity applied
 *  by the engine). Quadratic level² × 800 — a Citadel is worth 100× a
 *  palisade, mirroring how much more it absorbs. Raised tenfold (100 → 1,000)
 *  when a 30-day run showed walls were 2–4% of a top score: a race's walls
 *  bonus could not move it on the ladder; then eased to 800 (8×) so walls
 *  lead a top score without swamping the army and research. */
export const WALLS_SCORE_CURVE: Curve = { kind: "polynomial", coefficients: [0, 0, 800] };

/** Clan score adds building points × integrity. */
export const CLAN_BUILDING_POINTS = {
  storage: 500, // pts × level × integrity
  hall: 2000,
  // Modest on purpose. The Beacon's value is tempo, not prestige — scoring it
  // richly would make it a way to buy ladder position rather than preparation.
  beacon: 750,
  wonder: 10000,
};

// ─── 14 · RACES ─────────────────────────────────────────────────────────────
// Ported from Simon Taylor's 2006 balance workbook (races2.xls "Proposed"),
// with deliberate divergences (see races.ts header). NOT sum-zero; balance is
// judged by equal-cost army power. All values are multipliers (1 = neutral).

export const RACES: Record<Race, RaceModifiers> = {
  human: {
    production: { food: 1.25, wood: 1.25, stone: 1.25, ore: 1.25 },
    attack: 1.0,
    defence: 1.0,
    units: { footman: 1.1, archer: 1.1, cavalry: 1.1 },
    siege: 1.0,
    walls: 1.0,
    spy: 1.25,
    scout: 1.0,
    mercCost: 1.0,
  },
  elf: {
    production: { food: 1.2, wood: 1.6, stone: 0.7, ore: 0.6 },
    attack: 1.0,
    defence: 0.95,
    units: { footman: 0.9, archer: 1.45, cavalry: 1.0 }, // archers +10 pts (1.35 → 1.45)
    siege: 0.9,
    walls: 1.0,
    spy: 1.05,
    scout: 1.0,
    mercCost: 1.0,
  },
  orc: {
    production: { food: 1.4, wood: 0.7, stone: 0.8, ore: 1.4 },
    attack: 1.0,
    defence: 1.0,
    units: { footman: 0.9, archer: 1.05, cavalry: 1.25 },
    siege: 0.8,
    walls: 1.0,
    spy: 0.9,
    scout: 1.0,
    mercCost: 1.0,
  },
  troll: {
    production: { food: 0.7, wood: 0.8, stone: 1.6, ore: 1.1 },
    attack: 1.0,
    defence: 1.05,
    units: { footman: 1.25, archer: 0.8, cavalry: 0.8 },
    siege: 1.4,
    walls: 1.1,
    spy: 0.9,
    scout: 1.0,
    mercCost: 1.0,
  },
  dwarf: {
    production: { food: 0.7, wood: 0.5, stone: 1.4, ore: 1.4 },
    attack: 1.0,
    defence: 1.05,
    units: { footman: 1.3, archer: 0.8, cavalry: 0.8 },
    siege: 1.05,
    walls: 1.25,
    spy: 0.95,
    scout: 1.0,
    mercCost: 1.0,
  },
  gnoll: {
    production: { food: 1.1, wood: 1.3, stone: 0.7, ore: 0.9 },
    attack: 1.0,
    defence: 0.95,
    units: { footman: 1.1, archer: 1.3, cavalry: 1.0 },
    siege: 1.1,
    walls: 1.1,
    spy: 1.2,
    scout: 1.2,
    mercCost: 1.0,
  },
};

// ─── 15 · PREMIUM (gameplay side only — pricing lives in premium.ts) ────────

/** Cap on standing orders — the "once X, do Y" instructions. */
export let STEWARD_QUEUE_CAP = 10;

/**
 * Cap on the BUILD and RESEARCH queues.
 *
 * Deliberately short, and shorter than the standing-order cap. These two
 * queues are now managed where the work is chosen — on the Buildings and
 * Collegium pages — rather than on a separate Steward page, so they are read
 * at a glance beside a tree of forty other things you might do instead. Three
 * is the most that stays glanceable, and it is about as far ahead as a price
 * that rises with every level can honestly be planned anyway.
 */
export let WORK_QUEUE_CAP = 3;

// ─── 16 · THE SPECIALIST TUNING FILES ───────────────────────────────────────
// Battle and espionage grew their own files once they grew their own models.
// Re-exported here so `lib/constants` stays the one import surface for the
// engine, and so the Balance Workbench can enumerate everything from one place.

// ─── LIMITS AND LADDERS THAT USED TO LIVE IN THE CODE ───────────────────────
//
// Moved here on 2026-12-05 (spec/ages.md §10) so that every rule number an age
// might change sits in a balance file. Values are unchanged.

/** The top level of every levelled building that is not tiered, counted or a
 *  storehouse (those have their own caps). The art, the cost bands and the
 *  Engine Yard ladder are all drawn for ten. */
export const MAX_BUILDING_LEVEL = 10;
/** The top level of a tiered trainer: one level per troop tier. */
export const MAX_TIERED_LEVEL = 3;
/** The last level of each cost band but the top one: 1–3 / 4–6 / 7–8 / 9–10. */
export const COST_BAND_TOP_LEVELS = [3, 6, 8];
/** The trainer level a troop tier needs before it can be trained. */
export const TRAINER_LEVEL_FOR_TIER = { light: 1, medium: 2, heavy: 3 };
/** Research may cut the price of regulars this far and no further (frac of
 *  the base price) — a guard, so a mis-set discount can never make troops free. */
export let TROOP_COST_FLOOR = 0.01;
/** The most buildings one `build` command may raise. */
export let BUILD_BATCH_MAX = 50;

/** The Regent's First Charges — what each opening task pays, and the marks two
 *  of them are measured against. */
export const ONBOARDING = {
  /** The farmer levy the counsel suggests, per Grange level. Advice only. */
  SUGGESTED_FARMERS_PER_GRANGE_LEVEL: 20,
  /** "Grow past the village" is done at this many souls. */
  GROW_POPULATION: 200,
  /** "Raise your first soldiers" is done once the army is LARGER than this
   *  (the starting garrison). */
  MUSTER_TROOPS: 20,
  REWARDS: {
    grange: { gold: 500 },
    workers: { food: 600 },
    producers: { gold: 800, wood: 400, stone: 400, ore: 400 },
    collegium: { gold: 1000 },
    grow: { gold: 1000 },
    muster: { gold: 800 },
    walls: { gold: 1200, stone: 500 },
  },
};

/** The public word for an army's size, by the military share of the whole
 *  population. Below WEAK it reads "None"; at HEAVY and over, "Heavy". */
export const STRENGTH_BANDS = { WEAK: 0.05, MODERATE: 0.15, STRONG: 0.3, HEAVY: 0.5 };

/** Clan orders and requests, and the AI rulers who answer them. */
export const CLAN_ORDERS = {
  /** How many AI rulers a human clan may hold. */
  AGENTS_PER_HUMAN_CLAN: 2,
  /** Letters one human may send one AI ruler in a game day. A human must also
   *  wait for the AI ruler's answer before writing again, or for a game day of
   *  silence (a ruler on the rules alone seldom answers). */
  LETTERS_TO_AGENT_PER_DAY: 2,
  /** How long an order stands when no time is given, in game days. */
  ORDER_DEFAULT_DAYS: 1,
  /** The longest an order may stand, in game days. */
  ORDER_MAX_DAYS: 3,
  /** Requests one member may hold open at once. */
  OPEN_ASKS_EACH: 3,
};

/** The Field Manual exam (lib/constants/exam.ts): the score that passes, out
 *  of its fixed number of questions, and the endowment for passing — paid once
 *  per age, never twice. */
export let EXAM_PASS_MARK = 6;
export const EXAM_REWARD = {
  gold: 100_000,
  /** Per resource — food, wood, stone and ore each. */
  resources: 20_000,
};

/** AI rulers (spec/ai_bots.md). How many an age opens with unless the admin
 *  says otherwise, and how fast one may act. */
export const BOT_PLAN = { bots: 100, botClans: 2, botClanSize: 16 };
/** Commands one AI ruler may issue in one window, and the window. */
export const AGENT_RATE = { commands: 240, windowMs: 10 * 60 * 1000 };

export * from "./battleBalance";
export * from "./covertBalance";

// ─── AGES (spec/ages.md) ────────────────────────────────────────────────────
// The single-number rules above are `let`, not `const`, so an age's ruleset can
// set them: an imported binding follows the module's own. Only
// lib/constants/rules.ts calls these. Tables are set in place there and need
// nothing here.

/** Set one of this file's single-number rules. False for a name it does not own. */
export function __setBalanceRule(name: string, value: number): boolean {
  switch (name) {
    case "AID_LEDGER_MULTIPLE": AID_LEDGER_MULTIPLE = value; break;
    case "AID_SCORE_BAND": AID_SCORE_BAND = value; break;
    case "AID_SEED_ALLOWANCE": AID_SEED_ALLOWANCE = value; break;
    case "BATTLE_REPORT_DAYS": BATTLE_REPORT_DAYS = value; break;
    case "BUILD_BATCH_MAX": BUILD_BATCH_MAX = value; break;
    case "CARAVAN_CAPACITY_PER_MARKET_LEVEL": CARAVAN_CAPACITY_PER_MARKET_LEVEL = value; break;
    case "CARAVAN_DELIVERY_MIN_TURNS": CARAVAN_DELIVERY_MIN_TURNS = value; break;
    case "CLAN_BUILDING_HEALTH_MULTIPLE": CLAN_BUILDING_HEALTH_MULTIPLE = value; break;
    case "CLAN_FOUNDING_GOLD": CLAN_FOUNDING_GOLD = value; break;
    case "CLAN_PINS": CLAN_PINS = value; break;
    case "CLAN_REPAIR_COST_FACTOR": CLAN_REPAIR_COST_FACTOR = value; break;
    case "CLAN_REPORTS_KEPT": CLAN_REPORTS_KEPT = value; break;
    case "CLAN_REVENGES_PER_BOMBARD": CLAN_REVENGES_PER_BOMBARD = value; break;
    case "DEFAULT_TAX_RATE": DEFAULT_TAX_RATE = value; break;
    case "EFFECT_PER_LEVEL": EFFECT_PER_LEVEL = value; break;
    case "EXAM_PASS_MARK": EXAM_PASS_MARK = value; break;
    case "FOOD_UPKEEP_PER_PERSON": FOOD_UPKEEP_PER_PERSON = value; break;
    case "GOLD_COST_SHARE": GOLD_COST_SHARE = value; break;
    case "GOLD_PER_CIVILIAN_AT_FULL_TAX": GOLD_PER_CIVILIAN_AT_FULL_TAX = value; break;
    case "HOUSING_PER_HEARTHSTEAD": HOUSING_PER_HEARTHSTEAD = value; break;
    case "MARKET_FEE": MARKET_FEE = value; break;
    case "MARKET_PRICE_MAX": MARKET_PRICE_MAX = value; break;
    case "MARKET_PRICE_MIN": MARKET_PRICE_MIN = value; break;
    case "MARKET_RECALL_LOSS": MARKET_RECALL_LOSS = value; break;
    case "MERC_PRICE_MULTIPLE": MERC_PRICE_MULTIPLE = value; break;
    case "MERC_UPKEEP_GOLD_PER_TURN": MERC_UPKEEP_GOLD_PER_TURN = value; break;
    case "NEWCOMER_SHIELD_HOURS": NEWCOMER_SHIELD_HOURS = value; break;
    case "RESEARCH_SWITCH_LOSS": RESEARCH_SWITCH_LOSS = value; break;
    case "STEWARD_QUEUE_CAP": STEWARD_QUEUE_CAP = value; break;
    case "TROOPS_PER_MUSTER_HALL": TROOPS_PER_MUSTER_HALL = value; break;
    case "TROOP_COST_FLOOR": TROOP_COST_FLOOR = value; break;
    case "VACATION_DAYS_PER_ERA": VACATION_DAYS_PER_ERA = value; break;
    case "VACATION_PRODUCTION_FACTOR": VACATION_PRODUCTION_FACTOR = value; break;
    case "VACATION_REATTACK_COOLDOWN_HOURS": VACATION_REATTACK_COOLDOWN_HOURS = value; break;
    case "VACATION_RESEARCH_FACTOR": VACATION_RESEARCH_FACTOR = value; break;
    case "VACATION_RETURN_SHIELD_HOURS": VACATION_RETURN_SHIELD_HOURS = value; break;
    case "VACATION_RETURN_SHIELD_MIN_HOURS": VACATION_RETURN_SHIELD_MIN_HOURS = value; break;
    case "VACATION_TAX_FACTOR": VACATION_TAX_FACTOR = value; break;
    case "WALL_REPAIR_COST_FACTOR": WALL_REPAIR_COST_FACTOR = value; break;
    case "WARWORKS_BONUS_PER_LEVEL": WARWORKS_BONUS_PER_LEVEL = value; break;
    case "WITHDRAW_MULTIPLE": WITHDRAW_MULTIPLE = value; break;
    case "WONDER_CLOCK_MIN_HEALTH": WONDER_CLOCK_MIN_HEALTH = value; break;
    case "WONDER_DISCOUNT_PER_LEVEL": WONDER_DISCOUNT_PER_LEVEL = value; break;
    case "WONDER_RESEARCH_DISCOUNT_PER_LEVEL": WONDER_RESEARCH_DISCOUNT_PER_LEVEL = value; break;
    case "WORKER_FOOD_PER_TURN": WORKER_FOOD_PER_TURN = value; break;
    case "WORK_QUEUE_CAP": WORK_QUEUE_CAP = value; break;
    default:
      return false;
  }
  return true;
}

/** Recompute the values this file derives from its rules. */
export function __deriveBalance(): void {
  ATTACK_HISTORY_TICKS = ATTACK_HISTORY_HOURS * TICKS_PER_HOUR;
  VACATION_REATTACK_COOLDOWN_TICKS = VACATION_REATTACK_COOLDOWN_HOURS * TICKS_PER_HOUR;
  VACATION_RETURN_SHIELD_MIN_TICKS = VACATION_RETURN_SHIELD_MIN_HOURS * TICKS_PER_HOUR;
  VACATION_RETURN_SHIELD_TICKS = VACATION_RETURN_SHIELD_HOURS * TICKS_PER_HOUR;
  VACATION_TICKS_PER_ERA = VACATION_DAYS_PER_ERA * TURNS_PER_DAY;
}
