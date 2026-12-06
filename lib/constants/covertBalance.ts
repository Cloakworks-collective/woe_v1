
/** Effect text in SCOUT_ORDERS is computed, so it states the numbers in force. */
const times = (x: number) => `${Math.round(x * 100) / 100}×`;
// ═══════════════════════════════════════════════════════════════════════════
// THE COVERT BALANCE FILE — spies, scouts, and the shadow war.
//
// TWO ARMS, ONE BUDGET
//   · SCOUTS read a rival from outside the walls. They are never caught. At
//     home they are the realm's WATCH: the only thing that makes it harder to
//     scout, and harder and bloodier to spy on.
//   · SPIES go over the wall to burn, steal and break. They can be caught, and
//     one caught spy names you.
//
// Both draw from ONE pool of spy turns, and both work the same way: the ruler
// picks a mission, how many to send and how many turns to give them.
//
//     how many are NEEDED   comes from the size of the realm and its watch;
//     the TURNS each costs  come from the mission's level;
//     falling short         costs scouts their certainty and spies their lives.
//
// One mission per level of the house that sends it: the Ranger's Lodge for
// scouts, the Shadow Guild for spies. The rules live in lib/engine/scouting.ts
// and lib/engine/spying.ts.
// ═══════════════════════════════════════════════════════════════════════════

// ─── 1 · THE SPY TURN ECONOMY ───────────────────────────────────────────────
// A second, scarcer clock than the army's, spent by scouts and spies alike.

/** How long a filed scout or spy report is kept, in days — for the ruler who
 *  sent the mission and for the one it was sent against. */
export let COVERT_LOG_DAYS = 3;

export const SPY_TURNS = {
  /** Half the action-turn rate: 144/day against the army's 288. */
  PER_GAME_TURN: 1,
  START: 100,
  /** About a day and a half of banking. */
  CAP: 200,
};

// ─── 2 · THE MISSIONS ───────────────────────────────────────────────────────

/**
 * Twenty missions, ten for each arm, one per level of its house. `level` is
 * the house level that unlocks the mission, and the multiplier on what each
 * agent costs in turns (SCOUTING.TURNS_PER_LEVEL, SPYING.TURNS_PER_LEVEL).
 */
export const COVERT_OPS = {
  // ── SCOUT operations — never caught, and the target is told nothing ───────
  survey_resources: { arm: "scout", level: 1, name: "Survey Resources", desc: "Food, wood, stone and ore, and how much of each sits outside the storehouses" },
  survey_gold: { arm: "scout", level: 2, name: "Survey Gold", desc: "Gold in hand and in the vault, and how much a raid could reach" },
  map_buildings: { arm: "scout", level: 3, name: "Map Civilian Buildings", desc: "The level of every civilian building, and how many Hearthsteads stand" },
  map_population: { arm: "scout", level: 4, name: "Map Civilian Population", desc: "How many people they have and what work each is put to" },
  map_army: { arm: "scout", level: 5, name: "Map Army", desc: "Troops by arm and tier, sellswords, stamina, and the scouts on watch" },
  map_veterancy: { arm: "scout", level: 6, name: "Map Veterancy", desc: "How seasoned their battle line and their engineers are" },
  map_research: { arm: "scout", level: 7, name: "Map Research", desc: "Every research field and the level they hold" },
  map_siege: { arm: "scout", level: 8, name: "Map Attacking Siege", desc: "Their offensive engines and the engineers who crew them" },
  map_defences: { arm: "scout", level: 9, name: "Map Defences", desc: "Wall level and health, and everything on their Battlements" },
  map_orders: { arm: "scout", level: 10, name: "Map Standing Orders", desc: "All eleven standing orders: four for when they attack, seven for when they are attacked" },

  // ── SPY operations — over the wall; a caught spy names you ────────────────
  torch_stores: { arm: "spy", level: 1, name: "Torch the Stores", desc: "Burn their food, wood, stone and ore" },
  steal_resources: { arm: "spy", level: 2, name: "Steal the Stores", desc: "Carry their goods home. Less than fire destroys, but it is yours" },
  steal_gold: { arm: "spy", level: 3, name: "Steal Gold", desc: "Carry off their gold" },
  sabotage_walls: { arm: "spy", level: 4, name: "Undermine the Walls", desc: "Weaken the wall, never below half its health" },
  sabotage_siege: { arm: "spy", level: 5, name: "Sabotage the Siege Train", desc: "Wreck the engines they attack with, the lightest first" },
  sabotage_battlements: { arm: "spy", level: 6, name: "Sabotage the Battlements", desc: "Wreck the Springalds, Tower Catapults and Hoardings on their wall" },
  incite_unrest: { arm: "spy", level: 7, name: "Incite Unrest", desc: "Agitators in the streets: taxes and production fall and no settlers come" },
  sow_doubt: { arm: "spy", level: 8, name: "Sow Research Doubt", desc: "Whisperers among the scholars: research slows to a crawl" },
  assassinate_scouts: { arm: "spy", level: 9, name: "Assassinate the Scouts", desc: "Kill their scouts, which thins their watch against everything" },
  steal_research: { arm: "spy", level: 10, name: "Steal the Learning", desc: "Copy one research level you lack. They keep theirs" },
} as const;

