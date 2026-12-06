// Scouting — the rule, the report, and the words it is told in.
//
// One rule covers every mission (constants in SCOUTING, covertBalance.ts):
//
//   the SIZE of the realm, and how well it is watched, set the scouts needed;
//   the DIFFICULTY of the mission sets the turns each scout costs;
//   the share of the need you actually sent sets how far to trust the report.
//
// The ruler picks a mission, a number of scouts and a number of turns. Too few
// turns and the scouts refuse to go. Too few scouts and they come back with
// nothing. In between they bring a report whose every line can be wrong by the
// margin printed beside it. Nobody is ever caught.
//
// Pure — RNG injected.

import {
  ARCHER_ORDERS,
  BOMBARD_ORDER,
  CATAPULT_ORDERS,
  CIVILIAN_BUILDINGS,
  FIRE_POT_ORDER,
  MAX_FIELD_LEVEL,
  PARAPET_ORDER,
  RACES,
  SCOUT_ORDERS,
  RESEARCH_DISCIPLINES,
  RESEARCH_FIELDS,
  SALLY_ORDERS,
  SCOUTING,
  SIEGE_COUNTERS,
  TOWN_AIMS,
  TREBUCHET_ORDER,
  TREBUCHET_TARGETS,
  maxLevel,
  ranked,
  type BuildingId,
  type CounterType,
  type CovertOpMeta,
} from "../constants";
import { fmt } from "../format";
import { unbankedGold, unstored } from "./combat/loot";
import { wallHealth } from "./combat/walls";
import type { Rng } from "./rng";
import {
  level,
  mercTroops,
  military,
  researchLevel,
  totalPopulation,
  veterancyBonus,
  type CovertFact,
  type Player,
  type Resource,
  type SiegeGearType,
  type TroopCounts,
  type WorkerRole,
} from "./types";

// ─── The rule ───────────────────────────────────────────────────────────────

/** Round up, forgiving the last bit of float error: 25 × 3,000 ÷ 4,500 × 1.5
 *  is 25, not 26. */
export const up = (x: number) => Math.ceil(x - 1e-9);

/** Agents a realm of this size takes to read or to rob, before its watch:
 *  steep for small realms, nearly flat for large ones. Shared with spying. */
export function realmNeed(target: Player): number {
  const people = totalPopulation(target);
  return Math.max(
    SCOUTING.SCOUTS_AT_LEAST,
    (SCOUTING.SCOUTS_AT_MOST * people) / (people + SCOUTING.POP_HALF),
  );
}

const lodgeLevels = (p: Player) => Math.min(SCOUTING.LODGE_LEVELS_COUNTED, level(p, "rangers_lodge"));

/** How hard a realm is to read, 1 to 2: its scouts, its Lodge, its Pathfinding. */
export function scoutWatch(target: Player, beacon = 0): number {
  const w = SCOUTING.WATCH;
  const scouts = (target.army.scouts + target.army.mercenaries.scouts) * RACES[target.race].scout;
  const own =
    1 +
    (w.SCOUTS_MAX * scouts) / (scouts + w.SCOUTS_HALF) +
    w.PER_LODGE_LEVEL * lodgeLevels(target) +
    w.PER_RESEARCH_LEVEL * researchLevel(target, "pathfinding");
  // The clan's Beacon widens every member's watch, on top of their own.
  return own * (1 + beacon);
}

/** The fewest turns a party of this size will ride for. */
export function scoutMinimumTurns(op: CovertOpMeta, scouts: number, scout: Player): number {
  const relief = 1 - SCOUTING.RESEARCH_RELIEF * researchLevel(scout, "pathfinding");
  return Math.max(1, up(scouts * SCOUTING.TURNS_PER_LEVEL * op.level * relief));
}

/**
 * Scouts a fully reliable report takes. `turnsOver` is how far the turns given
 * run past the minimum, as a share of it (0 = the bare minimum, 1 = double);
 * the surplus stands in for scouts, reaching EXTRA_TURNS_RELIEF in full at the
 * cap on turns (SCOUTING.TURNS_CAP_MULTIPLE).
 */
