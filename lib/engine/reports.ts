// Read-only selectors for the UI: production rates, settlement title,
// and the four advisors (spec/architecture.md Advisor System).

import { STRENGTH_BANDS, TURN_MINUTES } from "../constants";
import {
  researchEffect,
  HOUSING_PER_HEARTHSTEAD,
  MAX_FIELD_LEVEL,
  RACES,
  SETTLEMENT_TITLES,
  researchOutputAtLevel,
  workerOutputAtLevel,
  CARAVAN_CAPACITY_PER_MARKET_LEVEL,
  shelterAtLevel,
  TROOPS_PER_MUSTER_HALL,
  wallBonusAtLevel,
  wallHealthAtLevel,
  WALL_NAMES,
  WARWORKS_BONUS_PER_LEVEL,
  WAR_FOUNDRY_LADDER,
  VACATION_PRODUCTION_FACTOR,
  VACATION_RESEARCH_FACTOR,
  maxLevel,
  SCATTERING,
  POP_GROWTH,
  EXPERIENCE,
  STAMINA,
  WALL_REPAIR_COST_FACTOR,
  KINGS_ROADS,
  MERCHANTS_CHARTER,
  MEDICINE,
  MARKET_FEE,
  SCOUT_OPS,
  SPY_OPS,
  SCOUTING,
  MERCENARIES,
  STEWARD_QUEUE_CAP,
} from "../constants";
import type { Clan, MarketOrder } from "./types";
import { RESEARCH_FIELDS } from "../constants/research";
import { covertCap, engineerCap } from "./caps";
import type { BuildingId } from "../constants/buildings";
import type { ResearchField } from "../constants/research";
import { civilianLevels, popPerDay, vacantHousing } from "./dailyReset";
import { caravanDeliveryTurns } from "./marketOps";
import { PRODUCTION, foodUpkeepPerTurn, productionPerWorker, taxIncomePerTurn } from "./tick";
import {
  buildingIntegrity,
  civilians,
  level,
  mercMilitary,
  mercTroops,
  military,
  researchLevel,
  shelterCapacity,
  troopTotal,
  totalPopulation,
  veterancyBonus,
  type Player,
  type Resource,
  type Tier,
  type WorkerRole,
} from "./types";

const LINES = PRODUCTION;

export function productionRates(p: Player): Record<Resource, number> {
  const race = RACES[p.race];
  const out = { food: 0, wood: 0, stone: 0, ore: 0 };
  // Vacation is folded into `per`, in the same place the tick folds it, so a
  // dormant town's projection is the number that actually lands. Leaving it out
  // used to overstate an absent ruler's harvest by half; at the current −80% it
  // would overstate it fivefold, which is not a rounding difference — it is the
  // difference between "my granary holds" and starving in your sleep.
  const vacationMult = p.onVacation ? VACATION_PRODUCTION_FACTOR : 1;
  for (const { role, building, resource, field } of LINES) {
    const n = p.workers[role]; // uncapped
    const per = productionPerWorker(p, building) * vacationMult; // level-scaled per-worker output
    const fieldMult = 1 + researchLevel(p, field) * researchEffect(field);
    // Floored to match the tick exactly (see ROUNDING in tick.ts) — a projected
    // rate that doesn't equal what lands is worse than no projection.
    out[resource] = Math.floor(
      n * per * race.production[resource] * fieldMult * buildingIntegrity(p, building),
    );
  }
  return out;
}

export function researchRate(p: Player): number {
  // Researchers are uncapped; the Collegium level scales each scholar's output.
  // Vacation slows the Collegium by its own factor (a softer cut than the yards
  // take) — study is what an absent ruler leaves running.
  const vacationMult = p.onVacation ? VACATION_RESEARCH_FACTOR : 1;
  return Math.floor(
    p.workers.researchers *
      productionPerWorker(p, "collegium") *
      vacationMult *
      buildingIntegrity(p, "collegium"),
  );
}

export function settlementTitle(p: Player): string {
  const L = civilianLevels(p);
  let title = SETTLEMENT_TITLES[0].title as string;
  for (const t of SETTLEMENT_TITLES) if (L >= t.min) title = t.title;
  return title;
}

/** Qualitative army-size descriptor for the public ladder — what a traveler
 *  could tell at a glance, never the exact count (spies are the intel path).
 *  Banded by the military share of TOTAL population. The scattering line is
 *  SCATTERING.TROOP_RATIO (20%) of CIVILIANS — about a sixth of the total — so
 *  it falls inside "Moderate". */
export function troopStrengthLabel(p: Player): string {
  const pop = totalPopulation(p);
  if (pop === 0) return "None";
  const share = military(p) / pop;
  if (share < STRENGTH_BANDS.WEAK) return "None";
  if (share < STRENGTH_BANDS.MODERATE) return "Weak";
  if (share < STRENGTH_BANDS.STRONG) return "Moderate";
  if (share < STRENGTH_BANDS.HEAVY) return "Strong";
  return "Heavy";
}

export function wallName(p: Player): string {
  return WALL_NAMES[level(p, "walls")] || "No walls";
}

/** Sentence-ready wall name: "The Timber Palisade", but never "The The Barbican". */
export function theWallName(p: Player): string {
  const n = wallName(p);
  return n.startsWith("The ") ? n : `The ${n}`;
}