export type CovertOpId = keyof typeof COVERT_OPS;

// ─── 3 · SCOUTING ───────────────────────────────────────────────────────────

/**
 * SCOUTING — one rule for every mission.
 *
 *     scouts needed = SCOUTS_AT_MOST × population ÷ (population + POP_HALF)
 *                     × their watch            (1 to 2)
 *                     − LODGE_RELIEF per level of your Lodge
 *                     − up to EXTRA_TURNS_RELIEF for turns above the minimum
 *     minimum turns = scouts sent × TURNS_PER_LEVEL × mission level
 *                     − RESEARCH_RELIEF per level of your Pathfinding
 *     reliability   = scouts sent ÷ scouts needed, ± SWING
 *
 * The size of the realm sets the scouts, the level of the mission sets
 * the turns each scout costs, and how much of the need you sent sets how far
 * the report can be trusted. Scouts needed climbs fast for small realms and
 * flattens for large ones; it never passes SCOUTS_AT_MOST before their watch.
 *
 * The player chooses scouts AND turns. Offer fewer turns than the minimum and
 * the scouts refuse to go. Offer more and the surplus stands in for scouts.
 * A report below MIN_RELIABILITY is no report. Refusal and failure cost the
 * same: WASTED. Nobody is ever caught.
 */
export const SCOUTING = {
  /** Turns past this multiple of the minimum buy nothing, and are not taken. */
  TURNS_CAP_MULTIPLE: 2,
  /** The scoutmaster's verdict on a report, by its reliability (frac). Below
   *  ROUGH it reads "poor". */
  TRUST_BANDS: { SURE: 1, GOOD: 0.85, ROUGH: 0.7 },
  /** The most scouts any realm needs, before their watch. */
  SCOUTS_AT_MOST: 25,
  /** The population at which half of that is needed. */
  POP_HALF: 1500,
  /** No realm is read by fewer than this. */
  SCOUTS_AT_LEAST: 2,
  /** Turns each scout costs, per mission level (1 to 10). */
  TURNS_PER_LEVEL: 0.25,
  /** Your Pathfinding takes this off the turns, per level. */
  RESEARCH_RELIEF: 0.08, // frac/level
  /** Your Ranger's Lodge takes this off the scouts needed, per level. */
  LODGE_RELIEF: 0.04, // frac/level
  /** Lodge levels that count, for relief and for watch: all ten. */
  LODGE_LEVELS_COUNTED: 10,
  /** Turns at DOUBLE the minimum cut the scouts needed by this much; turns in
   *  between cut in proportion, and turns beyond double are not taken. */
  EXTRA_TURNS_RELIEF: 0.4, // frac
  /** THEIR watch multiplies the scouts you need. Three parts, added to 1. */
  WATCH: {
    /** The most their scouts can add, approached as scouts ÷ (scouts + HALF). */
    SCOUTS_MAX: 0.5,
    SCOUTS_HALF: 50,
    /** Per level of their Ranger's Lodge (LODGE_LEVELS_COUNTED of them). */
    PER_LODGE_LEVEL: 0.025,
    /** Per level of their Pathfinding. */
    PER_RESEARCH_LEVEL: 0.05,
  },
  /** Luck: reliability moves up to this many points either way. */
  SWING: 0.05,
  /** Below this the scouts bring back nothing worth filing. */
  MIN_RELIABILITY: 0.6,
  /** What a refusal or a failed mission costs: this many turns or this share
   *  of the turns offered, whichever is more. */
  WASTED: { TURNS: 5, SHARE: 0.5 },
};