export function scoutsNeeded(target: Player, scout: Player, turnsOver = 0, beacon = 0): number {
  const size = realmNeed(target);
  const lodge = 1 - SCOUTING.LODGE_RELIEF * lodgeLevels(scout);
  const room = SCOUTING.TURNS_CAP_MULTIPLE - 1; // how far past the minimum turns are taken
  const used = room > 0 ? Math.min(1, Math.max(0, turnsOver) / room) : 0;
  const patience = 1 - SCOUTING.EXTRA_TURNS_RELIEF * used;
  return Math.max(1, up(size * scoutWatch(target, beacon) * lodge * patience));
}

/** What a refusal or a failed mission costs, never more than is held. */
const wasted = (turns: number, held: number) =>
  Math.min(held, Math.max(SCOUTING.WASTED.TURNS, Math.ceil(turns * SCOUTING.WASTED.SHARE)));

// ─── The words ──────────────────────────────────────────────────────────────
// Three tellings of every mission, one picked by the dice and filed with the
// report. Fixed text: the figures fill the fields, nothing is composed.

const OPENINGS: Record<string, [string, string, string]> = {
  survey_resources: [
    "We counted the wagons at {target}'s storehouses from first light to last, and lost count only twice.",
    "A carter of {target} hauls grain for his lord and gossip for anyone with a coin. We had a coin.",
    "Their yards are stacked in plain sight. We sat on the hill, ate our bread, and wrote down what we saw.",
  ],
  survey_gold: [
    "A clerk of {target} talked over his ale. He will not remember it; we wrote it all down.",
    "We watched {target}'s treasury gate from dawn to dusk. Chests went in. Fewer came out.",
    "Their tax-gatherers count aloud. We stood in the queue behind them and counted along.",
  ],
  map_army: [
    "We counted {target}'s banners at the morning muster, and their cook-fires at night to be sure.",
    "Our riders shadowed {target}'s camp for three days. They drill at dawn and grumble at dusk.",
    "We sold apples at {target}'s gate and counted every man who bought one. Soldiers are always hungry.",
  ],
  map_buildings: [
    "We walked {target}'s streets as pedlars, and nobody looks twice at a pedlar. Here is every roof.",
    "From the ridge above {target} a town lays itself out like a map. We drew it.",
    "A mason of {target} boasts about his work to anyone who buys the second jug. We bought three.",
  ],
  map_population: [
    "We counted heads at {target}'s market, at the well, and at the church door on the holy day.",
    "A census taker's satchel went missing in {target}. It is back now, and none the lighter.",
    "We followed {target}'s people to their work each morning. They keep regular hours, bless them.",
  ],
  map_veterancy: [
    "We watched {target}'s soldiers at drill. You can tell old hands by how little they hurry.",
    "A veteran of {target} showed us his scars for a cup of wine, and told us whose scars were older.",
    "We counted the notches on their shields and the grey in their beards. Both tell the truth.",
  ],
  map_research: [
    "A scholar of {target} was freer with his tongue than his masters would like.",
    "We read what {target}'s students carry in their satchels. Their handwriting is appalling.",
    "The lamps of {target}'s Collegium burn late. We climbed up and looked in at the windows.",
  ],
  map_siege: [
    "We found {target}'s engine park behind a hedge they think is tall enough. It is not.",
    "Engines are hard to hide and harder to move quietly. We followed the ruts in {target}'s road.",
    "A carpenter of {target} was proud of his work and showed us round the yard himself.",
  ],
  map_defences: [
    "We walked the length of {target}'s wall by night and paced it out, tower by tower.",
    "From the hills above {target} the works on the wall were plain to see. We counted them twice.",
    "A mason who built for {target} sold us his memory of it, and a rough drawing for a little extra.",
  ],
  map_orders: [
    "We lay under {target}'s wall and heard the captains give the watch its orders, word for word.",
    "A sergeant of {target} repeats his orders aloud so he will not forget them. We were grateful.",
    "We watched {target}'s garrison drill for a week and marked what they practise and what they skip.",
  ],
};