// ── Public battle view (the War Ledger) ─────────────────────────────────────
// What ANY player may see of a battle: who, mode, victor, aggregate losses,
// gear destroyed, wall/storage damage. Composition (per-class losses), loot,
// stamina/XP, and the narrated log stay participant-only — an army's makeup
// is intelligence you pay spies for.

export interface PublicBattle {
  id: string;
  tick: number;
  attackerId: string;
  attackerName: string;
  defenderId: string;
  defenderName: string;
  mode: string;
  victor: "attacker" | "defender" | "none";
  /** The defender opened the gates rather than fight — the whole realm saw it. */
  yielded?: boolean;
  rounds: number;
  attackerTroopsLost: number; // aggregate — composition stays secret
  defenderTroopsLost: number;
  attackerGearLost: number; // pieces of siege equipment destroyed
  wallDamage: number; // fraction of the defender's wall destroyed
  buildingsHit: number; // count of town buildings a bombard cracked open
}

export function publicBattle(r: import("./types").BattleReport): PublicBattle {
  const total = (l: import("./types").UnitLosses) =>
    l.footmen + l.archers + l.cavalry + l.engineers + l.mercenaries;
  const gear = Object.values(r.siegeGearLost).reduce((a, b) => a + (b ?? 0), 0);
  return {
    id: r.id,
    tick: r.tick,
    attackerId: r.attackerId,
    attackerName: r.attackerName,
    defenderId: r.defenderId,
    defenderName: r.defenderName,
    mode: r.mode,
    victor: r.victor,
    yielded: r.yielded,
    rounds: r.rounds,
    attackerTroopsLost: total(r.attackerLosses),
    defenderTroopsLost: total(r.defenderLosses),
    attackerGearLost: gear,
    wallDamage: r.wallIntegrityDamage,
    buildingsHit: r.buildingDamage?.length ?? 0,
  };
}

export interface AdvisorReport {
  defensive: string;
  military: string;
  economic: string;
  population: string;
}

export type LineArm = "footmen" | "archers" | "cavalry";
const LINE_ARMS: readonly LineArm[] = ["footmen", "archers", "cavalry"];

/**
 * The RANKS of one arm whose regulars have no sellswords in front of them or
 * beside them.
 *
 * Damage walks light → medium → heavy and a rank is emptied before the next is
 * touched, so a hired rank BELOW your own is a complete shield, and hired men
 * AT your own rank take most of what reaches it. A rank is bare when it holds
 * regulars and there is no sellsword of that arm at that rank or any cheaper
 * one — every blow that arrives lands on real population.
 *
 * See CASUALTY_SPLIT and `applyToArm` in combat/model.ts, which is the code
 * this describes.
 */
export function bareTiers(p: Player, arm: LineArm): Tier[] {
  const ranks = ["light", "medium", "heavy"] as const;
  return ranks.filter(
    (t, i) => p.army[arm][t] > 0 && ranks.slice(0, i + 1).every((r) => p.army.mercenaries[arm][r] === 0),
  );
}

/** Arms with at least one bare rank — the arm-level roll-up of `bareTiers`,
 *  for the places that show one row per arm. */
export function bareArms(p: Player): LineArm[] {
  return LINE_ARMS.filter((a) => bareTiers(p, a).length > 0);
}

// Figures the advisors quote, read from the constants so the prose cannot drift.
const SCATTER_PCT = () => Math.round(SCATTERING.TROOP_RATIO * 100);
const SAFETY_SETTLERS_MAX = () => POP_GROWTH.SAFETY_TIERS.reduce((sum, t) => sum + t.add, 0);
const WALL_SETTLERS_MAX = () => POP_GROWTH.WALLS_PER_LEVEL * maxLevel("walls");
const WALL_EDGE_PCT = () => Math.round(wallBonusAtLevel(1) * 100);
const WALL_REPAIR_PCT = () => Math.round(WALL_REPAIR_COST_FACTOR * 100);
/** How far either side of your own score a fight still pays full experience. */
const XP_EVEN_BAND_PCT = () => Math.round(
  (1 - Math.min(...EXPERIENCE.MATCHUP.filter((m) => m.mult === 1).map((m) => m.ratio))) * 100,
);
/** What beating a stronger realm multiplies experience by: "2× or 3×". */
const XP_PUNCH_UP = () => EXPERIENCE.MATCHUP.filter((m) => m.mult > 1)
  .map((m) => `${m.mult}×`)
  .join(" or ");
const GROWTH_RULE =
  () => `On a base of ${POP_GROWTH.BASE}, a garrison adds up to +${SAFETY_SETTLERS_MAX()}, each level of the four producers +${POP_GROWTH.PROSPERITY_PER_LEVEL} (up to +${POP_GROWTH.PROSPERITY_MAX}), and each wall level +${POP_GROWTH.WALLS_PER_LEVEL} (up to +${WALL_SETTLERS_MAX()}, scaled by its repair) — ${POP_GROWTH.MAX}/day at best.`;

/** Every bare rank in the whole army, named for prose: "light footmen,
 *  heavy cavalry". One string per gap, so the reader knows where to spend. */