// ─── 4 · SPYING ─────────────────────────────────────────────────────────────

/** One of YOUR OWN spies is worth this many hired ones, at the wall and at the
 *  work. A party fills from the hired first, so your own go only when you send
 *  more than you have hired — which is also when they start to be at risk. */
export let REGULAR_SPY_POWER = 2;

/**
 * SPYING — one rule for every mission.
 *
 *     spies needed  = the realm's size (as for scouts) × their watch (1 to 5)
 *     minimum turns = spies sent × TURNS_PER_LEVEL × mission level
 *     power         = hired + REGULAR_SPY_POWER × your own, × patience
 *     strength      = power ÷ spies needed
 *
 *     share caught  = DEATHS.PER_LEVEL × level + DEATHS.SHORTFALL × (1 − strength)
 *                     ÷ Tradecraft, × patience, × war, × a hunting watch
 *     work done     = what one spy does (WORK, by Guild level) × Tradecraft
 *                     × power × strength (at most 1)
 *
 * There is no number that MUST be sent. A thin party does a small share of its
 * work and loses most of its people; a fat one does all of its work for the
 * mission's base share caught. Turns are the brake on size: every spy costs
 * turns, and three times the minimum buys a raid in which nobody is caught.
 */
export const SPYING = {
  /** Turns each spy costs, per mission level: double a scout's. */
  TURNS_PER_LEVEL: 0.5,
  /** A refusal costs this many turns or this share of the offer, whichever is
   *  more. They refuse for too few turns, or when more than DEATHS.REFUSE_ABOVE
   *  of them would be caught. */
  WASTED: { TURNS: 10, SHARE: 0.5 },
  /**
   * PATIENCE — turns above the minimum. Each extra multiple of the minimum adds
   * POWER to the party and takes DEATHS off the share caught, up to
   * MAX_MULTIPLE, beyond which turns are not taken. At three times the
   * minimum: twice the power, and nobody caught.
   */
  PATIENCE: { POWER: 0.5, DEATHS: 0.5, MAX_MULTIPLE: 3 },
  /** Tradecraft adds this to what a spy does, per level, and divides the share
   *  caught by the same factor: level 5 doubles the work and halves the dead. */
  TRADECRAFT_PER_LEVEL: 0.2,
  DEATHS: {
    /** The share caught at full strength, per mission level. Sending more
     *  than is needed never takes it lower. */
    PER_LEVEL: 0.02,
    /** Added for a party at no strength at all; in proportion in between. */
    SHORTFALL: 0.8,
    /** They will not go if more than this share would be caught. */
    REFUSE_ABOVE: 0.5,
    /** While a hired spy is in the party, a caught spy is hired this often;
     *  otherwise one of your own. */
    HIRED_SHARE: 0.9,
    /** In a clan war spies are caught this much more often. */
    WAR: 1.5,
  },
  /**
   * THEIR WATCH multiplies the spies you need, from 1 to MAX. The scouts' part
   * approaches SCOUTS_MAX as scouts ÷ (scouts + SCOUTS_HALF); the scouts'
   * standing order (SCOUT_ORDERS) multiplies it by FOCUS on the missions it
   * names and by OFF_FOCUS on the rest. A watch set to hunt catches HUNT times
   * as many spies on every mission.
   */
  WATCH: {
    SCOUTS_MAX: 1.75,
    SCOUTS_HALF: 200,
    FOCUS: 2,
    OFF_FOCUS: 0.8,
    HUNT: 2,
    PER_LODGE_LEVEL: 0.025,
    PER_RESEARCH_LEVEL: 0.05,
    MAX: 5,
  },
  /**
   * WHAT ONE SPY DOES at full strength, before Tradecraft.
   *
   * Goods and gold climb steeply with the Guild: FLOOR + STEEP × level². The
   * rest climb in a straight line from half of TOP at level 0 to TOP at level
   * 10 (LINE_START).
   */
  LINE_START: 0.5,
  WORK: {
    torch_stores: { floor: 1250, steep: 62.5 }, // goods burned
    steal_resources: { floor: 750, steep: 37.5 }, // goods carried off
    steal_gold: { floor: 2500, steep: 125 }, // gold carried off
    sabotage_walls: { top: 500 }, // wall health
    sabotage_siege: { top: 100 }, // engine health
    sabotage_battlements: { top: 80 }, // engine health: a fifth harder to reach
    incite_unrest: { top: 1 }, // hours
    sow_doubt: { top: 1 }, // hours
    assassinate_scouts: { spiesEach: 3 }, // spies per scout killed, at Guild 10 with full Tradecraft
    steal_research: { top: 0.05 }, // chance of one level
  },
  /** Goods and gold inside a storehouse or the vault take this many times the
   *  spies that goods outside do, and are touched only once nothing is left
   *  outside. */
  BANKED_SPIES: 3,
  /** Spies cannot bring a wall below this share of its health. */
  WALL_FLOOR: 0.5,
  /** A clan war multiplies wall and engine damage by this, and nothing else. */
  WAR_DAMAGE: 2,
  /** The most Unrest or Doubt that can be outstanding. */
  LINGER_HOURS_MAX: 24,
  /** The most of their scouts one assassination can kill. */
  ASSASSINATE_MAX: 0.5,
  /** Stolen research may be at most this share of all the levels you hold. */
  STOLEN_RESEARCH_MAX: 0.1,
};