const REFUSALS: [string, string, string] = [
  "The scouts will not ride. For a party of {scouts} on this errand they want at least {min} turns, and that is only the least they will saddle for; more buys a surer report. {lost} turns were wasted in the arguing.",
  "Your scoutmaster shook his head. \"{scouts} riders, on that errand, in that time? At least {min} turns, my lord, and better with more.\" {lost} turns went on the quarrel.",
  "They unsaddled and sat down. A party of {scouts} needs {min} turns at the very least for this, they say, and longer would serve you better. {lost} turns were lost while they said it.",
];

const FAILURES: [string, string, string] = [
  "The scouts came back with nothing worth telling. {target} is too large and too watchful for so few. {lost} turns were spent.",
  "Our riders were turned from every road into {target} and saw only hedges. Send more of them next time. {lost} turns were spent.",
  "Too few eyes for {target}: what they saw, they could not make sense of, and they would not swear to any of it. {lost} turns were spent.",
];

const fill = (text: string, fields: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (_, k: string) => String(fields[k] ?? ""));

/** The scoutmaster's own verdict on a report, by how reliable it is. */
export function scoutTrust(reliability: number): { band: "sure" | "good" | "rough" | "poor"; line: string } {
  const pct = Math.round(reliability * 100);
  if (pct >= Math.round(SCOUTING.TRUST_BANDS.SURE * 100)) return { band: "sure", line: "We stake our lives on every word." };
  if (pct >= Math.round(SCOUTING.TRUST_BANDS.GOOD * 100)) return { band: "good", line: "We are sure of most of this." };
  if (pct >= Math.round(SCOUTING.TRUST_BANDS.ROUGH * 100)) return { band: "rough", line: "Take this as a rough guide and no more." };
  return { band: "poor", line: "We saw little and guessed much. Do not trust this." };
}

// ─── Reading a realm, imperfectly ───────────────────────────────────────────

/**
 * How a party of a given reliability reports what it saw.
 *
 *   a NUMBER   is off by up to (1 − reliability), high or low;
 *   a READING  (a level, an order, a yes or no) is right with a chance equal
 *              to the reliability and otherwise wrong: a level one step out,
 *              a choice some other choice, a list with two neighbours swapped.
 *
 * Every line carries the margin that applies to it.
 */
function reader(reliability: number, rng: Rng) {
  const off = Math.max(0, 1 - reliability);
  const pct = Math.round(off * 100);
  const wrong = () => off > 0 && rng() < off;
  const margins = {
    number: pct > 0 ? `±${pct}%` : undefined,
    reading: pct > 0 ? `${100 - pct}% sure` : undefined,
  };
  /** A factor within the margin: 1 when the report is fully reliable. */
  const near = () => 1 + (rng() * 2 - 1) * off;
  const count = (v: number, max = Infinity) => Math.min(max, Math.max(0, Math.round(v * near())));
  return {
    margins,
    count,
    near,
    level(v: number, max: number): number {
      if (!wrong()) return v;
      if (v <= 0) return Math.min(max, 1);
      if (v >= max) return max - 1;
      return rng() < 0.5 ? v - 1 : v + 1;
    },
    choice<T extends string>(v: T, options: readonly T[]): T {
      const others = options.filter((o) => o !== v);
      return wrong() && others.length ? others[Math.floor(rng() * others.length)] : v;
    },
    flag(v: boolean): boolean {
      return wrong() ? !v : v;
    },
    list<T>(order: readonly T[]): T[] {
      const out = [...order];
      if (wrong() && out.length > 1) {
        const i = Math.floor(rng() * (out.length - 1));
        [out[i], out[i + 1]] = [out[i + 1], out[i]];
      }
      return out;
    },
  };
}