function bareRankNames(p: Player): string[] {
  return LINE_ARMS.flatMap((a) => bareTiers(p, a).map((t) => `${t} ${a}`));
}

export function advisorReport(p: Player): AdvisorReport {
  const civ = civilians(p);
  const mil = military(p);
  const wallLvl = level(p, "walls");
  const wallBonus = wallBonusAtLevel(wallLvl) * 100; // flat for any standing wall

  // ── Defensive ──────────────────────────────────────────────────────────
  let defensive: string;
  if (wallLvl === 0) {
    defensive =
      `We stand undefended, sire — not one course of stone rings the town, so a siege reaches us at full force. Raise The Walls (Buildings → Military): even a Timber Palisade makes every defender +${WALL_EDGE_PCT()}% harder to kill, and each level makes the wall harder to break.`;
  } else if (p.wallIntegrity < 0.7) {
    defensive =
      `${theWallName(p)} is battered to ${Math.round(p.wallIntegrity * 100)}% — its defence bonus is cut to +${Math.round(wallBonus * p.wallIntegrity)}%, and a damaged wall draws fewer of the up to +${WALL_SETTLERS_MAX()} settlers a day that walls bring. Send the masons at once; a repair costs only ${WALL_REPAIR_PCT()}% of the damage.`;
  } else if (p.wallIntegrity < 1) {
    defensive =
      `${theWallName(p)} took some knocks (${Math.round(p.wallIntegrity * 100)}%). Repair it when gold allows to restore the full +${wallBonus}% and the settlers a whole wall draws. Otherwise it still stands proud.`;
  } else {
    defensive =
      `${theWallName(p)} holds firm — +${wallBonus}% to our defenders. ${wallLvl < 10 ? "Another level adds nothing to that edge: it adds wall health, so the wall takes longer to break, and it holds more on its Battlements." : "The Citadel is complete; keep the Battlements stocked so their siege gear breaks against it."}`;
  }

  // ── Military ───────────────────────────────────────────────────────────
  const scatterLine = Math.ceil(SCATTERING.TROOP_RATIO * civ);
  const vetPct = veterancyBonus(p.army.experiencePoints) * 100;
  const xpNote = vetPct >= 20
    ? `battle-hardened (+${vetPct.toFixed(1)}% combat power)`
    : vetPct > 0
      ? `seasoning nicely (+${vetPct.toFixed(1)}% power — every regular who falls costs you points, so screen them)`
      : "still green — every battle they survive makes them stronger";
  let military_: string;
  if (p.army.stamina < 40) {
    military_ =
      `The army is spent — stamina ${p.army.stamina}/${STAMINA.MAX} drags down both attack and defence. Rest them (The Army → Rest: no turns, only food) before you march, or you'll bleed men in a fight you should win.`;
  } else if (mil < scatterLine && p.idlePeasants + civ >= 500) {
    military_ =
      `Danger: only ${mil} soldiers guard ${civ} civilians — below the ${scatterLine} needed to hold the ${SCATTER_PCT()}% line. At the next dawn our unprotected peasants will scatter and walk away. Raise troops NOW to climb back above the line.`;
  } else if (bareRankNames(p).length > 0) {
    military_ =
      `Our ${bareRankNames(p).join(", ")} stand BARE — no hired blade at that rank or a cheaper one in the same arm. Damage walks light → medium → heavy and empties each rank before the next, so every blow that reaches those ranks lands on our own people, and dead regulars are the one loss we never get back. Hire sellswords in that arm, at that rank or below it, before the next raid.`;
  } else {
    military_ =
      `${mil} under arms, stamina ${p.army.stamina}/${STAMINA.MAX}, and ${xpNote}. A sound force — a fight with a realm within ${XP_EVEN_BAND_PCT()}% of your ranking score pays full experience, and beating a stronger one pays ${XP_PUNCH_UP()}; punching far below you costs XP and loot.`;
  }

  // ── Economic ───────────────────────────────────────────────────────────
  const rates = productionRates(p);
  const worst = (Object.entries(rates) as [Resource, number][]).sort((a, b) => a[1] - b[1])[0];
  const upkeep = foodUpkeepPerTurn(p);
  let economic: string;
  if (p.starving) {
    economic =
      "THE GRANARIES ARE EMPTY — production, research, taxes, growth, and attacks are all frozen. Nothing else matters: buy food at the Grand Bazaar or assign farmers this instant. Recovery takes one fed tick.";
  } else if (rates.food < upkeep) {
    economic =
      `We are eating into our stores — food yields ${rates.food.toFixed(0)}/turn against ${upkeep.toFixed(0)}/turn eaten. Assign more farmers (The Grange takes any number) or buy food before the granaries run dry and the empire freezes.`;
  } else if (p.workers.researchers > 0 && !p.research?.activeField) {
    economic =
      `${p.workers.researchers} scholars sit in the Collegium studying NOTHING — with no field chosen the turn banks no points at all, so their work is not slow, it is thrown away. Choose any field (Research) and it starts landing next turn.`;
  } else {
    const tax = Math.round(p.taxRate * 100);
    economic =
      `Our thinnest yield is ${worst[0]} at ${worst[1].toFixed(0)}/turn — raise its building or assign more workers (there is no cap). Tax sits at ${tax}%: lower it to pour effort into production, raise it to bank gold for war. Statecraft research softens that trade-off.`;
  }

  // ── Population ─────────────────────────────────────────────────────────
  const vacant = vacantHousing(p);
  const perDay = popPerDay(p);
  let population: string;
  if (vacant < perDay) {
    population =
      `Housing is the bottleneck: ${perDay} settlers arrive each dawn but only ${vacant} beds stand empty — the other ${perDay - vacant} find no roof and walk on, lost forever. Raise Hearthsteads ahead of the crowd; arrivals are never queued.`;
  } else if (perDay <= 5) {
    population =
      `Growth is a trickle at ${perDay}/day. ${GROWTH_RULE()} ${vacant} beds stand ready.`;
  } else {
    population =
      `${perDay} settlers arrive daily with ${vacant} beds free — healthy growth. Keep building housing a step ahead of the curve so no settler is ever turned away, and raise your production buildings to quicken the flow.`;
  }

  return { defensive, military: military_, economic, population };
}

