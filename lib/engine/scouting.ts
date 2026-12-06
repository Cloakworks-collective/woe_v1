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
  type ResearchField,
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
  type CovertData,
  type CovertFact,
  type CovertRecord,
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

/** What each mission brings back, as figures. Every figure passes through the
 *  reader here, once, when the scouts look; `scoutFacts` only words them. */
function read(opId: string, t: Player, r: Reader): CovertData {
  const a = t.army;
  const tiers = (c: TroopCounts) => [r.count(c.light), r.count(c.medium), r.count(c.heavy)];
  const each = <K extends string>(ids: readonly K[], f: (k: K) => number) =>
    Object.fromEntries(ids.map((k) => [k, f(k)])) as Record<string, number>;

  switch (opId) {
    case "survey_resources": {
      const held: Record<string, number> = {};
      const out: Record<string, number> = {};
      for (const k of RESOURCES) {
        held[k] = r.count(t.resources[k] + (t.bankedResources?.[k] ?? 0));
        out[k] = Math.min(held[k], r.count(unstored(t, k)));
      }
      return { held, out };
    }

    case "survey_gold": {
      const held = r.count(t.gold + t.bankedGold);
      return { held, reach: Math.min(held, r.count(unbankedGold(t))) };
    }

    case "map_army":
      return {
        footmen: tiers(a.footmen),
        archers: tiers(a.archers),
        cavalry: tiers(a.cavalry),
        sellswords: r.count(mercTroops(a.mercenaries)),
        stamina: r.count(a.stamina, 100),
        scouts: r.count(a.scouts + a.mercenaries.scouts),
      };

    case "map_buildings":
      return {
        levels: each(BUILDING_GROUPS.flatMap(([, ids]) => ids), (id) => r.level(level(t, id), maxLevel(id))),
        hearthsteads: r.count(level(t, "hearthstead")),
      };

    case "map_population": {
      const idle = r.count(t.idlePeasants);
      const work = each(ROLES.map(([role]) => role), (role) => r.count(t.workers[role as WorkerRole]));
      const arms = r.count(military(t));
      const shadow = r.count(a.spies + a.scouts);
      return { idle, work, arms, shadow };
    }

    case "map_veterancy":
      return {
        line: Math.round(veterancyBonus(a.experiencePoints) * 1000 * r.near()) / 10,
        engineers: Math.round(veterancyBonus(a.siegeExperiencePoints) * 1000 * r.near()) / 10,
      };

    case "map_research":
      return {
        levels: each(RESEARCH_DISCIPLINES.flatMap((d) => d.fields), (f) => r.level(researchLevel(t, f as ResearchField), MAX_FIELD_LEVEL)),
      };

    case "map_siege": {
      const train = (Object.keys(a.siegeGear) as SiegeGearType[]).filter((g) => a.siegeGear[g] > 0);
      // Read in the order the scouts always have: each engine, then its wear.
      const gear: Record<string, number> = {};
      const sound: Record<string, number> = {};
      for (const g of train) {
        gear[g] = Math.max(1, r.count(a.siegeGear[g]));
        sound[g] = r.count((a.siegeGearIntegrity[g] ?? 1) * 100, 100);
      }
      return { gear, sound, engineers: r.count(a.siegeEngineers) };
    }

    case "map_defences": {
      const pieces = (Object.keys(a.siegeCounters) as CounterType[]).filter((c) => a.siegeCounters[c] > 0);
      const walls = r.level(level(t, "walls"), maxLevel("walls"));
      const soundness = r.count(t.wallIntegrity * 100, 100);
      const masonry = r.count(wallHealth(t) * t.wallIntegrity);
      const yard = r.level(level(t, "war_foundry"), maxLevel("war_foundry"));
      const counters: Record<string, number> = {};
      const counterSound: Record<string, number> = {};
      for (const c of pieces) {
        counters[c] = Math.max(1, r.count(a.siegeCounters[c]));
        if (SIEGE_COUNTERS[c].group === "engine") counterSound[c] = r.count((a.siegeCounterIntegrity[c] ?? 1) * 100, 100);
      }
      return { walls, soundness, masonry, yard, counters, counterSound };
    }

    case "map_orders": {
      // The two flags were always read first.
      const sally = r.flag(Boolean(a.sortieEnabled));
      const potsHeld = r.flag(Boolean(a.firePotsHeld));
      return {
        trebuchet: r.list(ranked(a.trebuchetOrder, TREBUCHET_ORDER)),
        bombard: r.list(ranked(a.bombardOrder, BOMBARD_ORDER)),
        aim: r.choice(a.townAim ?? "random", keys(TOWN_AIMS)),
        archers: r.choice(a.archerOrder ?? "stand", keys(ARCHER_ORDERS)),
        sally,
        sallyTarget: r.choice(a.sallyOrder ?? "both", keys(SALLY_ORDERS)),
        catapults: r.choice(a.catapultOrder ?? "duel", keys(CATAPULT_ORDERS)),
        potsHeld,
        pots: r.list(ranked(a.firePotOrder, FIRE_POT_ORDER)),
        watch: r.choice(a.scoutOrder ?? "balanced", keys(SCOUT_ORDERS)),
        parapet: r.list(ranked(a.parapetOrder, PARAPET_ORDER)),
      };
    }
  }
  return {};
}

