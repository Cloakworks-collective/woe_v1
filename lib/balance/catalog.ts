// The Balance Catalog — one description of every tunable, driving BOTH the
// public Codex (read-only) and the admin Workbench (editable). Client-safe:
// imports only pure data from lib/constants (no server/fs). Values here are the
// COMPILED defaults; the workbench overlays local edits on top for preview.
//
// Everything carries a plain-language `desc` so a reader who has never seen the
// engine can tell what a knob does, and is filed under a top-level `category`
// (via its `group`) so the pages can split into digestible tabs.

import { evalCurve, type Curve } from "@/lib/constants/curves";
import * as C from "@/lib/constants";
import { rebuiltOnRules } from "../constants/rules";

// ── Categories (the page tabs) ───────────────────────────────────────────────

export interface Category {
  key: string;
  label: string;
  icon: string;
  blurb: string;
  groups: string[]; // which domain groups fall under this tab
}

export const CATEGORIES: Category[] = [
  {
    key: "growth",
    label: "Growth & People",
    icon: "🌱",
    blurb:
      "How your population swells. Settlers arrive each day based on how built-up your realm is, then housing and wall damage decide how many actually stay.",
    groups: ["Growth"],
  },
  {
    key: "economy",
    label: "Economy & Trade",
    icon: "⚖️",
    blurb:
      "Where gold, wood, stone and ore come from and where they go — worker output, building costs, what the taxman takes, the Bazaar, and hired blades.",
    groups: ["Economy", "Market", "Mercenaries"],
  },
  {
    key: "research",
    label: "Research",
    icon: "📚",
    blurb:
      "The price of knowledge. Research is global and progressive: every completed study costs more than the last, so the order you learn things in is the strategy.",
    groups: ["Research"],
  },
  {
    key: "military",
    label: "War & Army",
    icon: "⚔️",
    blurb:
      "Everything that decides a battle — unit stats and tiers, training costs, walls, the lethality maths, experience, loot, siege engines and their counters.",
    groups: ["Units", "War", "Combat", "Siege", "Action turns"],
  },
  {
    key: "covert",
    label: "Spies & Scouts",
    icon: "🗝",
    blurb:
      "The shadow war. Scouts read a rival and are never caught; at home they are the watch, which makes a realm harder to scout and makes enemy spies need bigger parties and lose more people. Spies burn, steal and break, and one caught spy names the sender. Both are ordered the same way (a mission, how many, how many turns) and both spend from one pool of spy turns.",
    groups: ["Covert"],
  },
  {
    key: "endgame",
    label: "Victory & Rank",
    icon: "👑",
    blurb:
      "How the age is won and how the ladder is scored — the crown-hold clocks, population floors, ranking weights, and the clan war rules.",
    groups: ["Victory", "Ranking", "Clans"],
  },
  {
    key: "world",
    label: "World & Races",
    icon: "🌍",
    blurb:
      "The frame the whole game runs in — turn length and pacing — and the six races' production and combat modifiers.",
    groups: ["Races", "Time & pacing"],
  },
];

const categoryOf = (group: string): string | undefined =>
  CATEGORIES.find((c) => c.groups.includes(group))?.key;

// ── Curves ──────────────────────────────────────────────────────────────────

export interface CurveMeta {
  key: string; // export name in balance.ts
  label: string;
  yUnit: string; // what the output means
  xLabel: string; // what x means
  xMin: number;
  xMax: number;
  xStep: number;
  group: string;
  desc: string; // plain-language: what this governs, and what moving it does
  note?: string;
}

export const CURVES: CurveMeta[] = rebuiltOnRules(() => ([
  {
    key: "BUILDING_HP_CURVE",
    label: "Building health",
    yUnit: "health",
    xLabel: "building level",
    xMin: 1,
    xMax: 12,
    xStep: 1,
    group: "Siege",
    desc: "How much bombardment a town building absorbs before its integrity drops, by level. A taller building is a tougher one, so shelling a developed realm costs more volleys than shelling a young one. Exactly a tenth of a wall at the same level.",
    note: "Levelled buildings only. The Hearthstead and Muster Hall are COUNTED rather than levelled, so they are priced per instance instead — see their own health scalars.",
  },
  {
    key: "RESEARCH_OUTPUT_CURVE",
    label: "Scholar output",
    yUnit: "research points / scholar / turn (at 0% tax)",
    xLabel: "Collegium level",
    xMin: 1,
    xMax: 10,
    xStep: 1,
    group: "Research",
    desc: "What one scholar produces per turn at each Collegium level. Read it against the research COST curve: prices climb exponentially, so this line does not decide how fast you research so much as how far up that price an age can climb before a single level takes longer than the age has left.",
  },
  {
    key: "PRODUCER_COST_CURVE",
    label: "Producer cost multiplier",
    yUnit: "× base cost",
    xLabel: "target level",
    xMin: 1,
    xMax: 10,
    xStep: 1,
    group: "Economy",
    desc: "The Grange, Sawyer's Mill, Mason's Quarry and Deepvein Mine. Worker output is LINEAR, so each level adds the same amount while this multiplies — which means the rate has to stay gentle enough that the top of the ladder is still payable by an empire that actually exists.",
  },
  {
    key: "STORAGE_COST_CURVE",
    label: "Storehouse cost multiplier",
    yUnit: "× base cost",
    xLabel: "target level",
    xMin: 1,
    xMax: 12,
    xStep: 1,
    group: "Economy",
    desc: "The five storehouses, which climb two rungs further than anything else. Judge it against the shelter curve: cost rising faster than capacity is what stops maxing your vaults being a formality, and rising much faster is what makes the last levels cost more than they protect.",
  },
  {
    key: "MARKET_COST_CURVE",
    label: "Market Square cost multiplier",
    yUnit: "× base cost",
    xLabel: "target level",
    xMin: 1,
    xMax: 10,
    xStep: 1,
    group: "Market",
    desc: "The only building whose return ACCELERATES — each level raises caravan capacity AND cuts the road time, and throughput is their product. That is why it can carry the steepest rate of the four support buildings and still leave its last level the best-value rung on the ladder.",
  },
  {
    key: "COLLEGIUM_COST_CURVE",
    label: "Collegium cost multiplier",
    yUnit: "× base cost",
    xLabel: "target level",
    xMin: 1,
    xMax: 10,
    xStep: 1,
    group: "Research",
    desc: "Gentler than the Market Square's, deliberately: the Collegium's return is FLAT at a fixed number of points per level, and those points are spent against a research price that climbs exponentially. Its late levels fight an exponential from both sides.",
  },
  {
    key: "GUILD_COST_CURVE",
    label: "Shadow Guild cost multiplier",
    yUnit: "× base cost",
    xLabel: "target level",
    xMin: 1,
    xMax: 10,
    xStep: 1,
    group: "Covert",
    desc: "Spying is a campaign you choose to run, so it costs more than watching — dearer than the Ranger's Lodge on both the base and this rate. The return is a flat percentage per level, which is why the rate stays soft even so.",
  },
  {
    key: "LODGE_COST_CURVE",
    label: "Ranger's Lodge cost multiplier",
    yUnit: "× base cost",
    xLabel: "target level",
    xMin: 1,
    xMax: 10,
    xStep: 1,
    group: "Covert",
    desc: "The gentlest ladder in the game, on purpose. Scouts are the ONLY defence against spies as well as the whole intelligence arm, so these are levels a ruler cannot opt out of — and defence a newcomer cannot afford is defence that does not exist.",
  },
  {
    key: "FOUNDRY_COST_CURVE",
    label: "Engine Yard cost multiplier",
    yUnit: "× base cost",
    xLabel: "target level",
    xMin: 1,
    xMax: 10,
    xStep: 1,
    group: "Siege",
    desc: "The softest ladder in the game, off the dearest entry. What the Engine Yard sells is PERMISSION — each level unlocks an engine or the answer to one — and permission belongs at the bottom, where it decides whether an empire fights sieges at all. A gentle rate keeps offence and defence both reachable; an empire that can afford Trebuchets but not Tower Catapults is a bad trade for everyone.",
  },
  {
    key: "WARWORKS_COST_CURVE",
    label: "Forge & Armoury cost multiplier",
    yUnit: "× base cost",
    xLabel: "target level",
    xMin: 1,
    xMax: 10,
    xStep: 1,
    group: "War",
    desc: "The two war-works share this. Each level adds a flat percentage to what every regular deals (Forge) or endures (Armoury), so the rate is kept soft — a steep tail would price the last levels out of anyone not already winning.",
  },
  {
    key: "WALLS_COST_CURVE",
    label: "Wall cost multiplier",
    yUnit: "× base cost",
    xLabel: "target level",
    xMin: 1,
    xMax: 10,
    xStep: 1,
    group: "War",
    desc: "The dearest ladder in the game, and deliberately FLAT in shape — one rate at every rung, so no single level is a cliff you can only stop at. An earlier version pivoted and steepened partway up and made levels 7–9 a wall no plan could smooth.",
  },
  {
    key: "GOLD_SHELTER_CURVE",
    label: "Counting House shelter",
    yUnit: "gold protected",
    xLabel: "Counting House level",
    xMin: 1,
    xMax: 12,
    xStep: 1,
    group: "Economy",
    desc: "Gold safe from a castle assault. Starts higher than the goods stores because gold is the abundant resource — a vault sized like a granary would leave every treasury permanently overflowing. Anything above the line is loose and lootable.",
  },
  {
    key: "BUILDING_COST_CURVE",
    label: "Building cost multiplier",
    yUnit: "× base cost",
    xLabel: "target level",
    xMin: 1,
    xMax: 10,
    xStep: 1,
    group: "Economy",
    desc: "The price of the NEXT level of a building, as a multiple of that building's base cost. Level 1 is 1×; each level scales the multiplier up, so raising anything from 8→9 costs far more than 1→2. Steepen this to slow the whole game; flatten it to let empires tower quickly.",
  },
  {
    key: "RESEARCH_COST_CURVE",
    label: "Research cost",
    yUnit: "research points",
    xLabel: "your Nth research overall",
    xMin: 1,
    xMax: 20,
    xStep: 1,
    group: "Research",
    desc: "What your Nth completed research costs — counted across ALL fields, not per field. Your first study is cheap and your twelfth is dear no matter which you pick, so this curve is really a budget on how many things you can ever learn in an age.",
  },
  {
    key: "WORKER_OUTPUT_CURVE",
    label: "Worker output",
    yUnit: "units / worker / turn (at 0% tax)",
    xLabel: "building level",
    xMin: 1,
    xMax: 10,
    xStep: 1,
    group: "Economy",
    desc: "What ONE worker makes per turn at each level of their production building. Workers are unlimited, so a building's output is this times the hands you assign. Scholars are on their own curve (Scholar output). Nothing you own costs gold to keep, so what this line pays for is what you build and raise.",
  },
  {
    key: "CARAVAN_DELIVERY_CURVE",
    label: "Caravan delivery time",
    yUnit: "turns to reach the Bazaar",
    xLabel: "Market Square level",
    xMin: 1,
    xMax: 10,
    xStep: 1,
    group: "Market",
    desc: `How long a caravan spends on the road before its goods hit the Bazaar, by Market Square level. A level-1 market is a slow country road (${C.caravanDeliveryTurnsAt(1)} turns); a maxed one takes ${C.caravanDeliveryTurnsAt(10)}. This is the reward for investing in your market — faster trades mean you catch price swings others miss.`,
    note: `Engine floors delivery at ${C.CARAVAN_DELIVERY_MIN_TURNS} turns.`,
  },
  {
    key: "WALL_HP_CURVE",
    label: "Wall health",
    yUnit: "health",
    xLabel: "wall level",
    xMin: 0,
    xMax: 10,
    xStep: 1,
    group: "War",
    desc: `How much punishment a wall absorbs before it is rubble, by level: ${evalCurve(C.WALL_HP_CURVE, 1).toLocaleString("en-US")} for a Timber Palisade, ${evalCurve(C.WALL_HP_CURVE, 10).toLocaleString("en-US")} for the Citadel. This is all a wall level buys in battle — the defence edge is the same at every level (see Wall defence edge). Damage stays until it is repaired. Raise this and sieges run longer; lower it and walls fall faster.`,
  },
  {
    key: "WALLS_SCORE_CURVE",
    label: "Walls ranking score",
    yUnit: "score points",
    xLabel: "wall level",
    xMin: 0,
    xMax: 10,
    xStep: 1,
    group: "Ranking",
    desc: "Ladder points awarded for the height of your walls. It grows with the SQUARE of the level, so the last few levels are worth wildly more than the first — a deliberate nudge to reward heavy fortification on the rankings.",
  },
  {
    key: "STORAGE_SHELTER_CURVE",
    label: "Storage shelter",
    yUnit: "protected capacity",
    xLabel: "store level",
    xMin: 1,
    xMax: 10,
    xStep: 1,
    group: "Economy",
    desc: "How much of each resource is shielded from looters, by storehouse level. Anything you hold ABOVE this line is exposed when you're raided, so this is your safe-to-hoard ceiling — bank or spend the rest before a raid lands.",
  },
]));