/** The Council Chamber's bulleted counsel — several short, numbered advises per
 *  advisor, drawn from the same live figures as the one-line advisorReport
 *  (which the top-of-page banners and the API keep using). */
/**
 * One line of a councillor's counsel. `covers` names the banner (see
 * components/AdvisorAlerts) that says the same thing louder: while that banner
 * is up, its full warning heads the card and this line is dropped, so the card
 * never says one thing twice.
 */
export interface CounselLine {
  text: string;
  covers?: string;
}
export interface AdvisorCounsel {
  defensive: CounselLine[];
  military: CounselLine[];
  economic: CounselLine[];
  population: CounselLine[];
}

/**
 * The council's standing counsel: read from this empire's own numbers, most
 * pressing first. Not warnings — the banners are those — but the next thing
 * worth doing in each councillor's charge, said with the figures that make it
 * true for THIS realm rather than any realm.
 */
/** What the council can see beyond the empire's own walls. All optional: a
 *  caller with only the Player still gets every line that needs nothing more. */
export interface CounselContext {
  tick: number;
  /** The Bazaar's order book — this empire's caravans are read from it. */
  orders?: MarketOrder[];
  /** This empire's clan, if it has one. */
  clan?: Clan;
}

export function advisorCounsel(p: Player, ctx?: CounselContext): AdvisorCounsel {
  const civ = civilians(p);
  const mil = military(p);
  const pop = totalPopulation(p);
  const wallLvl = level(p, "walls");
  const wallBonus = wallBonusAtLevel(wallLvl) * 100;
  const n = (x: number) => Math.floor(x).toLocaleString("en-US");
  const say = (text: string, covers?: string): CounselLine => ({ text, covers });

  // ── Defensive ──
  const defensive: CounselLine[] = [];
  if (wallLvl === 0) {
    defensive.push(say(`Not one course of stone rings the town — raise The Walls; even a Timber Palisade makes every defender +${WALL_EDGE_PCT()}% harder to kill, and walls draw up to +${WALL_SETTLERS_MAX()} settlers a day.`));
  } else if (p.wallIntegrity < 1) {
    defensive.push(say(`${theWallName(p)} stands at ${Math.round(p.wallIntegrity * 100)}% — its bonus is cut to +${Math.round(wallBonus * p.wallIntegrity)}% and it draws fewer settlers. Repair costs only ${WALL_REPAIR_PCT()}% of the damage.`, p.wallIntegrity < 0.6 ? "walls" : undefined));
  } else {
    defensive.push(say(`${theWallName(p)} holds firm — +${Math.round(wallBonus)}% to every defender. Further levels add wall health (harder to batter down), not a bigger edge.`));
  }
  const countersBuilt = Object.values(p.army.siegeCounters ?? {}).reduce((a, b) => a + b, 0);
  defensive.push(say(
    countersBuilt === 0
      ? "Your Battlements stand empty — no Tower Catapults, Springalds or Fire Pots. A besieger's engines would work unanswered (Siege Works → The Battlements)."
      : `${n(countersBuilt)} pieces stand in your Battlements. Fire Pots, Boiling Oil and Rocks are spent as they are used — restock after every siege.`,
  ));
  // Gold: only "loose" gold is at risk, and banking only helps while the vault has room.
  const vault = Math.floor(shelterCapacity(p, "counting_house") * buildingIntegrity(p, "counting_house"));
  const room = Math.max(0, vault - p.bankedGold);
  if (p.gold > 10_000) {
    if (level(p, "counting_house") === 0) {
      defensive.push(say(`${n(p.gold)} gold lies in the open and you have no Counting House to bank it in. Build one — a raid takes loose gold first.`));
    } else if (room > 0) {
      defensive.push(say(`${n(p.gold)} gold lies loose and the Counting House has room for ${n(Math.min(room, p.gold))} more — bank it before a raid finds it.`));
    } else {
      defensive.push(say(`The Counting House is full (${n(vault)} banked) and ${n(p.gold)} gold still lies loose. Spend it, or raise the Counting House to shelter more.`));
    }
  }
  if (p.army.scouts === 0 && pop >= SCATTERING.EXEMPT_BELOW_POPULATION) {
    defensive.push(say("You have no scouts of your own. Scouts make your realm harder to spy on and show you an enemy before you march — a few from the Ranger's Lodge go a long way."));
  }

  // ── Military ──
  const militaryB: CounselLine[] = [];
  const scatterLine = Math.ceil(SCATTERING.TROOP_RATIO * civ);
  if (pop < SCATTERING.EXEMPT_BELOW_POPULATION) {
    militaryB.push(say(`Under ${n(SCATTERING.EXEMPT_BELOW_POPULATION)} people your peasants never scatter. Past that, you need soldiers equal to ${SCATTER_PCT()}% of your civilians — plan for it now.`));
  } else if (mil < scatterLine) {
    militaryB.push(say(`Only ${n(mil)} soldiers guard ${n(civ)} civilians — below the ${n(scatterLine)} the ${SCATTER_PCT()}% line demands.`, "scatter"));
  } else {
    const spare = mil - scatterLine;
    militaryB.push(say(`${n(mil)} under arms against a guard line of ${n(scatterLine)} — ${n(spare)} to spare before the peasants grow restless.`));
  }
  const bunks = Math.floor(level(p, "muster_hall") * TROOPS_PER_MUSTER_HALL * buildingIntegrity(p, "muster_hall")) - mil - mercMilitary(p.army.mercenaries);
  if (bunks <= 0) {
    militaryB.push(say("The Muster Halls are full — not one more soldier or sellsword can be raised until you build or repair them."));
  } else if (bunks < 50) {
    militaryB.push(say(`Only ${n(bunks)} bunks left in the Muster Halls — raise another before your next levy.`));
  }
  if (p.army.stamina < 40) {
    militaryB.push(say(`Stamina ${p.army.stamina}/${STAMINA.MAX} — the army is spent and swings weak. Resting costs food, not turns: buy back the points before you march.`));
  } else if (troopTotal(p.army.footmen) + troopTotal(p.army.archers) + troopTotal(p.army.cavalry) > 0) {
    militaryB.push(say(`Stamina ${p.army.stamina}/${STAMINA.MAX} — fit to march. Beating a stronger realm pays ${XP_PUNCH_UP()}.`));
  }
  if (p.army.experiencePoints > 0) {
    militaryB.push(say(`Veterancy: +${(veterancyBonus(p.army.experiencePoints) * 100).toFixed(1)}% power and health. Every enemy who falls to you earns it; every veteran of yours who dies takes a share of it with him.`));
  }
  const bare = bareRankNames(p);
  if (bare.length > 0) {
    militaryB.push(say(`Your ${bare.join(", ")} stand bare — hire sellswords in that arm at that rank or below.`, "bare-arms"));
  }
  const regs = troopTotal(p.army.footmen) + troopTotal(p.army.archers) + troopTotal(p.army.cavalry);
  if (regs > 0) {
    const cap = Math.floor(regs * MERCENARIES.CAP_RATIO);
    const hired = mercTroops(p.army.mercenaries);
    if (hired < cap / 2) {
      militaryB.push(say(`Your regulars could command ${n(cap)} sellswords and you have ${n(hired)}. Hired blades die in your soldiers' place, eat their own food, and cost only gold.`));
    }
  }
  const engCap = engineerCap(p);
  const gear = Object.values(p.army.siegeGear ?? {}).reduce((a, b) => a + b, 0);
  if (gear > 0 && p.army.siegeEngineers === 0) {
    militaryB.push(say(`You own ${n(gear)} siege engines and no engineers to crew them — they will not fire. Your regulars allow up to ${n(engCap)} engineers.`));
  }

  // ── Economic ──
  const rates = productionRates(p);
  const upkeep = foodUpkeepPerTurn(p);
  const economic: CounselLine[] = [];
  if (p.starving) {
    economic.push(say("The granaries are empty.", "starving"));
  } else if (rates.food < upkeep) {
    const turnsLeft = Math.floor(p.resources.food / Math.max(1, upkeep - rates.food));
    economic.push(say(`Food runs ${n(rates.food)}/turn against ${n(upkeep)}/turn eaten — about ${n(turnsLeft)} turns until the granaries are empty. Assign farmers or buy at the Bazaar.`));
  } else {
    economic.push(say(`Food holds: ${n(rates.food)}/turn grown against ${n(upkeep)}/turn eaten. Every worker eats a labourer's ration on top of a person's — add farmers as you add workers.`));
  }
  if (!p.starving) {
    const yields = (Object.entries(rates) as [Resource, number][]).filter(([r]) => r !== "food");
    const zero = yields.filter(([, v]) => v === 0).map(([r]) => r);
    if (zero.length > 0) {
      economic.push(say(`Nothing is coming in of ${zero.join(", ")} — assign workers (and raise the building) if you mean to build with it.`));
    } else if (yields.length > 0) {
      const worst = yields.sort((a, b) => a[1] - b[1])[0];
      economic.push(say(`The thinnest yield is ${worst[0]} at ${n(worst[1])}/turn — raise its building or assign more workers there.`));
    }
  }
  const taxPct = Math.round(p.taxRate * 100);
  const tax = taxIncomePerTurn(p);
  economic.push(say(
    taxPct >= 70
      ? `Tax at ${taxPct}% brings ${n(tax)} gold/turn but cuts every worker's output by ${taxPct}%. Statecraft makes the same rate yield more.`
      : taxPct <= 20
        ? `Tax at ${taxPct}% brings only ${n(tax)} gold/turn — your workers produce near their best, but the treasury is thin.`
        : `Tax at ${taxPct}% brings ${n(tax)} gold/turn. Higher banks war-gold, lower lifts production; Statecraft makes the same rate yield more.`,
  ));
  if (p.workers.researchers > 0 && p.research?.activeField) {
    const name = RESEARCH_FIELDS.find((f) => f.id === p.research.activeField)?.name ?? p.research.activeField;
    economic.push(say(`Your scholars study ${name} at ${n(researchRate(p))} points a turn.`));
  } else if (p.workers.researchers === 0 && level(p, "collegium") > 0) {
    economic.push(say("The Collegium stands but no scholars work in it — research is the one gain no raider can take."));
  }
  const surplus = (Object.entries(p.resources) as [Resource, number][]).sort((a, b) => b[1] - a[1])[0];
  if (surplus[1] > 50000) {
    economic.push(say(`${n(surplus[1])} ${surplus[0]} sits loose in the stores — raiders take loose goods. Bank it or send caravans to the Bazaar.`));
  }

  // ── Population ──
  const vacant = vacantHousing(p);
  const perDay = popPerDay(p);
  const population: CounselLine[] = [];
  if (vacant < perDay) {
    population.push(say(`Housing is the bottleneck: ${n(perDay)} settlers a day, ${n(vacant)} beds free.`, "housing"));
  } else {
    const days = Math.floor(vacant / Math.max(1, perDay));
    population.push(say(`${n(perDay)} settlers arrive daily with ${n(vacant)} beds free — room for about ${n(days)} more day${days === 1 ? "" : "s"} of growth.`));
  }
  if (p.idlePeasants > 0) {
    const idleAlarm = p.idlePeasants >= HOUSING_PER_HEARTHSTEAD || p.idlePeasants === civ;
    population.push(say(`${n(p.idlePeasants)} peasants stand idle — idle hands produce nothing. Assign them in the Assignment Hall.`, idleAlarm ? "idle" : undefined));
  }
  if (perDay < POP_GROWTH.MAX) {
    population.push(say(GROWTH_RULE()));
  }
  const spyCap = covertCap(p, "spy");
  if (level(p, "shadow_guild") > 0 && p.army.spies < spyCap / 4) {
    population.push(say(`Your Shadow Guild could keep ${n(spyCap)} spies and holds ${n(p.army.spies)}. Spies and scouts count as people, so they guard your rank as well as serve.`));
  }

  // ── The wider world (needs the context) ──
  if (ctx) {
    const mine = (ctx.orders ?? []).filter((o) => o.sellerId === p.id && o.remaining > 0);
    const onRoad = mine.filter((o) => (o.arrivesAtTick ?? 0) > ctx.tick);
    const atStall = mine.filter((o) => (o.arrivesAtTick ?? 0) <= ctx.tick);
    if (onRoad.length > 0) {
      const next = Math.min(...onRoad.map((o) => o.arrivesAtTick!)) - ctx.tick;
      economic.push(say(`${onRoad.length} caravan${onRoad.length === 1 ? " is" : "s are"} on the road to the Bazaar — the first arrives in ${next} turn${next === 1 ? "" : "s"}.`));
    }
    const DAY = Math.round((24 * 60) / TURN_MINUTES);
    const stale = atStall.filter((o) => ctx.tick - (o.arrivesAtTick ?? o.createdTick) > DAY);
    if (stale.length > 0) {
      const o = stale.sort((a, b) => b.remaining - a.remaining)[0];
      economic.push(say(`${n(o.remaining)} ${o.resource} has sat unsold at ${n(o.pricePerUnit)} gold each for over a day — the price is above what buyers will pay. Recall it or list it cheaper.`));
    }
    const idleMerchants = p.workers.merchants - mine.length;
    if (idleMerchants > 0 && surplus[1] > 20000) {
      economic.push(say(`${n(idleMerchants)} merchant${idleMerchants === 1 ? " stands" : "s stand"} idle while ${n(surplus[1])} ${surplus[0]} sits in the stores — each merchant leads one caravan.`));
    }

    // Clan: the military councillor speaks for the war, the defensive for the alliance.
    const c = ctx.clan;
    if (!c) {
      if (pop >= SCATTERING.EXEMPT_BELOW_POPULATION) {
        defensive.push(say("You stand alone. A clan shares a store, answers raids on its members with revenge, and can take the age together on the clan crown."));
      }
    } else {
      const wars = c.wars ?? [];
      if (wars.length > 0) {
        const kills = wars.reduce((a, w) => a + (w.regularKills ?? 0), 0);
        const losses = wars.reduce((a, w) => a + (w.regularLosses ?? 0), 0);
        militaryB.push(say(`${c.name} is at war on ${wars.length} front${wars.length === 1 ? "" : "s"} — ${n(kills)} enemy regulars slain against ${n(losses)} of ours. Every regular counts toward the war's score.`));
      }
      if ((c.buildings?.storageLevel ?? 0) === 0) {
        defensive.push(say(`${c.name} has no clan storehouse yet — goods kept there are beyond any raider's reach. Raise it together.`));
      }
    }

    // Standing orders and queues — the Steward's own charge.
    if (p.premium) {
      const orders = p.standingOrders?.length ?? 0;
      const builds = p.buildQueue?.length ?? 0;
      const studies = p.researchQueue?.length ?? 0;
      if (orders === 0 && builds === 0 && studies === 0) {
        population.push(say("Your Charter's Steward sits idle — no orders, no build queue, no research queue. Give it a standing order and it works while you sleep."));
      } else {
        population.push(say(`The Steward holds ${orders} standing order${orders === 1 ? "" : "s"} (of ${STEWARD_QUEUE_CAP}), ${builds} building${builds === 1 ? "" : "s"} and ${studies} stud${studies === 1 ? "y" : "ies"} in queue.`));
      }
    }
  }

  return { defensive, military: militaryB, economic, population };
}