/**
 * THE SCOUTS' STANDING ORDER — what the watch guards hardest. A focus counts
 * the scouts SPYING.WATCH.FOCUS times over against the missions it names and
 * SPYING.WATCH.OFF_FOCUS against every other. Hunting names no mission: it
 * catches more spies on all of them.
 */
export const SCOUT_ORDERS = {
  balanced: { name: "Balanced", does: "An even watch over everything.", guards: [] },
  stores: { name: "The stores", get does() { return `${times(SPYING.WATCH.FOCUS)} the watch on goods and gold, a little less on everything else.`; }, guards: ["torch_stores", "steal_resources", "steal_gold"] },
  works: { name: "The works", get does() { return `${times(SPYING.WATCH.FOCUS)} the watch on the wall, the siege train and the Battlements, a little less on everything else.`; }, guards: ["sabotage_walls", "sabotage_siege", "sabotage_battlements"] },
  people: { name: "The people", get does() { return `${times(SPYING.WATCH.FOCUS)} the watch against unrest and against spies sent to kill your scouts, a little less on everything else.`; }, guards: ["incite_unrest", "assassinate_scouts"] },
  research: { name: "The research", get does() { return `${times(SPYING.WATCH.FOCUS)} the watch on the Collegium, a little less on everything else.`; }, guards: ["sow_doubt", "steal_research"] },
  hunt: { name: "Hunt spies", get does() { return `${times(SPYING.WATCH.HUNT)} as many spies are caught on any mission. The watch itself is a little thinner everywhere.`; }, guards: [] },
} as const satisfies Record<string, { name: string; readonly does: string; guards: readonly CovertOpId[] }>;
export type ScoutOrder = keyof typeof SCOUT_ORDERS;