type Reader = ReturnType<typeof reader>;

const title = (id: string) => id.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const RESOURCES: Resource[] = ["food", "wood", "stone", "ore"];
const ROLES: [WorkerRole, string][] = [
  ["farmers", "Farmers"],
  ["lumberjacks", "Lumberjacks"],
  ["quarrymen", "Quarrymen"],
  ["miners", "Miners"],
  ["merchants", "Merchants"],
  ["researchers", "Researchers"],
];
const BUILDING_GROUPS: [string, BuildingId[]][] = [
  ["Producers", ["grange", "sawyers_mill", "masons_quarry", "deepvein_mine"]],
  ["Storehouses", ["granary", "timberyard", "masons_yard", "ironhold", "counting_house"]],
  ["Halls", ["market_square", "collegium", "shadow_guild", "rangers_lodge"]],
];

/** What each mission brings back. Every figure passes through the reader. */
function gather(opId: string, t: Player, r: Reader): CovertFact[] {
  const num = r.margins.number;
  const sure = r.margins.reading;
  const a = t.army;

  switch (opId) {
    case "survey_resources":
      return RESOURCES.map((k) => {
        const held = r.count(t.resources[k] + (t.bankedResources?.[k] ?? 0));
        const outside = Math.min(held, r.count(unstored(t, k)));
        return { label: title(k), value: fmt(held), note: `${fmt(outside)} outside the storehouse`, margin: num };
      });

    case "survey_gold": {
      const held = r.count(t.gold + t.bankedGold);
      const reach = Math.min(held, r.count(unbankedGold(t)));
      return [
        { label: "Gold held", value: fmt(held), margin: num },
        { label: "Safe in the vault", value: fmt(held - reach), margin: num },
        { label: "Within a raider's reach", value: fmt(reach), margin: num },
      ];
    }

    case "map_army": {
      const arm = (label: string, c: TroopCounts): CovertFact => {
        const light = r.count(c.light), medium = r.count(c.medium), heavy = r.count(c.heavy);
        return {
          group: "The battle line", label, value: fmt(light + medium + heavy),
          note: `${fmt(light)} light · ${fmt(medium)} medium · ${fmt(heavy)} heavy`, margin: num,
        };
      };
      return [
        arm("Footmen", a.footmen),
        arm("Archers", a.archers),
        arm("Cavalry", a.cavalry),
        { group: "Beside them", label: "Sellswords", value: fmt(r.count(mercTroops(a.mercenaries))), note: "hired blades, in the line", margin: num },
        { group: "Beside them", label: "Stamina", value: `${r.count(a.stamina, 100)} / 100`, margin: num },
        { group: "Beside them", label: "Scouts on watch", value: fmt(r.count(a.scouts + a.mercenaries.scouts)), note: "they make every mission harder", margin: num },
      ];
    }

    case "map_buildings": {
      const name = (id: BuildingId) => CIVILIAN_BUILDINGS.find((b) => b.id === id)?.name ?? title(id);
      return [
        ...BUILDING_GROUPS.flatMap(([group, ids]) =>
          ids.map((id) => ({ group, label: name(id), value: `Level ${r.level(level(t, id), maxLevel(id))}`, margin: sure })),
        ),
        { group: "Homes", label: "Hearthsteads", value: fmt(r.count(level(t, "hearthstead"))), margin: num },
      ];
    }

    case "map_population": {
      const idle = r.count(t.idlePeasants);
      const work = ROLES.map(([role, label]) => ({ label, n: r.count(t.workers[role]) }));
      const arms = r.count(military(t));
      const shadow = r.count(a.spies + a.scouts);
      const all = idle + arms + shadow + work.reduce((s, w) => s + w.n, 0);
      return [
        { group: "The realm", label: "All their people", value: fmt(all), margin: num },
        { group: "The realm", label: "Under arms", value: fmt(arms), note: "troops and engineers", margin: num },
        { group: "The realm", label: "Spies and scouts", value: fmt(shadow), margin: num },
        { group: "At work", label: "Idle peasants", value: fmt(idle), margin: num },
        ...work.map((w) => ({ group: "At work", label: w.label, value: fmt(w.n), margin: num })),
      ];
    }

    case "map_veterancy": {
      const line = (points: number) => `+${(veterancyBonus(points) * 100 * r.near()).toFixed(1)}%`;
      return [
        { label: "The battle line", value: line(a.experiencePoints), note: "added to attack and defence", margin: num },
        { label: "The engineers", value: line(a.siegeExperiencePoints), note: "added to every engine they crew", margin: num },
      ];
    }

    case "map_research":
      return RESEARCH_DISCIPLINES.flatMap((d) =>
        d.fields.map((f) => ({
          group: d.name.replace(/^\S+\s/, ""),
          label: RESEARCH_FIELDS.find((x) => x.id === f)?.name ?? title(f),
          value: `Level ${r.level(researchLevel(t, f), MAX_FIELD_LEVEL)}`,
          margin: sure,
        })),
      );

    case "map_siege": {
      const train = (Object.keys(a.siegeGear) as SiegeGearType[]).filter((g) => a.siegeGear[g] > 0);
      return [
        ...(train.length
          ? train.map((g) => ({
              group: "The siege train", label: title(g), value: fmt(Math.max(1, r.count(a.siegeGear[g]))),
              note: `${r.count((a.siegeGearIntegrity[g] ?? 1) * 100, 100)}% sound`, margin: num,
            }))
          : [{ group: "The siege train", label: "Engines", value: "none at all", note: "nothing to bombard with" }]),
        { group: "The crews", label: "Engineers", value: fmt(r.count(a.siegeEngineers)), margin: num },
      ];
    }

    case "map_defences": {
      const pieces = (Object.keys(a.siegeCounters) as CounterType[]).filter((c) => a.siegeCounters[c] > 0);
      return [
        { group: "The wall", label: "Walls", value: `Level ${r.level(level(t, "walls"), maxLevel("walls"))}`, margin: sure },
        { group: "The wall", label: "Soundness", value: `${r.count(t.wallIntegrity * 100, 100)}%`, margin: num },
        { group: "The wall", label: "Masonry standing", value: fmt(r.count(wallHealth(t) * t.wallIntegrity)), note: "health", margin: num },
        { group: "The wall", label: "Engine Yard", value: `Level ${r.level(level(t, "war_foundry"), maxLevel("war_foundry"))}`, margin: sure },
        ...(pieces.length
          ? pieces.map((c) => ({
              group: "On the Battlements", label: SIEGE_COUNTERS[c].name, value: fmt(Math.max(1, r.count(a.siegeCounters[c]))),
              note: SIEGE_COUNTERS[c].group === "engine" ? `${r.count((a.siegeCounterIntegrity[c] ?? 1) * 100, 100)}% sound` : undefined,
              margin: num,
            }))
          : [{ group: "On the Battlements", label: "Battlements", value: "bare", note: "no engine, work or store" }]),
      ];
    }

    case "map_orders": {
      const targets = (order: readonly (keyof typeof TREBUCHET_TARGETS)[]) =>
        r.list(order).map((x) => TREBUCHET_TARGETS[x].name).join(" → ");
      const sally = r.flag(Boolean(a.sortieEnabled));
      const held = r.flag(Boolean(a.firePotsHeld));
      const attack = "When they attack";
      const defend = "When they are attacked";
      return [
        { group: attack, label: "Trebuchets, castle attack", value: targets(ranked(a.trebuchetOrder, TREBUCHET_ORDER)), margin: sure },
        { group: attack, label: "Trebuchets, bombardment", value: targets(ranked(a.bombardOrder, BOMBARD_ORDER)), margin: sure },
        { group: attack, label: "Aim in the town", value: TOWN_AIMS[r.choice(a.townAim ?? "random", keys(TOWN_AIMS))].name, margin: sure },
        { group: attack, label: "Archers, if you sally", value: ARCHER_ORDERS[r.choice(a.archerOrder ?? "stand", keys(ARCHER_ORDERS))].name, margin: sure },
        { group: defend, label: "Sally", value: sally ? "They ride out" : "Gates shut", margin: sure },
        { group: defend, label: "Sally target", value: SALLY_ORDERS[r.choice(a.sallyOrder ?? "both", keys(SALLY_ORDERS))].name, note: sally ? undefined : "only if the gates open", margin: sure },
        { group: defend, label: "Tower Catapults", value: CATAPULT_ORDERS[r.choice(a.catapultOrder ?? "duel", keys(CATAPULT_ORDERS))].name, margin: sure },
        { group: defend, label: "Fire Pots", value: held ? "Held back" : "Thrown", margin: sure },
        { group: defend, label: "Fire Pots thrown at", value: r.list(ranked(a.firePotOrder, FIRE_POT_ORDER)).map(title).join(" → "), margin: sure },
        { group: defend, label: "Scouts' watch", value: SCOUT_ORDERS[r.choice(a.scoutOrder ?? "balanced", keys(SCOUT_ORDERS))].name, note: "what their scouts guard hardest against spies", margin: sure },
        { group: defend, label: "Parapet manned", value: r.list(ranked(a.parapetOrder, PARAPET_ORDER)).map((c) => SIEGE_COUNTERS[c].name).join(" → "), margin: sure },
      ];
    }
  }
  return [];
}