// ── "What does the next level give me?" (Buildings page) ─────────────────────

const PRODUCER_WORD: Partial<Record<BuildingId, string>> = {
  grange: "farmer",
  masons_quarry: "quarryman",
  deepvein_mine: "miner",
  sawyers_mill: "lumberjack",
  market_square: "merchant",
  collegium: "scholar",
  shadow_guild: "spy",
  rangers_lodge: "scout",
};

const STORAGE_WORD: Partial<Record<BuildingId, string>> = {
  granary: "food",
  timberyard: "wood",
  masons_yard: "stone",
  ironhold: "ore",
  counting_house: "gold",
};

const TIER_WORD = ["", "light", "medium", "heavy"];
const num = (n: number) => Math.round(n).toLocaleString("en-US");

/**
 * A plain-English promise of what raising this building one level delivers —
 * "20 → 40 farmer jobs", "sheltered gold 40,000 → 60,000", etc. Returns null
 * at max level.
 */
export function buildingUpgradeBenefit(p: Player, id: BuildingId): string | null {
  const cur = level(p, id);
  const next = cur + 1;
  if (next > maxLevel(id)) return null;

  // Resource producers: the level lifts each worker's output (workers uncapped).
  const word = PRODUCER_WORD[id];
  if (word && (id === "grange" || id === "masons_quarry" || id === "deepvein_mine" || id === "sawyers_mill")) {
    return `each ${word} produces ${workerOutputAtLevel(cur)} → ${workerOutputAtLevel(next)}/turn (before tax & bonuses)`;
  }

  // The other unit halls — uncapped too; the level makes each unit BETTER.
  if (word) {
    if (id === "market_square") {
      return `each caravan carries ${num(cur * CARAVAN_CAPACITY_PER_MARKET_LEVEL)} → ${num(next * CARAVAN_CAPACITY_PER_MARKET_LEVEL)} goods and reaches the Bazaar in ${caravanDeliveryTurns(cur)} → ${caravanDeliveryTurns(next)} turns (merchants unlimited)`;
    }
    if (id === "collegium") {
      return `each scholar makes ${researchOutputAtLevel(cur)} → ${researchOutputAtLevel(next)} research/turn (scholars unlimited)`;
    }
    if (id === "rangers_lodge") {
      return `unlocks ${SCOUT_OPS.find((o) => o.level === next)?.name ?? "no new mission"}; your missions need ${Math.round(next * SCOUTING.LODGE_RELIEF * 100)}% fewer scouts, and your realm is harder to scout and to spy on`;
    }
    if (id === "shadow_guild") {
      return `unlocks ${SPY_OPS.find((o) => o.level === next)?.name ?? "no new mission"}; every spy does more on every mission`;
    }
    return `each ${word} grows more effective`;
  }

  const stored = STORAGE_WORD[id];
  if (stored) {
    return `shelters ${stored} ${num(shelterAtLevel(id, cur))} → ${num(shelterAtLevel(id, next))} from raiders`;
  }

  if (id === "hearthstead") return `housing for ${num(cur * HOUSING_PER_HEARTHSTEAD)} → ${num(next * HOUSING_PER_HEARTHSTEAD)} people`;
  if (id === "muster_hall") return `bunks for ${num(cur * TROOPS_PER_MUSTER_HALL)} → ${num(next * TROOPS_PER_MUSTER_HALL)} troops`;

  if (id === "drill_yard") return `lets you arm ${TIER_WORD[next]} footmen`;
  if (id === "fletchers_range") return `lets you arm ${TIER_WORD[next]} archers`;
  if (id === "knights_stables") return `lets you raise ${TIER_WORD[next]} cavalry`;
  if (id === "forge" || id === "armoury") {
    const what = id === "forge" ? "attack" : "defence";
    return `+${Math.round(cur * WARWORKS_BONUS_PER_LEVEL * 100)}% → +${Math.round(next * WARWORKS_BONUS_PER_LEVEL * 100)}% ${what} for every regular you field`;
  }

  if (id === "walls") {
    // The edge is flat for any standing wall; what a level buys is health.
    const edge = Math.round(wallBonusAtLevel(next) * 100);
    return cur === 0
      ? `every defender +${edge}% harder to kill, behind a wall of ${num(wallHealthAtLevel(next))} health`
      : `wall health ${num(wallHealthAtLevel(cur))} → ${num(wallHealthAtLevel(next))} (the +${edge}% defence edge stays as it is)`;
  }

  if (id === "war_foundry") {
    // A level can unlock a piece for each half of siege at once.
    const steps = WAR_FOUNDRY_LADDER.filter((s) => s.level === next);
    if (steps.length === 0) return null;
    return `unlocks ${steps
      .map((s) => `${s.name} (${s.side === "offense" ? "Siege Train" : "Battlements"})`)
      .join(" and ")}`;
  }
  return null;
}