const CURVE_VALUES: Record<string, Curve> = rebuiltOnRules(() => ({
  BUILDING_COST_CURVE: C.BUILDING_COST_CURVE,
  RESEARCH_COST_CURVE: C.RESEARCH_COST_CURVE,
  WORKER_OUTPUT_CURVE: C.WORKER_OUTPUT_CURVE,
  CARAVAN_DELIVERY_CURVE: C.CARAVAN_DELIVERY_CURVE,
  WALL_HP_CURVE: C.WALL_HP_CURVE,
  BUILDING_HP_CURVE: C.BUILDING_HP_CURVE,
  WALLS_SCORE_CURVE: C.WALLS_SCORE_CURVE,
  STORAGE_SHELTER_CURVE: C.STORAGE_SHELTER_CURVE,
}));

export const defaultCurve = (key: string): Curve => CURVE_VALUES[key];

/** Even samples of a curve across its domain — powers the "at a glance" tables. */
export function sampleCurve(curve: Curve, meta: CurveMeta, n = 5): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < n; i++) {
    const x = meta.xMin + ((meta.xMax - meta.xMin) * i) / (n - 1);
    let y: number;
    try {
      y = evalCurve(curve, x);
    } catch {
      y = NaN;
    }
    out.push({ x, y });
  }
  return out;
}

// ── Scalars (the one-off numbers) ────────────────────────────────────────────

export interface ScalarMeta {
  key: string;
  label: string;
  unit: string;
  group: string;
  value: number;
  desc: string;
  /** Editor hints. */
  min?: number;
  max?: number;
  step?: number;
  pct?: boolean; // render/edit as a percentage
}