/** Incite Unrest — while it runs, taxes and production fall and no settlers
 *  come. How long it runs is the spies' work (SPYING.WORK). */
export const UNREST = { TAX_PENALTY: 0.25, PRODUCTION_PENALTY: 0.25 };

/** Sow Research Doubt — while it runs, research is cut by this much. */
export const RESEARCH_DOUBT = { RESEARCH_PENALTY: 0.5 };

// ─── 5 · RECRUITMENT CAPS ───────────────────────────────────────────────────

/**
 * HOW MANY OF YOUR OWN PEOPLE MAY BE SOMETHING OTHER THAN A SOLDIER OR A FARMER.
 *
 * Measured against TOTAL POPULATION — civilians and regular military together,
 * sellswords never, because they are on your payroll rather than in your realm.
 * Six hundred rangers therefore means a realm of twelve thousand souls, which is
 * a genuinely enormous one, and a realm that large deserves to be near
 * untouchable.
 *
 * THESE BOUND YOUR OWN, NOT YOUR HIRED. Sellsword knives, rangers and engine
 * crews sit on top under the ordinary hire ratio, which is itself measured
 * against the regulars of that arm — so hiring extends a shadow service you
 * have already built and can never replace one you have not.
 *
 * Both used to be written and never enforced: `covertCap` was exported,
 * documented in two places, and called by nothing, so spies and scouts have
 * been uncapped since the day they existed.
 */
export const COVERT_CAPS = {
  /** Each arm may not exceed this share of your people… */
  PER_ARM: 0.05, // frac of population
  /** …and together they may not exceed this. */
  COMBINED: 0.1, // frac of population
};

/**
 * Engine crews of your own: one for every TWENTY regulars in your battle line —
 * a thousand footmen, archers and cavalry will carry fifty engineers.
 *
 * Tied to the army, not the realm. Against population a ruler with a small host
 * and a large town could field a siege park out of all proportion to the army
 * that was supposed to be marching with it — and with the bolt-throwers able to
 * outkill a host, that was a way to fight a war with almost no soldiers.
 * Sellswords do not count toward it; hired crews sit on top, at the usual hire
 * ratio against these.
 */
export let ENGINEER_CAP = 0.05; // engineers per regular footman, archer or horseman

/**
 * ENGINES YOU CANNOT CREW ARE ENGINES YOU MAY NOT KEEP.
 *
 * You may hold this multiple of what your engineers can actually man, counted
 * SEPARATELY for the offensive train and the defensive battery — the two are
 * built and crewed apart, and pooling the allowance would let a besieger stable
 * his surplus in the counter-yard.
 *
 * Without it siege gear is a bank. Engines are bought with resources and sold
 * on the black market, so a realm at a punishing tax rate could pour income
 * into trebuchets it never intended to crew and break them out again later — a
 * treasury that neither the tax man nor a raider can reach. The cap says the
 * yard is for engines you mean to use, and leaves a spare's worth of slack for
 * repairs and losses.
 */
export let SIEGE_STOCK_RATIO = 2; // × what your crews can man

// ─── AGES (spec/ages.md) ────────────────────────────────────────────────────
// The single-number rules above are `let`, not `const`, so an age's ruleset can
// set them: an imported binding follows the module's own. Only
// lib/constants/rules.ts calls these. Tables are set in place there and need
// nothing here.

/** Set one of this file's single-number rules. False for a name it does not own. */
export function __setCovertRule(name: string, value: number): boolean {
  switch (name) {
    case "COVERT_LOG_DAYS": COVERT_LOG_DAYS = value; break;
    case "ENGINEER_CAP": ENGINEER_CAP = value; break;
    case "REGULAR_SPY_POWER": REGULAR_SPY_POWER = value; break;
    case "SIEGE_STOCK_RATIO": SIEGE_STOCK_RATIO = value; break;
    default:
      return false;
  }
  return true;
}

/** Recompute the values this file derives from its rules. */
export function __deriveCovert(): void {
  // nothing derived here
}