/** What a field is worth at a level, in that field's own terms. Most fields
 *  add EFFECT_PER_LEVEL a level; the rest are read from their own constants. */
function researchEffectAt(field: ResearchField, lvl: number): string {
  const pct = (x: number) => Math.round(x * 100);
  switch (field) {
    case "free_companies":
      return `−${pct(lvl * researchEffect("free_companies"))}% hire price`;
    case "granarycraft":
      return `+${pct(lvl * researchEffect("granarycraft"))}% sheltered`;
    case "kings_roads":
      return `−${pct(lvl * KINGS_ROADS.TROOP_COST_PER_LEVEL)}% training cost, −${pct(lvl * KINGS_ROADS.DELIVERY_PER_LEVEL)}% road time`;
    case "merchants_charter":
      return `Bazaar fee ${pct(Math.max(0, MARKET_FEE - lvl * MERCHANTS_CHARTER.FEE_PER_LEVEL))}%`;
    case "medicine":
      return `${pct(lvl * MEDICINE.RECOVER_PER_LEVEL)}% of the fallen saved`;
    default:
      return `+${pct(lvl * researchEffect(field))}%`;
  }
}

/** Research: what this field does now, and at its next level. */
export function researchLevelEffect(field: ResearchField, curLevel: number): string {
  const cur = researchEffectAt(field, curLevel);
  if (curLevel >= MAX_FIELD_LEVEL) return `Mastered — the full ${cur} is yours.`;
  return `Now ${cur} → ${researchEffectAt(field, curLevel + 1)} at level ${curLevel + 1}.`;
}