export const SCALARS: ScalarMeta[] = rebuiltOnRules(() => ([
  // Time & pacing
  { key: "TURN_MINUTES", label: "Turn length", unit: "minutes", group: "Time & pacing", value: C.TURN_MINUTES, min: 1, max: 60, step: 1, desc: "Real minutes between ticks. Every resource gain, upkeep charge and action-turn refill happens once per tick, so this sets the whole game's heartbeat." },
  { key: "TURNS_PER_DAY", label: "Turns per day", unit: "turns", group: "Time & pacing", value: C.TURNS_PER_DAY, min: 1, step: 1, desc: "How many ticks make one in-game day. Daily events (population growth, the tax reset) fire on this boundary." },
  { key: "NEWCOMER_SHIELD_HOURS", label: "Newcomer shield", unit: "hours", group: "Time & pacing", value: C.NEWCOMER_SHIELD_HOURS, min: 0, step: 1, desc: "How long a freshly-founded empire is protected from attack after joining, so latecomers aren't farmed the moment they arrive." },
  // Economy
  { key: "GOLD_PER_CIVILIAN_AT_FULL_TAX", label: "Gold per civilian at 100% tax", unit: "gold / turn", group: "Economy", value: C.GOLD_PER_CIVILIAN_AT_FULL_TAX, min: 0, step: 5, desc: "Gold each civilian yields per turn if you tax at the maximum. Your actual take scales with your chosen tax rate — higher tax means more gold now and less from every worker." },
  { key: "DEFAULT_TAX_RATE", label: "Default tax rate", unit: "%", group: "Economy", value: C.DEFAULT_TAX_RATE, min: 0, max: 1, step: 0.05, pct: true, desc: "The tax rate a new empire starts on before the ruler adjusts it." },
  { key: "FOOD_UPKEEP_PER_PERSON", label: "Food upkeep", unit: "food / person / turn", group: "Economy", value: C.FOOD_UPKEEP_PER_PERSON, min: 0, step: 0.05, desc: "Food eaten per head each turn — civilians and troops alike. Run out and starvation begins, so farms must keep pace with population." },
  { key: "GOLD_COST_SHARE", label: "Building gold share", unit: "×", group: "Economy", value: C.GOLD_COST_SHARE, min: 0, max: 2, step: 0.05, pct: true, desc: "How much gold a building costs relative to its material cost. At 0.5, gold is half the stone/wood bill — a second currency check on top of raw resources." },
  // Mercenaries
  // Priced per ARM, each exactly MERC_PRICE_MULTIPLE × the arm's raised gold
  // cost (mercenaryPricing.test.ts pins that). A single flat price used to sit
  // here and quoted a footman's fee for a horseman.
  { key: "MERC_PRICE_MULTIPLE", label: "Sellsword price multiple", unit: "× raised cost", group: "Mercenaries", value: C.MERC_PRICE_MULTIPLE, min: 1, step: 0.5, desc: "What hiring costs against raising, in gold. Every arm's sellsword price is this multiple of what the same soldier costs to train — so repricing a troop should reprice its mercenary too. Sellswords bring no population and no training time; this is where that convenience is paid for." },
  { key: "MERC_PRICE_FOOTMAN", label: "Sellsword price — footman (light)", unit: "gold", group: "Mercenaries", value: C.MERC_PRICE_BY_ARM.footman, min: 0, step: 50, desc: "Up-front gold for one light hired footman. Sellswords need no training time and no population — instant strength you buy outright, at a premium. There is no wage." },
  { key: "MERC_PRICE_ARCHER", label: "Sellsword price — archer (light)", unit: "gold", group: "Mercenaries", value: C.MERC_PRICE_BY_ARM.archer, min: 0, step: 50, desc: "Up-front gold for one light hired archer." },
  { key: "MERC_PRICE_CAVALRY", label: "Sellsword price — cavalry (light)", unit: "gold", group: "Mercenaries", value: C.MERC_PRICE_BY_ARM.cavalry, min: 0, step: 50, desc: "Up-front gold for one light hired horseman — dearer than the foot arms, as raised cavalry is." },
  { key: "MERC_PRICE_ENGINEER", label: "Sellsword price — engineer", unit: "gold", group: "Mercenaries", value: C.MERC_PRICE_BY_ARM.engineer, min: 0, step: 50, desc: "Hired engine crews. Untiered — they come as they come." },
  { key: "MERC_PRICE_SPY", label: "Sellsword price — spy", unit: "gold", group: "Mercenaries", value: C.MERC_PRICE_BY_ARM.spy, min: 0, step: 50, desc: "Hired knives, capped at three for every seven of your own spies and taken first when a mission is intercepted." },
  { key: "MERC_PRICE_SCOUT", label: "Sellsword price — scout", unit: "gold", group: "Mercenaries", value: C.MERC_PRICE_BY_ARM.scout, min: 0, step: 50, desc: "Hired rangers. They stand the same watch as your own against incoming spies." },
  { key: "MERC_UPKEEP_GOLD_PER_TURN", label: "Mercenary upkeep (retired)", unit: "gold / turn", group: "Mercenaries", value: C.MERC_UPKEEP_GOLD_PER_TURN, min: 0, step: 1, desc: "RETIRED — held at 0 and no longer read by the tick. Sellswords are bought outright with a one-time price; what limits them is the cap tying their number to the regulars of the same arm, not a wage." },
  // Market
  { key: "CARAVAN_CAPACITY_PER_MARKET_LEVEL", label: "Caravan capacity / market level", unit: "units", group: "Market", value: C.CARAVAN_CAPACITY_PER_MARKET_LEVEL, min: 0, step: 100, desc: "How many goods one caravan can carry per Market Square level — so a taller market ships bigger loads AND (see the delivery curve) ships them faster." },
  { key: "MARKET_FEE", label: "Market sale fee (burned)", unit: "%", group: "Market", value: C.MARKET_FEE, min: 0, max: 1, step: 0.01, pct: true, desc: "Cut skimmed off every completed sale and removed from the economy — a gold sink that stops endless trading from inflating the realm." },
  { key: "MARKET_PRICE_MIN", label: "Min ask price", unit: "gold / unit", group: "Market", value: C.MARKET_PRICE_MIN, min: 1, step: 1, desc: "Floor on the price you may list goods at, so the market can't be crashed to nothing. Keep it ABOVE the Black Market's sell price, or the fence undercuts every caravan." },
  { key: "MARKET_PRICE_MAX", label: "Max ask price", unit: "gold / unit", group: "Market", value: C.MARKET_PRICE_MAX, min: 1, step: 1, desc: "Ceiling on the price you may list goods at, capping speculation. Keep it BELOW the Black Market's buy price, or nobody would ever buy from a player." },
  { key: "MARKET_RECALL_LOSS", label: "Caravan recall loss", unit: "%", group: "Market", value: C.MARKET_RECALL_LOSS, min: 0, max: 1, step: 0.05, pct: true, desc: "Share of a recalled caravan's remaining load lost on the road home. At 0 the Bazaar becomes a raid-proof warehouse you can empty the moment an attack is inbound — the penalty is what makes posting goods a real commitment." },
  // The Black Market (the fence) — a SYSTEM counterparty, instant and unlimited.
  // The two prices must straddle the Bazaar's band: sell < MIN < MAX < buy. That
  // spread is what stops a round trip through the fence from ever turning a
  // profit, so it can't be farmed for free gold or free resources.
  { key: "BLACK_MARKET_SELL_PRICE", label: "Fence pays (sell)", unit: "gold / unit", group: "Market", value: C.BLACK_MARKET.SELL_PRICE, min: 0, step: 1, desc: "Gold per unit the Black Market pays for resources, instantly. The hard FLOOR under every resource — goods are never worthless, but this should stay well below the Bazaar's min ask so players prefer each other." },
  { key: "BLACK_MARKET_BUY_PRICE", label: "Fence charges (buy)", unit: "gold / unit", group: "Market", value: C.BLACK_MARKET.BUY_PRICE, min: 1, step: 1, desc: "Gold per unit the Black Market charges for resources, instantly and without limit. The hard CEILING on prices — gold can always buy bread, but above the Bazaar's max ask so it's the deal of last resort." },
  // Research
  { key: "WARWORKS_BONUS_PER_LEVEL", label: "Forge / Armoury bonus per level", unit: "%", group: "War", value: C.WARWORKS_BONUS_PER_LEVEL, min: 0, max: 1, step: 0.01, pct: true, desc: "What each level of the Forge adds to every regular's attack, and each level of the Armoury to their defence. Reaches half a maxed Art of War or Shieldcraft at level 10, so the buildings support the research rather than replacing it. Sellswords draw on both, exactly as your own troops do." },

  { key: "KINGS_ROADS_TROOP_COST", label: "King's Roads — troop cost cut / level", unit: "%", group: "Research", value: C.KINGS_ROADS.TROOP_COST_PER_LEVEL, min: 0, max: 1, step: 0.01, pct: true, desc: "How much cheaper metalled roads make raising a regular, per research level. A faster muster is a cheaper one — levies reach the drill yard without being fed for a week on the way." },
  { key: "KINGS_ROADS_DELIVERY", label: "King's Roads — road time cut / level", unit: "%", group: "Market", value: C.KINGS_ROADS.DELIVERY_PER_LEVEL, min: 0, max: 1, step: 0.01, pct: true, desc: "How much this research shortens a caravan's road, per level. Compounds with the Market Square's own curve, and the result is always rounded UP to a whole turn — a caravan arrives in 18 turns, never 18.45." },
  { key: "CHARTER_FEE_PER_LEVEL", label: "Merchants' Charter — fee cut / level", unit: "points of fee", group: "Market", value: C.MERCHANTS_CHARTER.FEE_PER_LEVEL, min: 0, max: 1, step: 0.01, pct: true, desc: "How many percentage points this research takes off the Bazaar's cut, per level. Set so mastery reaches exactly zero — the headline of the field is that trade becomes free." },
  { key: "CHARTER_CAPACITY_PER_LEVEL", label: "Merchants' Charter — capacity / level", unit: "%", group: "Market", value: C.MERCHANTS_CHARTER.CAPACITY_PER_LEVEL, min: 0, max: 1, step: 0.01, pct: true, desc: "Extra load every caravan carries, per research level." },
  { key: "CHARTER_RECALL_PER_LEVEL", label: "Merchants' Charter — recall relief / level", unit: "points of loss", group: "Market", value: C.MERCHANTS_CHARTER.RECALL_LOSS_PER_LEVEL, min: 0, max: 1, step: 0.01, pct: true, desc: "How many percentage points this research takes off what a recalled caravan forfeits. Deliberately does NOT reach zero — turning a caravan around must never become a free undo, or the Bazaar is a raid-proof warehouse again." },
  { key: "SCHOLARSHIP_OUTPUT", label: "Scholarship — scholar output / level", unit: "%", group: "Research", value: C.SCHOLARSHIP.OUTPUT_PER_LEVEL, min: 0, max: 1, step: 0.05, pct: true, desc: "What each level adds to every scholar. Reads as the headline of the field and is nearly decorative: research prices climb faster than any flat multiplier can chase, so doubling output buys back fewer levels than the five it cost." },
  { key: "SCHOLARSHIP_SWITCH", label: "Scholarship — switch relief / level", unit: "points of loss", group: "Research", value: C.SCHOLARSHIP.SWITCH_LOSS_PER_LEVEL, min: 0, max: 1, step: 0.01, pct: true, desc: "How many percentage points this research takes off the penalty for re-pointing your scholars. The REAL product of the field: at mastery you may change your mind for nothing, which with sixteen fields competing for a few dozen slots is worth more than speed." },

  { key: "MAX_FIELD_LEVEL", label: "Max research level / field", unit: "levels", group: "Research", value: C.MAX_FIELD_LEVEL, min: 1, step: 1, desc: "How high a single research field can be taken before it's maxed." },
  { key: "EFFECT_PER_LEVEL", label: "Research effect / level", unit: "%", group: "Research", value: C.EFFECT_PER_LEVEL, min: 0, max: 1, step: 0.05, pct: true, desc: `The bonus each research level grants in most fields (e.g. +production, +combat). Linear: +${Math.round(C.EFFECT_PER_LEVEL * 100)}% a level, +${Math.round(C.EFFECT_PER_LEVEL * C.MAX_FIELD_LEVEL * 100)}% at level ${C.MAX_FIELD_LEVEL}. A few fields carry their own rate.` },
  { key: "RESEARCH_SWITCH_LOSS", label: "Research switch loss", unit: "% of progress", group: "Research", value: C.RESEARCH_SWITCH_LOSS, min: 0, max: 1, step: 0.05, pct: true, desc: "Progress forfeited if you abandon a study mid-way to chase another — the cost of indecision." },
  // Combat
  { key: "MERC_SHARE", label: "Sellswords' share of a shared rank", unit: "%", group: "Combat", value: C.CASUALTY_SPLIT.MERC_SHARE, min: 0, max: 1, step: 0.05, pct: true, desc: "Where hired blades and your own people stand in the SAME rank, how much of what lands there the hired take. Ranks die cheapest first and completely, so sellswords in a cheaper rank shield everything above them whatever this is; this only decides the split inside a rank they share with your regulars." },
  { key: "HEARTHSWORN_RESOLVE", label: "Hearthsworn resolve", unit: "× damage to kill a regular", group: "Combat", value: C.HEARTHSWORN.RESOLVE, min: 1, step: 0.25, desc: "How much more killing one of your own takes than a sellsword of the same arm and rank. Your people fight beside their neighbours and in front of their own roofs, and a man who goes down is dragged back behind the shields; a hired blade who falls is stepped over. Read only when deaths are counted — it changes how many regulars die, not who wins, who yields or how fast anyone tires. 1 makes them no different." },
  { key: "MATCHUP_ARCHERS_ON_WALL", label: "Archers on a wall", unit: "%", group: "Combat", value: C.MATCHUP.ARCHERS_ON_WALL, min: 0, max: 2, step: 0.05, pct: true, desc: "Extra damage a garrison's archers deal to everyone, shooting down from a standing wall in a castle attack or a revenge. Scales with the wall's integrity — none from rubble — and adds to their bonus against footmen and cavalry." },
  { key: "MATCHUP_ARCHERS_VS_FOOTMEN", label: "Archers against footmen", unit: "%", group: "Combat", value: C.MATCHUP.ARCHERS_VS_FOOTMEN, min: 0, max: 2, step: 0.05, pct: true, desc: "Extra damage on the part of a volley that lands on footmen, in every battle." },
  { key: "MATCHUP_ARCHERS_VS_CAVALRY", label: "Archers against cavalry", unit: "%", group: "Combat", value: C.MATCHUP.ARCHERS_VS_CAVALRY, min: 0, max: 2, step: 0.05, pct: true, desc: "Extra damage on the part of a volley that lands on cavalry, in every battle." },
  { key: "MATCHUP_FOOTMEN_VS_ARCHERS", label: "Footmen among the archers", unit: "%", group: "Combat", value: C.MATCHUP.FOOTMEN_VS_ARCHERS, min: 0, max: 2, step: 0.05, pct: true, desc: "Extra damage footmen deal to archers once they reach them — round the line, or over its dead." },
  { key: "MATCHUP_CAVALRY_VS_ARCHERS", label: "Cavalry among the archers", unit: "%", group: "Combat", value: C.MATCHUP.CAVALRY_VS_ARCHERS, min: 0, max: 2, step: 0.05, pct: true, desc: "Extra damage cavalry deal to archers once they reach them. The best reason to keep a line in front of your bows." },
  { key: "MATCHUP_FOOTMEN_VS_CAVALRY_AT_WALLS", label: "Footmen against cavalry at a castle", unit: "%", group: "Combat", value: C.MATCHUP.FOOTMEN_VS_CAVALRY_AT_WALLS, min: 0, max: 2, step: 0.05, pct: true, desc: "Extra damage footmen deal to cavalry in a castle attack, a revenge and the sortie out of one. Horse are little use among walls and ditches." },
  { key: "MATCHUP_CAVALRY_VS_FOOTMEN_IN_OPEN", label: "Cavalry against footmen in the open", unit: "%", group: "Combat", value: C.MATCHUP.CAVALRY_VS_FOOTMEN_IN_OPEN, min: 0, max: 2, step: 0.05, pct: true, desc: "Extra damage cavalry deal to footmen in a raid and in a sortie — open ground, where a charge has room." },
  { key: "MATCHUP_CAVALRY_VS_CREWS", label: "Sallying cavalry at the siege park", unit: "%", group: "Combat", value: C.MATCHUP.CAVALRY_VS_CREWS, min: 0, max: 2, step: 0.05, pct: true, desc: "Extra damage a sortie's cavalry deal to engineers and engines once they are in among them." },
  { key: "MATCHUP_FOOTMEN_VS_CREWS", label: "Sallying footmen at the siege park", unit: "%", group: "Combat", value: C.MATCHUP.FOOTMEN_VS_CREWS, min: 0, max: 2, step: 0.05, pct: true, desc: "Extra damage a sortie's footmen deal to engineers and engines once they are in among them." },
  { key: "PEACE_MERCY", label: "Mercy in peace", unit: "% fewer dead", group: "Combat", value: C.PEACE_MERCY.FEWER_DEATHS, min: 0, max: 0.9, step: 0.05, pct: true, desc: "Outside a declared clan war, how many fewer die of the same blow — hired, raised and crews alike. Read only when deaths are counted, so it changes how many die and nothing about who wins, who yields or how fast anyone tires. With a war's doubled damage on the other side, it is what makes a war so much bloodier than a raid." },
  { key: "MERCY_FLOOR", label: "Surrender below (peace)", unit: "stamina", group: "Combat", value: C.STAMINA.MERCY_FLOOR, min: 0, max: 100, step: 5, desc: "A defender below this stamina lays down arms to any attack but a revenge: the stores are taken, the regulars are spared. Higher means a grind ends sooner and costs the defender fewer of their own people." },
  { key: "MERCY_FLOOR_WAR", label: "Surrender below (clan war)", unit: "stamina", group: "Combat", value: C.STAMINA.MERCY_FLOOR_WAR, min: 0, max: 100, step: 5, desc: "The same floor between clans at declared war. Lower than in peace: both sides chose this fight, and they hold out longer before yielding." },
  { key: "COMBAT_TEMPO", label: "Strike bite", unit: "% of power per exchange", group: "Combat", value: C.COMBAT_TEMPO, min: 0.01, max: 1, step: 0.01, pct: true, desc: "THE combat dial. A battle is one exchange down the order of battle, and this is how much of an arm's power lands in it. Raise it and every strike kills more, so a war is decided in a handful of attacks; lower it and war becomes a long grind of many strikes. Touches troops only — never rams or trebuchets against masonry." },
  { key: "LUCK_SWING", label: "Battle luck swing", unit: "± %", group: "Combat", value: C.LUCK_SWING, min: 0, max: 1, step: 0.01, pct: true, desc: "Random ± applied to each side's strength per battle, so an even matchup isn't a foregone conclusion. Higher means more upsets." },
  { key: "BOMBARD_INTENSITY", label: "Bombardment weight", unit: "\u00d7 volleys", group: "Combat", value: C.BOMBARD_INTENSITY, min: 1, step: 1, desc: "How heavily one bombardment lands, in volleys\u2019 worth of stone. Bombard is a single exchange like every other attack; this is the multiplier that makes a barrage a barrage." },
  { key: "REVENGE_WINDOW_HOURS", label: "Revenge window", unit: "hours", group: "Combat", value: C.REVENGE_WINDOW_HOURS, min: 0, step: 1, desc: "How long after being attacked you may strike back with revenge bonuses — the clock on getting even." },
  { key: "WALL_REPAIR_COST_FACTOR", label: "Wall repair cost factor", unit: "× damage", group: "Combat", value: C.WALL_REPAIR_COST_FACTOR, min: 0, max: 1, step: 0.05, pct: true, desc: "Cost to mend walls, as a fraction of the resources they represent per point of damage — cheaper to repair than to rebuild from scratch." },
  { key: "BUILDING_INTEGRITY_FLOOR", label: "Bombard integrity floor", unit: "%", group: "Combat", value: C.BUILDING_INTEGRITY_FLOOR, min: 0, max: 1, step: 0.05, pct: true, desc: "How far bombardment can knock a building's integrity down — it can be crippled but never smashed below this floor, however long the shelling goes on." },
  // Growth-adjacent
  { key: "HOUSING_PER_HEARTHSTEAD", label: "Beds per Hearthstead", unit: "beds", group: "Growth", value: C.HOUSING_PER_HEARTHSTEAD, min: 1, step: 1, desc: "Civilians housed per Hearthstead. Population can only grow into available beds — build ahead of the growth curve or newcomers are turned away." },
  { key: "TROOPS_PER_MUSTER_HALL", label: "Beds per Muster Hall", unit: "troops", group: "Growth", value: C.TROOPS_PER_MUSTER_HALL, min: 1, step: 1, desc: "Soldiers quartered per Muster Hall. Your army can't exceed its barracks, so muster capacity gates military size." },
  // Action turns
  { key: "ATTACK_COST", label: "Attack cost", unit: "action turns", group: "Action turns", value: C.ACTION_TURNS.ATTACK_COST, min: 0, step: 1, desc: "Action turns spent to launch one attack. Action turns are the rate-limit on aggression — you can't march endlessly." },
  { key: "CLAN_BOMBARD_COST", label: "Clan bombard cost", unit: "action turns", group: "Action turns", value: C.ACTION_TURNS.CLAN_BOMBARD_COST, min: 0, step: 1, desc: "Action turns spent on one bombardment of an enemy clan's work." },
  // The covert clock (SPY_TURNS) is tuned under Covert, not here. ONE SLIDER
  // PER CONSTANT: two entries reading the same constant means an edit on one
  // tab is silently contradicted by the other, and the emitted diff carries
  // two names for one number. Guarded by catalog.test.ts.
  { key: "TURNS_PER_GAME_TURN", label: "Action turns regained / turn", unit: "action turns", group: "Action turns", value: C.ACTION_TURNS.PER_GAME_TURN, min: 0, step: 1, desc: "Action turns you recover each tick — the refill rate that decides how often you can act. Its covert counterpart, spy turns at half this rate, is tuned under Covert." },
  { key: "TURNS_CAP", label: "Action turn cap", unit: "action turns", group: "Action turns", value: C.ACTION_TURNS.CAP, min: 1, step: 10, desc: "Maximum action turns you can bank, so stepping away doesn't let them pile up without limit." },
  // ── Siege (the rework) ──────────────────────────────────────────────
  { key: "TREBUCHET_POWER", label: "Trebuchet power", unit: "pwr", group: "Siege", value: C.SIEGE_GEAR.trebuchets.power, min: 1, step: 25, desc: "The stone-thrower every siege turns on — the only engine that reaches walls, buildings and the Battlements alike. Raise it and every wall in the world falls faster." },
  { key: "TREBUCHET_HEALTH", label: "Trebuchet health", unit: "health", group: "Siege", value: C.SIEGE_GEAR.trebuchets.health, min: 1, step: 50, desc: "How much counter-battery fire an engine absorbs before it is wreckage. Half the reason a bombard is a grind rather than a single volley." },
  { key: "COUNTER_ENGINE_HEALTH", label: "Tower Catapult health", unit: "health", group: "Siege", value: C.SIEGE_COUNTERS.counter_engine.health, min: 1, step: 50, desc: `Lighter than a trebuchet — ${C.SIEGE_COUNTERS.counter_engine.health.toLocaleString("en-US")} against ${C.SIEGE_GEAR.trebuchets.health.toLocaleString("en-US")}. Tower Catapults win the duel by shooting first and by their emplacement edge, not by being harder to break.` },
  { key: "TREB_VS_WALL", label: "Trebuchet accuracy vs walls", unit: "%", group: "Siege", value: C.EFFECTIVENESS.trebuchets.walls, min: 0, max: 1, step: 0.05, pct: true, desc: "How much of a trebuchet's power finds masonry. Low on purpose — trebuchets are inaccurate, and that inaccuracy is precisely what makes the battering ram (100%) the wall-breaker and leaves room for Siegecraft's accuracy half to matter." },
  { key: "SIEGE_DESTROYED_BELOW", label: "Engine wreck threshold", unit: "%", group: "Siege", value: C.SIEGE_DESTROYED_BELOW, min: 0, max: 1, step: 0.05, pct: true, desc: "An engine battered below this share of its health is destroyed outright rather than repairable. Everything above it is worn but mendable." },
  { key: "SIEGE_REPAIR_COST_FACTOR", label: "Engine repair cost", unit: "× build cost", group: "Siege", value: C.SIEGE_REPAIR_COST_FACTOR, min: 0, max: 1, step: 0.05, desc: "Mending an engine against building one anew. At a third, rebuilding costs three times repairing — which is what makes an online defender who mends between volleys genuinely hard to grind down." },
  { key: "SIEGE_SALVAGE_VALUE", label: "Engine resale", unit: "% of cost", group: "Siege", value: C.SIEGE_SALVAGE_VALUE, min: 0, max: 1, step: 0.05, pct: true, desc: "What selling an engine back returns. Only engines in full repair can be sold. The pressure valve when the treasury runs dry mid-campaign." },
  { key: "ENGINEER_RISK_TRIGGER", label: "Crews at risk once engines lose", unit: "% of their health", group: "Siege", value: C.ENGINEER_RISK.TRIGGER, min: 0, max: 1, step: 0.05, pct: true, desc: "How much of one kind of crewed engine's health a battle must take before any of its crews die. Below this, a scratch kills nobody." },
  { key: "ENGINEER_RISK_COVER", label: "Troops needed per engineer", unit: "troops", group: "Siege", value: C.ENGINEER_RISK.COVER, min: 0, step: 1, desc: "An army must number this many troops for every engineer (hired and raised alike) or its crews are uncovered — and die at several times the rate." },
  { key: "ENGINEER_RISK_UNCOVERED", label: "Uncovered crews die at", unit: "× the chance", group: "Siege", value: C.ENGINEER_RISK.UNCOVERED, min: 1, step: 0.5, desc: "How much higher the share of crews killed is when there is no army to speak of around them." },
  { key: "WALL_EDGE_BASE", label: "Wall defence edge", unit: "%", group: "Siege", value: C.WALL_EDGE.BASE, min: 0, max: 2, step: 0.05, pct: true, desc: "What ANY standing wall gives its defenders. Flat by design — a wall is a wall. Wall LEVEL buys health, not a bigger bonus." },
  { key: "TROOPS_PER_TOWER", label: "Troops per siege tower", unit: "troops", group: "Siege", value: C.WALL_EDGE.TROOPS_PER_TOWER, min: 1, step: 10, desc: "A siege tower puts this many men on the parapet in formation, against a ladder's thirty and a grapple's ten. Whoever is carried over fights with no wall bonus against them." },
  { key: "REVENGE_BLOODLUST", label: "Revenge bloodlust", unit: "%", group: "Siege", value: C.REVENGE_BLOODLUST, min: 0, max: 2, step: 0.05, pct: true, desc: "Extra damage an AVENGING host deals, additive into the bonus pool. The only damage bonus in the game bought with nothing — no research, no building, no gold: you earn it by being hit. It matters more than it sounds, because a revenge cannot be answered with a yield and takes no loot, so this is the dial that decides whether the payment in dead regulars is ever actually collected." },
  { key: "YIELD_WALL_SHARE", label: "Wall counted toward surrender", unit: "% of the wall edge", group: "Siege", value: C.YIELD.WALL_SHARE, min: 0, max: 1, step: 0.05, pct: true, desc: "How much of the wall's defence edge counts when a garrison weighs whether to lay down arms. The wall protects in full in any fight that happens; this only decides whether it also makes a beaten garrison stand and fight. At 100% they hold out behind stone and lose regulars in battles they would have declined in the open; at 0% they decide exactly as they would on a raid." },
  { key: "SORTIE_TRIGGER_RATIO", label: "Sortie opens the gates at", unit: "× the screen", group: "Siege", value: C.SORTIE.TRIGGER_RATIO, min: 1, step: 0.1, desc: "How far the defender's footmen and cavalry must outweigh the attacker's screen before the gates open at all. Clearing this only buys the CHANCE to fight: the screen still has to be beaten in the open before anything reaches the engines." },
  { key: "SORTIE_MIN_STAMINA", label: "Garrison sallies only above", unit: "stamina", group: "Siege", value: C.SORTIE.MIN_STAMINA, min: 0, max: 100, step: 5, desc: "A garrison below this will not open its gates — tired men hold the wall and wait. Sits far above the mercy floor (40) on purpose: between the two a defender is well enough to FIGHT but not well enough to SALLY, which makes the sortie a first answer rather than a last one. A garrison being ground down stops riding out long before it stops resisting." },
  { key: "SORTIE_MIN_SCREEN", label: "…and only with a screen of", unit: "% of the hire cap", group: "Siege", value: C.SORTIE.MIN_SCREEN, min: 0, max: 1, step: 0.05, pct: true, desc: "Hired footmen and cavalry the garrison must still have, against what the cap allows, before it will ride out. Sellswords absorb the merc share of every blow aimed at their rank, so charging without them means paying for the charge in your own population. Archer and engineer sellswords are not counted — they stay behind the wall and cannot cushion a charge they are nowhere near." },
  { key: "LINE_HOLD_FOOTMEN", label: "Footmen hold", unit: "enemy footmen each", group: "Combat", value: C.LINE_HOLD.FOOTMEN, min: 0, step: 0.5, desc: "How many of the enemy's footmen ONE of yours occupies — in a raid, a castle attack, a revenge and a sortie alike. Counted in men, not power. The enemy foot it cannot occupy walk past the line into your cavalry, then your archers." },
  { key: "LINE_HOLD_CAVALRY", label: "Cavalry hold", unit: "enemy riders each", group: "Combat", value: C.LINE_HOLD.CAVALRY, min: 0, step: 0.5, desc: "How many enemy riders ONE of your horsemen occupies. Counted in men, not power, and an arm's total is rounded up to a whole man. The rest of the charge rides round into your footmen, then your archers — so a token cavalry arm no longer soaks up a whole charge." },
  { key: "LINE_HOLD_FOOTMEN_VS_CAVALRY", label: "Footmen hold riders", unit: "riders each", group: "Combat", value: C.LINE_HOLD.FOOTMEN_VS_CAVALRY, min: 0, step: 0.5, desc: "Of the riders that get round your horse, how many ONE footman holds. The rest of the charge reaches your archers — or, in a sortie, the siege engines. Lower than the footmen-on-footmen hold on purpose: a shield wall stops what walks into it, and horse do not have to." },
  { key: "LINE_HOLD_CAVALRY_VS_FOOTMEN", label: "Cavalry hold footmen", unit: "footmen each", group: "Combat", value: C.LINE_HOLD.CAVALRY_VS_FOOTMEN, min: 0, step: 0.5, desc: "Of the enemy footmen that get past your own foot, how many ONE horseman holds. The rest of their line reaches your archers — or, in a sortie, the siege engines." },
  { key: "SORTIE_SURPRISE", label: "Sally surprise", unit: "%", group: "Siege", value: C.SORTIE.SURPRISE, min: 0, max: 3, step: 0.1, pct: true, desc: "How much harder everything the sallying cavalry and footmen land is — on the siege line and at the rear alike. The garrison chooses its moment, and the gates open on a besieger who was watching the wall. It belongs to the army riding out and nobody else." },
  { key: "SORTIE_ENGINE_WRECK", label: "Sally against engines", unit: "×", group: "Siege", value: C.SORTIE.ENGINE_WRECK, min: 1, step: 1, desc: "What a breakthrough is worth against the engines themselves. A blow sized to kill a man is nothing to a trebuchet's frame, so without this a sally barely scratches a siege park. The only number that says how good soldiers are at smashing machines." },
  { key: "SORTIE_ENGINE_SHARE", label: "Breakthrough aimed at the engines", unit: "%", group: "Siege", value: C.SORTIE.ENGINE_SHARE, min: 0, max: 1, step: 0.05, pct: true, desc: "Of what a breakthrough lands, the share that goes into the siege park rather than the archers and engineers defending it. Riders come for the engines — but they have to go through people to reach them, and what they spend on people is not spent on trebuchets." },
  // The two COUNTED structures are priced per instance, since level() on them
  // returns HOW MANY you own — squaring a count would read a 240-hall barracks
  // as fifty-seven Citadels. See COUNTED_HP_PER_UNIT.
  { key: "HEARTHSTEAD_HP_PER_UNIT", label: "Hearthstead health (each)", unit: "health / cottage", group: "Siege", value: C.COUNTED_HP_PER_UNIT.hearthstead, min: 0, step: 250, desc: "Punishment one peasant cottage absorbs, multiplied by how many you own. Shelling housing evicts nobody — it destroys CAPACITY, so a battered town keeps every peasant it has but takes no new settlers until the roofs are mended." },
  { key: "MUSTER_HALL_HP_PER_UNIT", label: "Muster Hall health (each)", unit: "health / hall", group: "Siege", value: C.COUNTED_HP_PER_UNIT.muster_hall, min: 0, step: 250, desc: "Punishment one barracks absorbs, multiplied by how many you own — twice a cottage, being built to house soldiers and their kit. Damage costs bunks, not troops: the garrison stands, but no fresh muster is possible until repairs are done." },
  { key: "RAM_CREW_SIZE", label: "Ram crew", unit: "troops per ram", group: "Siege", value: C.RAM_CREW.TROOPS_PER_RAM, min: 1, step: 5, desc: "Hands needed to push one ram. They are NOT in the battle line until the wall is breached, and boiling oil can scald them where they stand." },
  // ── The mercenary cascade ───────────────────────────────────────────
  { key: "MEDICINE_RECOVER_PER_LEVEL", label: "Medicine — recovered per level", unit: "% of the fallen", group: "Mercenaries", value: C.MEDICINE.RECOVER_PER_LEVEL, min: 0, max: 1, step: 0.01, pct: true, desc: "Share of the critically wounded the field hospital pulls off alive, per research level. BOTH armies at their own level, attacking or defending, and your own dead and the hired counted as SEPARATE budgets — pooled, a screen dying in bulk bought back every regular who fell, which is your people being saved by other men dying. Regulars are treated first when the granary runs short." },
  { key: "MEDICINE_MIN_PER_LEVEL", label: "Medicine — floor per level", unit: "heads", group: "Mercenaries", value: C.MEDICINE.MIN_PER_LEVEL, min: 0, step: 1, desc: "Guaranteed heads per level even when the percentage rounds to nothing. Without a floor the field does visibly nothing in small skirmishes, which is most of what a new player fights." },
  { key: "MEDICINE_FOOD_PER_RECOVERY", label: "Medicine — food per head", unit: "food", group: "Mercenaries", value: C.MEDICINE.FOOD_PER_RECOVERY, min: 0, step: 5, desc: "Stores the surgeons spend per man saved. Treatment is partial when the granary is short — enough for three of five saves three — and it may draw on the vault." },
  { key: "MERC_CAP_RATIO", label: "Sellsword cap", unit: "% of an arm's regulars", group: "Mercenaries", value: C.MERCENARIES.CAP_RATIO, min: 0, max: 1, step: 0.01, pct: true, desc: "Hired blades may not exceed this share of the REGULARS of their own arm — footmen gate merc footmen, scouts gate merc scouts. Enforced continuously, not just at hire: when regulars die the sellswords who can no longer be commanded are paid off and ride away. This is the cascade that makes killing regulars cost an enemy more than the bodies themselves." },
  // ── Civilians ───────────────────────────────────────────────────────
  { key: "CIVILIAN_LOSS_CASTLE", label: "Civilians driven off by a castle attack", unit: "%", group: "Combat", value: C.CIVILIAN_LOSS.CASTLE.max, min: 0, max: 1, step: 0.01, pct: true, desc: "People flee a sacked town. Separate from — and compounding with — the peasant scattering that follows at dawn if the attack left the garrison too thin to reassure anyone." },
  // ── The shadow war ──────────────────────────────────────────────────
  { key: "SPY_TURNS_RATE", label: "Spy turns / game turn", unit: "spy turns", group: "Covert", value: C.SPY_TURNS.PER_GAME_TURN, min: 0, step: 1, desc: "The covert clock, deliberately half the army's rate (144/day against 288). Spies AND scouts both spend from it — every turn spent watching a rival is a turn not spent robbing them." },
  { key: "SPY_TURNS_CEILING", label: "Spy turn ceiling", unit: "spy turns", group: "Covert", value: C.SPY_TURNS.CAP, min: 1, step: 10, desc: "About a day and a half of banking. One deep operation can spend the lot, which is what makes espionage something you plan rather than spam." },
  { key: "ENGINEER_CAP", label: "Engine crews cap", unit: "% of regulars in the line", group: "Siege", value: C.ENGINEER_CAP, min: 0, max: 1, step: 0.01, pct: true, desc: "Engineers of your own, as a share of the regular footmen, archers and cavalry you field: at 5%, a thousand regulars carry fifty crews. Tied to the army rather than the realm so a siege park cannot outgrow the host it marches with. Hired crews sit on top, at the usual hire ratio." },
  { key: "SIEGE_STOCK_RATIO", label: "Engines kept per crewed one", unit: "×", group: "Siege", value: C.SIEGE_STOCK_RATIO, min: 1, step: 0.5, desc: "How many engines of a type you may hold against what your engineers could actually man, counted SEPARATELY for the offensive train and the defensive battery. Without it the yard is a bank: engines are bought with resources and sold on the black market, so a realm at a punishing tax rate could pour income into trebuchets it never meant to crew and break them out again later, beyond the reach of tax or raid." },
  { key: "REGULAR_SPY_POWER", label: "Your own spy vs a hired one", unit: "×", group: "Covert", value: C.REGULAR_SPY_POWER, min: 1, step: 0.5, desc: "What one of your own spies is worth against a hired one, for strength and at the work. A party fills from the hired first, so your own go only when you send more than you have hired, which is also when they start to be at risk." },
  { key: "SPY_TURNS_PER_LEVEL", label: "Turns per spy, per mission level", unit: "spy turns", group: "Covert", value: C.SPYING.TURNS_PER_LEVEL, min: 0, step: 0.05, desc: "Double a scout's. The minimum turns for a party is spies sent × this × the mission's level. Offer fewer and the spies refuse." },
  { key: "SPY_WASTED_TURNS", label: "A refusal costs at least", unit: "spy turns", group: "Covert", value: C.SPYING.WASTED.TURNS, min: 0, step: 1, desc: "Or half the turns offered, whichever is more. Spies refuse for too few turns, or when more than half of them would be caught." },
  { key: "SPY_PATIENCE_POWER", label: "Power per extra multiple of turns", unit: "%", group: "Covert", value: C.SPYING.PATIENCE.POWER, min: 0, max: 2, step: 0.05, pct: true, desc: "Turns above the minimum raise the party's power, for strength and at the work: twice the power at three times the minimum, beyond which turns are not taken." },
  { key: "SPY_PATIENCE_DEATHS", label: "Fewer caught per extra multiple of turns", unit: "%", group: "Covert", value: C.SPYING.PATIENCE.DEATHS, min: 0, max: 0.5, step: 0.05, pct: true, desc: "At three times the minimum nobody is caught, so nobody is named. The turn bank is the brake on how large a clean raid can be." },
  { key: "SPY_TRADECRAFT", label: "Tradecraft, per level", unit: "%", group: "Covert", value: C.SPYING.TRADECRAFT_PER_LEVEL, min: 0, max: 1, step: 0.05, pct: true, desc: "Added to what each spy does, and the share caught is divided by the same factor: level 5 doubles the work and halves the dead." },
  { key: "SPY_DEATHS_PER_LEVEL", label: "Spies caught at full strength, per mission level", unit: "%", group: "Covert", value: C.SPYING.DEATHS.PER_LEVEL, min: 0, max: 0.1, step: 0.005, pct: true, desc: "2% on the easiest mission, 20% on the hardest. Sending more than is needed never takes it lower." },
  { key: "SPY_DEATHS_SHORTFALL", label: "Added for a party with no strength", unit: "%", group: "Covert", value: C.SPYING.DEATHS.SHORTFALL, min: 0, max: 1, step: 0.05, pct: true, desc: "In proportion in between: a party at 70% strength adds three tenths of this." },
  { key: "SPY_REFUSE_ABOVE", label: "Spies refuse when this share would be caught", unit: "%", group: "Covert", value: C.SPYING.DEATHS.REFUSE_ABOVE, min: 0, max: 1, step: 0.05, pct: true, desc: "Judged after Tradecraft, patience, war and a hunting watch, so a learned service will go where a new one will not." },
  { key: "SPY_HIRED_SHARE", label: "A caught spy is a hired one", unit: "% of the time", group: "Covert", value: C.SPYING.DEATHS.HIRED_SHARE, min: 0, max: 1, step: 0.05, pct: true, desc: "While a hired spy is left in the party. Your own are never wholly safe once they go." },
  { key: "SPY_DEATHS_WAR", label: "Spies caught in a clan war", unit: "×", group: "Covert", value: C.SPYING.DEATHS.WAR, min: 1, step: 0.1, desc: "And wall and engine damage is doubled. Nothing else changes in a war." },
  { key: "SPY_WATCH_MAX", label: "The most a watch multiplies the spies needed", unit: "×", group: "Covert", value: C.SPYING.WATCH.MAX, min: 1, step: 0.5, desc: "Their scouts add up to 1.75 (half of it at 200 scouts), doubled on the missions their standing order names and cut by a fifth on the rest. Their Lodge adds 0.025 a level and their Pathfinding 0.05 a level." },
  { key: "SPY_BANKED", label: "Banked goods and gold take", unit: "× the spies", group: "Covert", value: C.SPYING.BANKED_SPIES, min: 1, step: 0.5, desc: "Spies take what lies outside first. A storehouse or the vault can be emptied, but it takes three times the spies." },
  { key: "SPY_WALL_FLOOR", label: "Spies cannot take a wall below", unit: "% health", group: "Covert", value: C.SPYING.WALL_FLOOR, min: 0, max: 1, step: 0.05, pct: true, desc: "The same line a bombardment stops at." },
  { key: "SPY_STOLEN_RESEARCH", label: "Stolen research, at most", unit: "% of the levels you hold", group: "Covert", value: C.SPYING.STOLEN_RESEARCH_MAX, min: 0, max: 1, step: 0.05, pct: true, desc: "Theft can add to your own research and never replace it." },
  { key: "SCOUT_AT_MOST", label: "Most scouts any realm needs", unit: "scouts", group: "Covert", value: C.SCOUTING.SCOUTS_AT_MOST, min: 1, step: 5, desc: "Scouts needed = this × population ÷ (population + the half-way population), before the target's watch. It climbs fast for small realms and flattens for large ones, so no realm ever needs more than this many before its watch is counted." },
  { key: "SCOUT_POP_HALF", label: "Population needing half of that", unit: "people", group: "Covert", value: C.SCOUTING.POP_HALF, min: 100, step: 100, desc: "The bend in the curve. A realm of this size needs half the most-scouts figure; one three times the size needs three quarters." },
  { key: "SCOUT_TURNS_PER_LEVEL", label: "Turns per scout, per mission level", unit: "spy turns", group: "Covert", value: C.SCOUTING.TURNS_PER_LEVEL, min: 0, step: 0.05, desc: "A mission's level (1 to 10) is the Lodge level that unlocks it and the multiplier on this rate. The minimum turns for a party is scouts sent × this × level. Offer fewer and the scouts refuse." },
  { key: "SCOUT_RESEARCH_RELIEF", label: "Pathfinding cuts the turns by", unit: "% / level", group: "Covert", value: C.SCOUTING.RESEARCH_RELIEF, min: 0, max: 0.19, step: 0.01, pct: true, desc: "Your own Pathfinding makes every scout cheaper in turns." },
  { key: "SCOUT_LODGE_RELIEF", label: "Ranger's Lodge cuts the scouts by", unit: "% / level", group: "Covert", value: C.SCOUTING.LODGE_RELIEF, min: 0, max: 0.09, step: 0.005, pct: true, desc: "Your own Lodge makes every mission need fewer scouts. All ten levels count." },
  { key: "SCOUT_EXTRA_TURNS_RELIEF", label: "Double turns cut the scouts by", unit: "%", group: "Covert", value: C.SCOUTING.EXTRA_TURNS_RELIEF, min: 0, max: 0.9, step: 0.05, pct: true, desc: "Turns above the minimum stand in for scouts: at double the minimum the need falls by this much, and in proportion in between. Turns beyond double are not taken." },
  { key: "SCOUT_WATCH_SCOUTS", label: "Watch: most their scouts add", unit: "%", group: "Covert", value: C.SCOUTING.WATCH.SCOUTS_MAX, min: 0, max: 2, step: 0.05, pct: true, desc: "The target's watch multiplies the scouts you need. Their scouts add up to this much, approached as scouts ÷ (scouts + 50): fifty scouts give half of it." },
  { key: "SCOUT_WATCH_LODGE", label: "Watch: per level of their Lodge", unit: "%", group: "Covert", value: C.SCOUTING.WATCH.PER_LODGE_LEVEL, min: 0, max: 0.5, step: 0.005, pct: true, desc: "All ten levels count." },
  { key: "SCOUT_WATCH_RESEARCH", label: "Watch: per level of their Pathfinding", unit: "%", group: "Covert", value: C.SCOUTING.WATCH.PER_RESEARCH_LEVEL, min: 0, max: 0.5, step: 0.01, pct: true, desc: "With the Lodge and the scouts, a fully watched realm needs twice the scouts of an unwatched one." },
  { key: "SCOUT_SWING", label: "Luck on reliability", unit: "± points", group: "Covert", value: C.SCOUTING.SWING, min: 0, max: 0.3, step: 0.01, pct: true, desc: "Reliability is scouts sent ÷ scouts needed, moved up to this far either way." },
  { key: "SCOUT_MIN_RELIABILITY", label: "Below this the mission fails", unit: "% reliable", group: "Covert", value: C.SCOUTING.MIN_RELIABILITY, min: 0, max: 1, step: 0.05, pct: true, desc: "A report can be wrong on every line by (100% − reliability). Below this there is no report at all." },
  { key: "SCOUT_WASTED_TURNS", label: "A refusal or failure costs at least", unit: "spy turns", group: "Covert", value: C.SCOUTING.WASTED.TURNS, min: 0, step: 1, desc: "Or half the turns offered, whichever is more. Nobody is ever caught." },
  { key: "COVERT_CAP_PER_ARM", label: "Spies (or scouts) cap", unit: "% of population", group: "Covert", value: C.COVERT_CAPS.PER_ARM, min: 0, max: 1, step: 0.01, pct: true, desc: "Ceiling on each arm as a share of your WHOLE PEOPLE — civilians and regular military, sellswords never. It bounds how many of your OWN may be knives; hired ones sit on top under the ordinary hire ratio. Six hundred rangers therefore means a realm of twelve thousand souls, and a realm that large deserves to be near untouchable." },
  { key: "COVERT_CAP_COMBINED", label: "Both arms together cap", unit: "% of population", group: "Covert", value: C.COVERT_CAPS.COMBINED, min: 0, max: 1, step: 0.01, pct: true, desc: "You cannot be a realm of nothing but knives and rangers — somebody has to farm." },
  // Victory
  { key: "CUMULATIVE_HOURS", label: "Crown hold — cumulative", unit: "hours", group: "Victory", value: C.HOLD_CLOCKS.CUMULATIVE_HOURS, min: 1, step: 1, desc: "Total hours at #1 (need not be consecutive) required to win the age as Grand Overlord." },
  { key: "STREAK_HOURS", label: "Crown hold — unbroken streak", unit: "hours", group: "Victory", value: C.HOLD_CLOCKS.STREAK_HOURS, min: 1, step: 1, desc: "Consecutive hours you must hold #1 without being knocked off — the harder half of the crown condition." },
  { key: "FLOOR_OVERLORD", label: "Overlord population floor", unit: "people", group: "Victory", value: C.ARMY_FLOORS.INDIVIDUAL, min: 0, step: 100, desc: "People needed before a lone empire's victory clock will tick: everyone of its own — peasants, workers, troops, engineers, spies and scouts. Hired mercenaries never count (gold should not buy a throne). The individual clock also requires having NEVER joined a clan this age." },
  { key: "FLOOR_CLAN", label: "Clan population floor", unit: "people", group: "Victory", value: C.ARMY_FLOORS.CLAN, min: 0, step: 1000, desc: "People summed across every member (hired mercenaries never count) before a clan's victory clock will tick." },
]));