const keys = <T extends object>(o: T) => Object.keys(o) as (keyof T & string)[];

// ─── The mission ────────────────────────────────────────────────────────────

export interface ScoutOutcome {
  outcome: "report" | "refused" | "failed";
  turnsSpent: number;
  /** One line for the tidings. */
  detail: string;
  /** The telling, picked from three and filed as it was told. */
  story: string;
  reliability?: number;
  facts?: CovertFact[];
}

/**
 * Send `sent` scouts with `turns` against `target`. Decides refusal, failure
 * or a report; spends nothing itself, and says what to spend.
 */
export function scoutMission(
  op: CovertOpMeta,
  scout: Player,
  target: Player,
  sent: number,
  turns: number,
  rng: Rng,
  beacon = 0,
): ScoutOutcome {
  const held = scout.spyTurnsAvailable;
  const pick = <T,>(three: readonly T[]) => three[Math.floor(rng() * three.length)];
  const minimum = scoutMinimumTurns(op, sent, scout);

  if (turns < minimum) {
    const lost = wasted(turns, held);
    return {
      outcome: "refused",
      turnsSpent: lost,
      detail: `The scouts refused to ride for ${turns} turns. ${lost} turns wasted.`,
      story: fill(pick(REFUSALS), { scouts: sent, min: minimum, lost, target: target.name }),
    };
  }

  // Turns past the cap buy nothing, so they are not taken.
  const given = Math.min(turns, minimum * SCOUTING.TURNS_CAP_MULTIPLE);
  const needed = scoutsNeeded(target, scout, given / minimum - 1, beacon);
  const swing = (rng() * 2 - 1) * SCOUTING.SWING;
  const reliability = Math.min(1, sent / needed + swing);

  if (reliability < SCOUTING.MIN_RELIABILITY) {
    const lost = wasted(given, held);
    return {
      outcome: "failed",
      turnsSpent: lost,
      detail: `${op.name}: the scouts came back from ${target.name} with nothing. ${lost} turns spent.`,
      story: fill(pick(FAILURES), { lost, target: target.name }),
    };
  }

  const story = fill(pick(OPENINGS[op.id] ?? ["Your scouts report."]), { target: target.name });
  return {
    outcome: "report",
    turnsSpent: given,
    reliability,
    story,
    facts: gather(op.id, target, reader(reliability, rng)),
    detail: `${op.name}: the scouts are back from ${target.name}. Reliability ${Math.round(reliability * 100)}%.`,
  };
}