// ── Raid history (the ladder's war record) ──────────────────────────────────

export interface AttackRecord {
  attackerId: string;
  attackerName: string;
  mode: string;
  tick: number;
  /** The defender opened the gates rather than fight. */
  yielded: boolean;
}

/** Every empire's recent attackers, keyed by defender and newest-first.
 *
 *  Public knowledge by design: these are exactly the facts the battle feed
 *  already shows the whole realm (who hit whom, when, in what mode) — just
 *  gathered per defender so the ladder can show who is being fed upon. No
 *  troop composition, no loot, no army strength leaks through here.
 *
 *  Bounded by the battle log itself, which keeps the last 300 reports world-
 *  wide; in a very busy age that may not reach the full window. */
export function attacksByDefender(
  battles: import("./types").BattleReport[],
  currentTick: number,
  windowTicks: number,
): Map<string, AttackRecord[]> {
  const out = new Map<string, AttackRecord[]>();
  for (const b of battles) {
    if (currentTick - b.tick > windowTicks) continue;
    const list = out.get(b.defenderId) ?? [];
    list.push({
      attackerId: b.attackerId,
      attackerName: b.attackerName,
      mode: b.mode,
      tick: b.tick,
      yielded: !!b.yielded,
    });
    out.set(b.defenderId, list);
  }
  // world.battles is stored newest-first, but don't rely on it — the caller
  // renders "how long ago", which must be monotonic.
  for (const list of out.values()) list.sort((a, b) => b.tick - a.tick);
  return out;
}