// ── Read-only reference tables (shown on both pages; not inline-editable v1) ──

export interface RefTable {
  key: string;
  title: string;
  group: string;
  desc: string;
  headers: string[];
  rows: (string | number)[][];
  /** Many-column tables that should span the full row rather than a grid cell. */
  wide?: boolean;
}

const REF_TABLES: RefTable[] = rebuiltOnRules(() => ([
  {
    key: "training",
    title: "Troop training",
    group: "Units",
    desc: "Resource cost to train one LIGHT unit of each type. Medium units cost ×2 and heavy ×4 (see the tier table). Training is instant; each soldier needs a Muster Hall bed.",
    headers: ["Unit", "Gold", "Wood", "Ore"],
    rows: (["footman", "archer", "cavalry", "siegeEngineer", "spy", "scout"] as const).map((u) => {
      const c = C.TRAINING_COSTS[u];
      return [u, c.gold, c.wood, c.ore];
    }),
  },
  {
    key: "tierpower",
    title: "What a tier costs",
    group: "Units",
    desc: "Cost scales flat by tier — a medium soldier costs twice a light one and a heavy four times. What that buys is NOT flat: each arm gains power and health on its own schedule, so read the stat table below to see whether a tier is worth its price for the arm you have in mind.",
    headers: ["Tier", "Cost ×"],
    rows: (["light", "medium", "heavy"] as const).map((t) => [t, C.TIER_COST_MULT[t]]),
  },
  {
    key: "unitstats",
    title: "Unit power & health, by tier",
    group: "Units",
    desc: "Every arm at every tier, before race, research, the war-works and the wall. Given outright rather than scaled from a light unit, because the arms do not share a shape: an archer's power climbs steeply while its health barely moves, and a footman's does the reverse. Footmen are the line — least power, most health. Archers hit hardest at every tier and die soonest. Cavalry carry a footman's health with most of an archer's power, and cost accordingly.",
    headers: ["Unit", "Power", "Health"],
    rows: [
      ...(["footman", "archer", "cavalry"] as const).flatMap((u) =>
        (["light", "medium", "heavy"] as const).map((t) => [
          `${u} — ${t}`,
          C.UNIT_STATS[u][t].power,
          C.UNIT_STATS[u][t].health,
        ]),
      ),
    ],
  },
  {
    key: "dodge",
    title: "How much of a blow each arm takes",
    group: "Units",
    desc: "The other half of survivability, and the one nobody sees on a unit card. Damage aimed at an arm is multiplied by this before it touches anybody, so a footman behind a shield turns four blows in five while an archer — hands full of bow, no shield, standing still to shoot — turns three in five. It applies to hired and raised alike: a bought archer is still an archer. Engineers carry the flight rate rather than a skill one; they scatter, and a rider chasing one is a rider not burning a trebuchet.",
    headers: ["Unit", "Takes", "Turns aside"],
    rows: (["footman", "cavalry", "archer"] as const).map((u) => [
      u,
      `${Math.round(C.DAMAGE_TAKEN[u] * 100)}%`,
      `${Math.round((1 - C.DAMAGE_TAKEN[u]) * 100)}%`,
    ]),
  },
  {
    key: "siege",
    title: "Siege gear — cost & crew",
    group: "War",
    desc: "Offensive engines used to break walls and buildings. Each needs resources to build and a crew of engineers to work it in the field. Rams also need troops to push them.",
    headers: ["Engine", "Power", "Health", "Gold", "Wood", "Ore", "Crew"],
    rows: (Object.keys(C.SIEGE_GEAR) as (keyof typeof C.SIEGE_GEAR)[]).map((k) => {
      const g = C.SIEGE_GEAR[k];
      return [k, g.power, g.health, g.gold, g.wood, g.ore, g.crew];
    }),
  },
  {
    key: "counters",
    title: "The Battlements",
    group: "War",
    desc: "A wall's defences. Wall Engines are crewed by engineers and wear under fire; Wall Works and Wall Stores need no engineers; the stores are ammunition, spent when thrown. Each needs an Engine Yard of the listed level.",
    headers: ["Piece", "Kind", "Power", "Health", "Gold", "Wood", "Stone", "Ore", "Crew", "Yard level"],
    rows: (Object.keys(C.SIEGE_COUNTERS) as (keyof typeof C.SIEGE_COUNTERS)[]).map((k) => {
      const c = C.SIEGE_COUNTERS[k];
      return [c.name, c.group, c.power, c.health, c.gold, c.wood, c.stone, c.ore, c.crew, c.foundryLevel];
    }),
  },
  {
    key: "xp",
    title: "Battle experience bands",
    group: "Combat",
    desc: "Experience lives in your veterans. You are paid for the men you kill and lose the share that falls with your own. Picking on the much weaker costs you points outright; beating somebody stronger pays double or treble.",
    headers: ["Situation", "Points"],
    rows: [
      ["Per enemy casualty (either side)", `+${C.EXPERIENCE.PER_CASUALTY}`],
      ["Per enemy VETERAN regular \u2014 attacker only", `+${C.EXPERIENCE.ATTACKER_PER_VETERAN} more (recruits and sellswords pay the base rate)`],
      ["Your own veterans lost", "the same share of your points, never scaled"],
      ["Sending veterans home", `\u00d7${C.EXPERIENCE.DISCHARGE_FACTOR} of that share`],
      ["A regular is a recruit for", `${C.EXPERIENCE.RECRUIT_HOURS}h \u2014 no bonus, nothing to lose`],
      ["Won \u2014 attacking / defending", `\u00d7${C.EXPERIENCE.WON_ATTACK} / \u00d7${C.EXPERIENCE.WON_DEFENCE}`],
      ["Lost the field", `\u00d7${C.EXPERIENCE.LOST}`],
      ["They surrendered", "nothing, to either side \u2014 nobody fought"],
      ["Punching up (\u00d71.25\u20131.75 score)", "\u00d72 \u2192 \u00d73"],
      ["Bullying (under \u00d70.5 score)", "NEGATIVE \u2014 the more you massacre, the more you lose"],
      ["Ceiling per battle", `${Math.round(C.EXPERIENCE.CAP_SHARE * 100)}% of your own points, never under ${C.EXPERIENCE.CAP_FLOOR.toLocaleString("en-US")}`],
      ["Attack refused above", `\u00d7${C.ATTACK_REFUSAL_RATIO} score ratio`],
      ["Buys +100% power and health at", `${C.EXPERIENCE.POINTS_FOR_DOUBLE.toLocaleString("en-US")} points \u2014 and keeps going past it`],
    ],
  },
  {
    key: "loot",
    title: "Loot",
    group: "Combat",
    desc: "What a won raid or castle attack carries home. A raid takes goods and a castle attack takes gold — never both — and a bombardment or a revenge takes nothing. You take a share of what the loser holds outside their stores, raised against big targets and cut against small ones so bullying the weak pays little.",
    headers: ["Setting", "Value"],
    rows: [
      ["Raid, won (peace)", `up to ${Math.round(C.LOOT.PEACE_CEILING * 100)}% of exposed GOODS`],
      ["Castle, won (peace)", `up to ${Math.round(C.LOOT.PEACE_CEILING * 100)}% of unvaulted GOLD`],
      ["Either, won (clan war)", `${Math.round(C.LOOT.WAR_SHARE * 100)}% \u2014 everything outside the vault`],
      ["They laid down arms", `\u00d7${C.LOOT.YIELD_FACTOR} of what fighting would have cost \u2014 war or peace`],
      ["Rolled band, before the ceiling", `${Math.round(C.LOOT.RAID_WIN.min * 100)}\u2013${Math.round(C.LOOT.RAID_WIN.max * 100)}%`],
      ["Big-target bonus (≥150%)", `×${C.LOOT.BIG_TARGET_BONUS}`],
      ["Small-target penalty (≤50%)", `×${C.LOOT.SMALL_TARGET_PENALTY}`],
    ],
  },
  {
    key: "hall",
    title: "Clan Hall — members, officers & shelter",
    group: "Clans",
    desc: "The Clan Hall's level sets how many members a clan holds, how many Officers it seats beside the Leader and Vice, and how much of the production penalty of their own tax rate members feel.",
    headers: ["Hall level", "Members", "Officers", "Tax penalty felt"],
    rows: C.HALL.map((h) => [h.level, h.memberCap, h.officers, `${Math.round(h.taxPenaltyFelt * 100)}%`]),
  },
  {
    key: "clanStorage",
    title: "Clan Storage — what it holds",
    group: "Clans",
    desc: `Per resource, by level. It holds ${C.CLAN_STORAGE.DEEP_MULTIPLE}× as much from level ${C.CLAN_STORAGE.DEEP_FROM_LEVEL}, and always ${C.CLAN_STORAGE.GOLD_MULTIPLE}× as much gold, so the dearest works fit in the pool they are paid from.`,
    headers: ["Level", "Each resource", "Gold", "Cost: gold", "Cost: each of wood, stone, ore"],
    rows: Array.from({ length: C.CLAN_STORAGE.MAX_LEVEL }, (_, i) => {
      const cost = C.clanWorkCost("storage", i + 1)!;
      return [i + 1, C.clanStorageHolds(i + 1, "wood"), C.clanStorageHolds(i + 1, "gold"), cost.gold, cost.each];
    }),
  },
  {
    key: "clanWorks",
    title: "Clan Hall, Wonder & Beacon — costs",
    group: "Clans",
    desc: `Paid from Clan Storage first; the one who gives the order makes up the rest. A clan work has ${C.CLAN_BUILDING_HEALTH_MULTIPLE}× the health of a ruler's building of its level, and revenge for a bombarded work is ${C.CLAN_REVENGES_PER_BOMBARD} strikes.`,
    headers: ["Work", "Level", "Gold", "Each of wood, stone, ore", "Gives"],
    rows: [
      ...C.HALL.slice(1).map((h) => ["Hall", h.level, C.clanWorkCost("hall", h.level)!.gold, C.clanWorkCost("hall", h.level)!.each, `${h.memberCap} members`]),
      ...[1, 2, 3].map((l) => [
        "Wonder", l, C.clanWorkCost("wonder", l)!.gold, C.clanWorkCost("wonder", l)!.each,
        `−${Math.round(C.WONDER_DISCOUNT_PER_LEVEL * l * 100)}% war costs, −${Math.round(C.WONDER_RESEARCH_DISCOUNT_PER_LEVEL * l * 100)}% research`,
      ]),
      ...[1, 2, 3].map((l) => [
        "Beacon", l, C.clanWorkCost("beacon", l)!.gold, C.clanWorkCost("beacon", l)!.each,
        `${C.beaconGraceHours(l)}h grace, +${Math.round(C.CLAN_BEACON.WATCH_PER_LEVEL * l * 100)}% watch`,
      ]),
    ],
  },
  {
    key: "clanTax",
    title: "Moving goods — what is lost",
    group: "Clans",
    desc: `All of it is burned. On top, each untrustworthy mark the receiver carries adds ${Math.round(C.TRUST.TAX_PER_POINT * 100)}%, up to ${Math.round(C.TRUST.TAX_CAP * 100)}%: their own marks inside the clan, their own and their clan's from outside it.`,
    headers: ["Wonder level", "Withdrawal from Storage", "Gift between members", "Gift from an allied clan"],
    rows: C.CLAN_TAX.GIFT_BY_WONDER.map((_, l) => [
      l,
      `${Math.round(C.withdrawTaxAtWonder(l) * 100)}%`,
      `${Math.round(C.giftTaxAtWonder(l) * 100)}%`,
      `${Math.round(C.CLAN_TAX.OUTSIDE_GIFT * 100)}%`,
    ]),
  },
  {
    key: "war",
    title: "Clan war, truce & alliance",
    group: "Clans",
    desc: "A declared war makes both sides hit harder once each side's Beacon grace is spent. A clan scores the regulars it kills in its own attacks. The war is won by a lead in that score; a truce that holds, or 72 quiet hours, ends it with no winner.",
    headers: ["Setting", "Value"],
    rows: [
      ["Damage bonus (both ways)", `+${Math.round(C.WAR.DAMAGE_BONUS * 100)}%`],
      ["Lead in attacking kills to win", C.WAR.NET_REGULAR_KILLS_TO_WIN],
      ["Experience the losers give up", `${Math.round(C.WAR.XP_TRANSFER * 100)}%, split equally among the winners`],
      ["Reparations", `${Math.round(C.WAR.TRIBUTE_RATE * 100)}% of each loser's yield for ${C.WAR.TRIBUTE_HOURS}h, no ceiling`],
      ["Who pays", `members, and anyone who left in the last ${C.WAR.LOSER_LOOKBACK_HOURS}h`],
      ["Ends in peace after quiet", `${C.WAR.STALE_HOURS}h, no winner`],
      ["No new war after one ends", `${C.WAR.NO_REDECLARE_HOURS}h`],
      ["Truce: no blow can land", `${C.TRUCE.HARD_HOURS}h`],
      ["Truce: becomes peace", `${C.TRUCE.TOTAL_HOURS}h`],
      ["Truce: lapses if it cannot start", `${C.TRUCE.QUEUE_HOURS}h`],
      ["No new truce after one is broken", `${C.TRUCE.AFTER_BREAK_DAYS} days`],
      ["Marks for breaking a truce", `clan ${C.TRUST.CLAN_POINTS_PER_BREAK}, ruler ${C.TRUST.MEMBER_POINTS_PER_BREAK}`],
      ["Alliances a clan may hold", C.ALLIANCE.MAX],
      ["Alliance: notice to end", `${C.ALLIANCE.ENDING_HOURS}h`],
      ["No alliance after a war", `${C.ALLIANCE.AFTER_WAR_DAYS} days`],
      ["Aid to an ally: sender's daily limit", `${C.OUTSIDE_AID.PER_ERA_DAY.toLocaleString("en-US")} × era day (gold ×${C.OUTSIDE_AID.GOLD_MULTIPLE})`],
      ["Aid from outside: era total per ruler", `${C.OUTSIDE_AID.ERA_TOTAL.toLocaleString("en-US")} (gold ×${C.OUTSIDE_AID.GOLD_MULTIPLE})`],
    ],
  },
  {
    key: "races",
    title: "Race modifiers",
    group: "Races",
    wide: true,
    desc: "Each race multiplies certain production and combat stats (1.00 is neutral). A number above 1 is a strength, below 1 a weakness — pick a race whose bonuses match how you like to play.",
    headers: ["Race", "Food", "Wood", "Stone", "Ore", "Footman", "Archer", "Cavalry", "Siege", "Walls", "Spy", "Scout"],
    rows: (Object.keys(C.RACES) as (keyof typeof C.RACES)[]).map((r) => {
      const m = C.RACES[r];
      return [
        C.RACE_NAMES[r],
        m.production.food, m.production.wood, m.production.stone, m.production.ore,
        m.units.footman, m.units.archer, m.units.cavalry,
        m.siege, m.walls, m.spy, m.scout,
      ];
    }),
  },
]));

/** Group order for rendering within a category. */
const GROUP_ORDER = [
  "Growth",
  "Economy",
  "Market",
  "Mercenaries",
  "Research",
  "Units",
  "War",
  "Combat",
  "Siege",
  "Covert",
  "Action turns",
  "Victory",
  "Ranking",
  "Clans",
  "Races",
  "Time & pacing",
];

// ── Category slicing helpers (used by both pages) ────────────────────────────

export const curvesInCategory = (cat: string): CurveMeta[] => CURVES.filter((c) => categoryOf(c.group) === cat);
export const scalarsInCategory = (cat: string): ScalarMeta[] => SCALARS.filter((s) => categoryOf(s.group) === cat);
export const tablesInCategory = (cat: string): RefTable[] => REF_TABLES.filter((t) => categoryOf(t.group) === cat);

/** Groups present in a category, in GROUP_ORDER. */
export const groupsInCategory = (cat: string): string[] => GROUP_ORDER.filter((g) => categoryOf(g) === cat);