/** The margins a party of this reliability reports with. */
function marginsFor(reliability: number) {
  const pct = Math.round(Math.max(0, 1 - reliability) * 100);
  return { number: pct > 0 ? `±${pct}%` : undefined, reading: pct > 0 ? `${100 - pct}% sure` : undefined };
}

/** A scout report's lines, worded from its figures. */
export function scoutFacts(opId: string, d: CovertData, reliability: number): CovertFact[] {
  const { number: num, reading: sure } = marginsFor(reliability);
  const n = (k: string) => (d[k] as number) ?? 0;
  const map = (k: string) => (d[k] as Record<string, number>) ?? {};
  const list = (k: string) => (d[k] as string[]) ?? [];

  switch (opId) {
    case "survey_resources":
      return RESOURCES.map((k) => ({
        label: title(k), value: fmt(map("held")[k] ?? 0), note: `${fmt(map("out")[k] ?? 0)} outside the storehouse`, margin: num,
      }));

    case "survey_gold":
      return [
        { label: "Gold held", value: fmt(n("held")), margin: num },
        { label: "Safe in the vault", value: fmt(n("held") - n("reach")), margin: num },
        { label: "Within a raider's reach", value: fmt(n("reach")), margin: num },
      ];

    case "map_army": {
      const arm = (label: string, k: string): CovertFact => {
        const [light = 0, medium = 0, heavy = 0] = (d[k] as number[]) ?? [];
        return {
          group: "The battle line", label, value: fmt(light + medium + heavy),
          note: `${fmt(light)} light · ${fmt(medium)} medium · ${fmt(heavy)} heavy`, margin: num,
        };
      };
      return [
        arm("Footmen", "footmen"),
        arm("Archers", "archers"),
        arm("Cavalry", "cavalry"),
        { group: "Beside them", label: "Sellswords", value: fmt(n("sellswords")), note: "hired blades, in the line", margin: num },
        { group: "Beside them", label: "Stamina", value: `${n("stamina")} / 100`, margin: num },
        { group: "Beside them", label: "Scouts on watch", value: fmt(n("scouts")), note: "they make every mission harder", margin: num },
      ];
    }

    case "map_buildings": {
      const name = (id: BuildingId) => CIVILIAN_BUILDINGS.find((b) => b.id === id)?.name ?? title(id);
      return [
        ...BUILDING_GROUPS.flatMap(([group, ids]) =>
          ids.map((id) => ({ group, label: name(id), value: `Level ${map("levels")[id] ?? 0}`, margin: sure })),
        ),
        { group: "Homes", label: "Hearthsteads", value: fmt(n("hearthsteads")), margin: num },
      ];
    }

    case "map_population": {
      const work = ROLES.map(([role, label]) => ({ label, n: map("work")[role] ?? 0 }));
      const all = n("idle") + n("arms") + n("shadow") + work.reduce((s, w) => s + w.n, 0);
      return [
        { group: "The realm", label: "All their people", value: fmt(all), margin: num },
        { group: "The realm", label: "Under arms", value: fmt(n("arms")), note: "troops and engineers", margin: num },
        { group: "The realm", label: "Spies and scouts", value: fmt(n("shadow")), margin: num },
        { group: "At work", label: "Idle peasants", value: fmt(n("idle")), margin: num },
        ...work.map((w) => ({ group: "At work", label: w.label, value: fmt(w.n), margin: num })),
      ];
    }

    case "map_veterancy":
      return [
        { label: "The battle line", value: `+${n("line").toFixed(1)}%`, note: "added to attack and defence", margin: num },
        { label: "The engineers", value: `+${n("engineers").toFixed(1)}%`, note: "added to every engine they crew", margin: num },
      ];

    case "map_research":
      return RESEARCH_DISCIPLINES.flatMap((disc) =>
        disc.fields.map((f) => ({
          group: disc.name.replace(/^\S+\s/, ""),
          label: RESEARCH_FIELDS.find((x) => x.id === f)?.name ?? title(f),
          value: `Level ${map("levels")[f] ?? 0}`,
          margin: sure,
        })),
      );

    case "map_siege": {
      const train = Object.keys(map("gear")) as SiegeGearType[];
      return [
        ...(train.length
          ? train.map((g) => ({
              group: "The siege train", label: title(g), value: fmt(map("gear")[g]),
              note: `${map("sound")[g] ?? 100}% sound`, margin: num,
            }))
          : [{ group: "The siege train", label: "Engines", value: "none at all", note: "nothing to bombard with" }]),
        { group: "The crews", label: "Engineers", value: fmt(n("engineers")), margin: num },
      ];
    }

    case "map_defences": {
      const pieces = Object.keys(map("counters")) as CounterType[];
      return [
        { group: "The wall", label: "Walls", value: `Level ${n("walls")}`, margin: sure },
        { group: "The wall", label: "Soundness", value: `${n("soundness")}%`, margin: num },
        { group: "The wall", label: "Masonry standing", value: fmt(n("masonry")), note: "health", margin: num },
        { group: "The wall", label: "Engine Yard", value: `Level ${n("yard")}`, margin: sure },
        ...(pieces.length
          ? pieces.map((c) => ({
              group: "On the Battlements", label: SIEGE_COUNTERS[c].name, value: fmt(map("counters")[c]),
              note: c in map("counterSound") ? `${map("counterSound")[c]}% sound` : undefined,
              margin: num,
            }))
          : [{ group: "On the Battlements", label: "Battlements", value: "bare", note: "no engine, work or store" }]),
      ];
    }

    case "map_orders": {
      const targets = (k: string) => list(k).map((x) => TREBUCHET_TARGETS[x as keyof typeof TREBUCHET_TARGETS]?.name ?? x).join(" → ");
      const named = <T extends Record<string, { name: string }>>(table: T, k: string) => table[d[k] as keyof T]?.name ?? String(d[k] ?? "");
      const sally = Boolean(d.sally);
      const attack = "When they attack";
      const defend = "When they are attacked";
      return [
        { group: attack, label: "Trebuchets, castle attack", value: targets("trebuchet"), margin: sure },
        { group: attack, label: "Trebuchets, bombardment", value: targets("bombard"), margin: sure },
        { group: attack, label: "Aim in the town", value: named(TOWN_AIMS, "aim"), margin: sure },
        { group: attack, label: "Archers, if you sally", value: named(ARCHER_ORDERS, "archers"), margin: sure },
        { group: defend, label: "Sally", value: sally ? "They ride out" : "Gates shut", margin: sure },
        { group: defend, label: "Sally target", value: named(SALLY_ORDERS, "sallyTarget"), note: sally ? undefined : "only if the gates open", margin: sure },
        { group: defend, label: "Tower Catapults", value: named(CATAPULT_ORDERS, "catapults"), margin: sure },
        { group: defend, label: "Fire Pots", value: d.potsHeld ? "Held back" : "Thrown", margin: sure },
        { group: defend, label: "Fire Pots thrown at", value: list("pots").map(title).join(" → "), margin: sure },
        { group: defend, label: "Scouts' watch", value: named(SCOUT_ORDERS, "watch"), note: "what their scouts guard hardest against spies", margin: sure },
        { group: defend, label: "Parapet manned", value: list("parapet").map((c) => SIEGE_COUNTERS[c as CounterType]?.name ?? c).join(" → "), margin: sure },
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
  /** Which of the three tellings. */
  tale: number;
  /** A refusal: the turns offered and the least the scouts would ride for. */
  asked?: number;
  min?: number;
  reliability?: number;
  /** The figures the scouts brought back; see `scoutFacts`. */
  data?: CovertData;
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
  const roll = (three: readonly unknown[]) => Math.floor(rng() * three.length);
  const minimum = scoutMinimumTurns(op, sent, scout);

  if (turns < minimum) {
    return { outcome: "refused", turnsSpent: wasted(turns, held), tale: roll(REFUSALS), asked: turns, min: minimum };
  }

  // Turns past the cap buy nothing, so they are not taken.
  const given = Math.min(turns, minimum * SCOUTING.TURNS_CAP_MULTIPLE);
  const needed = scoutsNeeded(target, scout, given / minimum - 1, beacon);
  const swing = (rng() * 2 - 1) * SCOUTING.SWING;
  const reliability = Math.min(1, sent / needed + swing);

  if (reliability < SCOUTING.MIN_RELIABILITY) {
    return { outcome: "failed", turnsSpent: wasted(given, held), tale: roll(FAILURES) };
  }

  const tale = roll(OPENINGS[op.id] ?? ["Your scouts report."]);
  return { outcome: "report", turnsSpent: given, reliability, tale, data: read(op.id, target, reader(reliability, rng)) };
}

/** A scout record's words: the tidings line, the telling and the lines. */
export function scoutText(r: CovertRecord, opName: string): { detail: string; story: string; facts: CovertFact[] } {
  const tale = r.tale ?? 0;
  const lost = r.turnsSpent;
  if (r.outcome === "refused") {
    return {
      detail: `The scouts refused to ride for ${r.asked ?? lost} turns. ${lost} turns wasted.`,
      story: fill(REFUSALS[tale] ?? REFUSALS[0], { scouts: r.sent, min: r.min ?? 0, lost, target: r.targetName }),
      facts: [],
    };
  }
  if (r.outcome === "failed") {
    return {
      detail: `${opName}: the scouts came back from ${r.targetName} with nothing. ${lost} turns spent.`,
      story: fill(FAILURES[tale] ?? FAILURES[0], { lost, target: r.targetName }),
      facts: [],
    };
  }
  const reliability = r.reliability ?? 1;
  const openings = OPENINGS[r.opId] ?? ["Your scouts report."];
  return {
    detail: `${opName}: the scouts are back from ${r.targetName}. Reliability ${Math.round(reliability * 100)}%.`,
    story: fill(openings[tale] ?? openings[0], { target: r.targetName }),
    facts: scoutFacts(r.opId, r.data ?? {}, reliability),
  };
}