/** Collapse a defender's attackers into one row per aggressor, worst first. */
export function summarizeAttackers(
  records: AttackRecord[],
): { attackerId: string; attackerName: string; times: number; lastTick: number }[] {
  const by = new Map<string, { attackerId: string; attackerName: string; times: number; lastTick: number }>();
  for (const r of records) {
    const seen = by.get(r.attackerId);
    if (seen) {
      seen.times += 1;
      seen.lastTick = Math.max(seen.lastTick, r.tick);
    } else {
      by.set(r.attackerId, {
        attackerId: r.attackerId,
        attackerName: r.attackerName,
        times: 1,
        lastTick: r.tick,
      });
    }
  }
  return [...by.values()].sort((a, b) => b.times - a.times || b.lastTick - a.lastTick);
}


/**
 * "3h ago" from a TURN number. One implementation for the whole app — this had
 * grown three near-identical copies with slightly different wording, which is
 * how "2w ago" and "14d ago" end up on the same screen.
 */
export function ticksAgo(tick: number, nowTick: number): string {
  const mins = Math.max(0, nowTick - tick) * TURN_MINUTES;
  if (mins < 2) return "just now";
  if (mins < 60) return `${Math.floor(mins)}m ago`;
  const h = Math.floor(mins / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d ago`;
  if (d < 31) return `${Math.floor(d / 7)}w ago`;
  if (d < 365) return `${Math.floor(d / 30)}mo ago`;
  return `${Math.floor(d / 365)}y ago`;
}
