// Spying — the rule, the work, and the two reports it files.
//
// A spy mission is a scouting mission with knives (constants in SPYING,
// covertBalance.ts). The ruler picks a mission, how many spies and how many
// turns:
//
//   the realm's SIZE and its WATCH set how many spies full strength takes;
//   the mission's LEVEL sets the turns each spy costs and how many are caught;
//   the Shadow Guild sets what one spy does, and Tradecraft multiplies it.
//
// Too few turns and they refuse. So few that more than half would be caught
// and they refuse. Otherwise they go: a thin party does a small share of its
// work and loses most of its people, and one caught spy names the sender.
//
// Pure — RNG injected. `spyMission` changes the two players it is handed, which
// are the caller's own copies.

import {
  MAX_FIELD_LEVEL,
  MAX_BUILDING_LEVEL,
  RACES,
  REGULAR_SPY_POWER,
  RESEARCH_FIELDS,
  SCOUT_ORDERS,
  SIEGE_COUNTERS,
  SIEGE_DESTROYED_BELOW,
  SIEGE_GEAR,
  SPYING,
  TURNS_PER_DAY,
  UNREST,
  type CounterType,
  type CovertOpId,
  type CovertOpMeta,
  type ResearchField,
  type ScoutOrder,
} from "../constants";
import { fmt } from "../format";
import { plunderGold, plunderResource, unbankedGold, unstored } from "./combat/loot";
import { settleMercenaries } from "./combat/model";
import { wallHealth } from "./combat/walls";
import { rollCount, type Rng } from "./rng";
import { realmNeed, up } from "./scouting";
import {
  EngineError,
  bankedRes,
  level,
  researchLevel,
  type CovertFact,
  type CovertSeal,
  type Player,
  type Resource,
  type SiegeGearType,
} from "./types";
import { rebuiltOnRules } from "../constants/rules";

// ─── The rule ───────────────────────────────────────────────────────────────

const scoutsOnWatch = (p: Player) => (p.army.scouts + p.army.mercenaries.scouts) * RACES[p.race].scout;
const scoutOrder = (p: Player): ScoutOrder => p.army.scoutOrder ?? "balanced";
const guards = (order: ScoutOrder, op: CovertOpId) => (SCOUT_ORDERS[order].guards as readonly string[]).includes(op);

/** How hard a realm is to spy on for one mission, 1 to SPYING.WATCH.MAX: its
 *  scouts (counted by their standing order), its Lodge and its Pathfinding. */
export function spyWatch(target: Player, op: CovertOpId, beacon = 0): number {
  const w = SPYING.WATCH;
  const scouts = scoutsOnWatch(target);
  const order = scoutOrder(target);
  const focus = order === "balanced" ? 1 : guards(order, op) ? w.FOCUS : w.OFF_FOCUS;
  const own = Math.min(
    w.MAX,
    1 +
      ((w.SCOUTS_MAX * scouts) / (scouts + w.SCOUTS_HALF)) * focus +
      w.PER_LODGE_LEVEL * level(target, "rangers_lodge") +
      w.PER_RESEARCH_LEVEL * researchLevel(target, "pathfinding"),
  );
  // The clan's Beacon widens every member's watch, past the realm's own ceiling.
  return own * (1 + beacon);
}

/** Spies that make a party full strength against this realm on this mission. */
export function spiesNeeded(op: CovertOpMeta, target: Player, beacon = 0): number {
  return Math.max(1, up(realmNeed(target) * spyWatch(target, op.id, beacon)));
}

/** The fewest turns a party of this size will go for. */
export function spyMinimumTurns(op: CovertOpMeta, spies: number): number {
  return Math.max(1, up(spies * SPYING.TURNS_PER_LEVEL * op.level));
}

/** What turns above the minimum buy: more power, and fewer caught. */
export function spyPatience(turns: number, minimum: number): { power: number; deaths: number } {
  const p = SPYING.PATIENCE;
  const extra = Math.min(p.MAX_MULTIPLE, Math.max(1, turns / minimum)) - 1;
  return { power: 1 + p.POWER * extra, deaths: Math.max(0, 1 - p.DEATHS * extra) };
}

/** What ONE spy does on a mission at full strength, by the sender's Guild
 *  level, before Tradecraft. Goods, gold, health, hours, scouts or a chance. */
export function spyWork(op: CovertOpId, guild: number): number {
  const w = SPYING.WORK[op as keyof typeof SPYING.WORK] as { floor?: number; steep?: number; top?: number; spiesEach?: number };
  // Written as "so many spies each" where the top is not a round number.
  const top = w.spiesEach ? 1 / (w.spiesEach * (1 + SPYING.TRADECRAFT_PER_LEVEL * MAX_FIELD_LEVEL)) : w.top;
  if (top !== undefined) return top * (SPYING.LINE_START + ((1 - SPYING.LINE_START) * guild) / MAX_BUILDING_LEVEL);
  return (w.floor ?? 0) + (w.steep ?? 0) * guild * guild;
}

const tradecraft = (p: Player) => 1 + SPYING.TRADECRAFT_PER_LEVEL * researchLevel(p, "tradecraft");

/** The share of a party that would be caught, before the dice. */
function shareCaught(
  op: CovertOpMeta,
  attacker: Player,
  defender: Player,
  strength: number,
  patience: number,
  atWar: boolean,
): number {
  const d = SPYING.DEATHS;
  const base = d.PER_LEVEL * op.level + d.SHORTFALL * Math.max(0, 1 - strength);
  const hunted = scoutOrder(defender) === "hunt" ? SPYING.WATCH.HUNT : 1;
  return Math.min(1, (base * patience * (atWar ? d.WAR : 1) * hunted) / tradecraft(attacker));
}

const wasted = (turns: number, held: number) =>
  Math.min(held, Math.max(SPYING.WASTED.TURNS, Math.ceil(turns * SPYING.WASTED.SHARE)));

// ─── The words ──────────────────────────────────────────────────────────────
// Three tellings of every mission for the ruler who sent it, and three for the
// one who suffered it. Fixed text; the figures fill the fields.

type Three = [string, string, string];

const SENT: Record<string, Three> = {
  torch_stores: [
    "A dropped lantern, a dry summer, a careless watchman. {target} will be a long while working out which.",
    "We left {target}'s yards brighter than we found them. You could read by the glow from the next valley.",
    "Tar, tinder and a fair wind. {target}'s storemen woke to find the night had been busy.",
  ],
  steal_resources: [
    "{target}'s carters will swear the wagons were full when they left. So they were.",
    "We borrowed a few carts from {target} and filled them at their own yards. They even helped us load.",
    "A forged order, a tired clerk, an open gate. {target}'s goods walked out by the front door.",
  ],
  steal_gold: [
    "{target}'s treasurer counts his chests each morning. Tomorrow's count will spoil his breakfast.",
    "Gold is heavy, but it complains less than a prisoner. We carried what we could out of {target}.",
    "The lock on {target}'s strongroom cost a fortune. The man who holds the key cost rather less.",
  ],
  sabotage_walls: [
    "We dug where {target}'s masons would rather we had not. The wall is still standing; it is no longer standing straight.",
    "A wall is only as good as what is under it. Under {target}'s there is now a good deal less.",
    "Water, patience and a few picks. {target}'s footings will remember us every time it rains.",
  ],
  sabotage_siege: [
    "A sawn beam looks like any other beam until the arm is loaded. {target}'s engineers will learn which were ours.",
    "We visited {target}'s engine park with saws and oil of vitriol, and left it a quieter place.",
    "Ropes fray, pins shear, timbers split. In {target}'s park they all did so on the same night.",
  ],
  sabotage_battlements: [
    "We went up {target}'s wall as labourers and came down having done a good day's damage.",
    "The engines on {target}'s towers were well guarded from below. Nobody thought to look at the men carrying the grease.",
    "A wedge here, a cut sinew there. {target}'s wall will find its teeth are loose when it next bites.",
  ],
  incite_unrest: [
    "A rumour costs nothing to start and a great deal to stop. {target}'s streets are full of them tonight.",
    "We paid for the ale and supplied the grievances. {target}'s people did the shouting themselves.",
    "Someone has been telling {target}'s people what their lord spends on wine. We may have had a hand in it.",
  ],
  sow_doubt: [
    "{target}'s scholars are arguing over a proof we slipped among their papers. It is wrong in a most interesting way.",
    "A few well-forged letters, and {target}'s Collegium now suspects itself of plagiarism. Work has stopped while they look into it.",
    "We swapped two pages in {target}'s great book. They will find the error, in time.",
  ],
  assassinate_scouts: [
    "{target}'s scouts watch the roads. Nobody was watching the scouts.",
    "A scout alone on a night post is a brave man and an easy one. {target} has fewer of both this morning.",
    "We went hunting the hunters in {target}'s woods, and the woods kept our secret.",
  ],
  steal_research: [
    "{target}'s scholars write everything down, which is the trouble with scholars.",
    "We spent a night in {target}'s Collegium with good candles and fast pens.",
    "A copyist in {target} earns very little. He earned a good deal more this week.",
  ],
};

const SUFFERED: Record<string, Three> = {
  torch_stores: [
    "Fire in the yards. By the time the bells rang it had the wind behind it.",
    "The storemen smelled smoke at midnight. By dawn there was a good deal less to store.",
    "Somebody set the yards alight, and it was no accident: three fires started at once.",
  ],
  steal_resources: [
    "The tally does not match the yards. Wagons left in the night that no clerk remembers sending.",
    "Thieves have been in the storehouses, with carts, and they were in no hurry.",
    "A forged order went through the gate last night, and a good many of our goods went with it.",
  ],
  steal_gold: [
    "The morning count came up short, and not by a little.",
    "Someone has been in the strongroom. The locks are whole; the chests are lighter.",
    "Gold is missing, my lord. The guards saw nothing, which is what they were paid to say.",
  ],
  sabotage_walls: [
    "The wall has settled overnight, and walls do not settle by themselves. Someone has been digging.",
    "Masons found fresh earth at the footings and a tunnel behind it.",
    "A stretch of the wall is leaning. We found picks at the base, and they are not ours.",
  ],
  sabotage_siege: [
    "Saboteurs have been in the engine park. Beams are sawn through and ropes are cut.",
    "The engineers went to grease the engines and found some of them in pieces.",
    "Half the park is firewood this morning. This was skilled work, done quietly.",
  ],
  sabotage_battlements: [
    "Someone has been at the engines on the wall. They went up as labourers, we think.",
    "The towers report damage that no storm did. Sinews cut, wedges driven, timbers split.",
    "The wall's own engines were got at in the night, under the noses of the men who serve them.",
  ],
  incite_unrest: [
    "There are crowds in the streets and somebody is paying for their ale.",
    "The people are angry about things they did not know yesterday. Someone has been telling them.",
    "Agitators in the market. The tax-gatherers have been turned away at three gates.",
  ],
  sow_doubt: [
    "The scholars have stopped work to argue. Someone has given them something to argue about.",
    "The Collegium is accusing itself of forgery, and the forgery is real. It is just not theirs.",
    "A false proof is going round the Collegium, and half of them believe it.",
  ],
  assassinate_scouts: [
    "Scouts did not come in from their posts this morning. We have found some of them.",
    "Murder on the night watch. Whoever did it knew where every post was.",
    "Our scouts were hunted in their own woods last night.",
  ],
  steal_research: [
    "Papers in the Collegium have been moved, and read. Nothing is missing but the secret.",
    "A copyist has left the city in a hurry and richer than he came.",
    "Someone spent a night among our books. They took nothing, and now they know what we know.",
  ],
};

const REFUSED_TURNS: Three = [
  "Your spies will not go. For a party of {spies} on this work they want at least {min} turns, and that is only the least they will go for; more time means more done and fewer caught. {lost} turns were wasted in the arguing.",
  "The guild master put down his cup. \"{spies} of mine, on that, in that time? At least {min} turns, my lord, and they would thank you for longer.\" {lost} turns went on the quarrel.",
  "Nobody moved. A party of {spies} needs {min} turns at the very least for this, they say, and patience keeps them alive. {lost} turns were lost while they said it.",
];

const REFUSED_DANGER: Three = rebuiltOnRules(() => ([
  `Your spies will not go. {target} is watched too closely for so few: more than ${Math.round(SPYING.DEATHS.REFUSE_ABOVE * 100)}% of them would not come home. Send more, give them longer, or look for a softer mark. {lost} turns were wasted.`,
  "The guild master shook his head. \"I will not send them to be hanged, my lord. Not that few, not into {target}.\" {lost} turns went on the argument.",
  "They drew lots and then refused to honour them. Too few for {target}, they say, and the odds of coming back are worse than even. {lost} turns were lost.",
]));

const fill = (text: string, fields: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (_, k: string) => String(fields[k] ?? ""));

// ─── The work ───────────────────────────────────────────────────────────────

const RESOURCES: Resource[] = ["food", "wood", "stone", "ore"];
const title = (id: string) => id.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

/** A figure short enough for a seal: 950, 7.5K, 407K, 1.2M. */
function compact(x: number): string {
  if (x < 1000) return String(Math.round(x));
  if (x < 10_000) return `${Math.round(x / 100) / 10}K`;
  if (x < 1_000_000) return `${Math.round(x / 1000)}K`;
  return `${Math.round(x / 100_000) / 10}M`;
}

/** What a mission did, in the shape both reports are built from. */
interface Work {
  /** The result at a glance, for the report's seal: a figure and what it counts. */
  seal: CovertSeal;
  /** One clause for the tidings: "120,000 goods burned". Empty when nothing was done. */
  did: string;
  /** The lines of the report, the same for both sides. */
  lines: CovertFact[];
  /** What the spies saw still standing as they left: the sender's alone, and
   *  only when the mission did some damage. A party that achieved nothing
   *  learned nothing. */
  left?: CovertFact[];
  resourcesDestroyed?: number;
  resourcesStolen?: number;
  gearDestroyed?: number;
}

/** Split `amount` across the entries of `stock` in proportion to what each holds. */
function shareOut<K extends string>(stock: Record<K, number>, amount: number): Record<K, number> {
  const total = (Object.values(stock) as number[]).reduce((a, b) => a + b, 0);
  const out = {} as Record<K, number>;
  for (const k of Object.keys(stock) as K[]) {
    out[k] = total > 0 ? Math.floor(stock[k] * Math.min(1, amount / total)) : 0;
  }
  return out;
}

/** Take up to `capacity` of the target's goods: everything outside first, then
 *  what is in the storehouses at one in SPYING.BANKED_SPIES. */
function takeGoods(target: Player, capacity: number) {
  const outside = Object.fromEntries(RESOURCES.map((r) => [r, unstored(target, r)])) as Record<Resource, number>;
  const loose = shareOut(outside, capacity);
  let spent = 0;
  for (const r of RESOURCES) { plunderResource(target, r, loose[r]); spent += loose[r]; }
  // What is left of the party's hands goes to the storehouses, slowly, and
  // only once the yards are bare.
  const bare = RESOURCES.every((r) => loose[r] >= Math.floor(outside[r]));
  const inside = { ...bankedRes(target) };
  const banked = shareOut(inside, bare ? Math.floor((capacity - spent) / SPYING.BANKED_SPIES) : 0);
  for (const r of RESOURCES) plunderResource(target, r, banked[r]);
  return { loose, banked };
}

/** Wreck engines of one kind: whole engines first, and what is left of the
 *  blow wears the rest. Returns how many were wrecked and the health used. */
function wreck(count: number, integrity: number, unitHealth: number, damage: number) {
  const each = unitHealth * integrity;
  if (count <= 0 || each <= 0 || damage <= 0) return { wrecked: 0, integrity, used: 0 };
  const wrecked = Math.min(count, Math.floor(damage / each));
  const left = count - wrecked;
  const spare = left > 0 ? Math.min(damage - wrecked * each, left * each) : 0;
  // The last of the blow is spread over the survivors as wear; it never wrecks
  // one by itself, so it stops at the line below which an engine is wreckage.
  const worn = left > 0 ? Math.max(SIEGE_DESTROYED_BELOW, integrity - spare / (left * unitHealth)) : integrity;
  return { wrecked, integrity: worn, used: wrecked * each + (integrity - worn) * left * unitHealth };
}

/** Run a blow through a park, lightest pieces first. */
function sabotage<T extends string>(
  park: Record<T, number>,
  integrity: Record<T, number>,
  health: (t: T) => number,
  name: (t: T) => string,
  damage: number,
): Work {
  const order = (Object.keys(park) as T[])
    .filter((t) => park[t] > 0 && health(t) > 0)
    .sort((a, b) => health(a) - health(b));
  const lines: CovertFact[] = [];
  let left = damage;
  let wrecked = 0;
  for (const t of order) {
    if (left <= 0) break;
    const before = integrity[t] ?? 1;
    const r = wreck(park[t], before, health(t), left);
    park[t] -= r.wrecked;
    integrity[t] = park[t] > 0 ? r.integrity : 1;
    left -= r.used;
    wrecked += r.wrecked;
    if (r.wrecked > 0 || r.integrity < before) {
      lines.push({
        label: name(t),
        value: r.wrecked > 0 ? `${fmt(r.wrecked)} wrecked` : "damaged",
        note: park[t] > 0 && r.integrity < before ? `the rest left ${Math.round(r.integrity * 100)}% sound` : undefined,
      });
    }
  }
  const standing = (Object.keys(park) as T[]).filter((t) => park[t] > 0);
  return {
    seal: { big: compact(wrecked), small: wrecked === 1 ? "engine wrecked" : "engines wrecked" },
    did: wrecked > 0 ? `${fmt(wrecked)} ${wrecked === 1 ? "engine" : "engines"} wrecked` : lines.length ? "engines damaged" : "",
    lines: lines.length ? lines : [{ label: "Engines", value: "none to break" }],
    left: lines.length
      ? standing.length
        ? standing.map((t) => ({ label: name(t), value: fmt(park[t]), note: `${Math.round((integrity[t] ?? 1) * 100)}% sound` }))
        : [{ label: "Engines", value: "none left" }]
      : undefined,
    gearDestroyed: wrecked,
  };
}

const hoursShort = (hours: number) => (hours >= 1 ? `${Math.round(hours)}h` : `${Math.max(1, Math.round(hours * 60))}m`);
const hoursText = (hours: number) => (hours >= 1 ? `${Math.round(hours)} ${Math.round(hours) === 1 ? "hour" : "hours"}` : `${Math.max(1, Math.round(hours * 60))} minutes`);

/** A lingering effect: add `hours` to what is outstanding, never past the cap. */
function linger(until: number | undefined, tick: number, hours: number): { until: number; hours: number } {
  const perHour = TURNS_PER_DAY / 24;
  const cap = tick + SPYING.LINGER_HOURS_MAX * perHour;
  const from = Math.max(until ?? 0, tick);
  const to = Math.min(cap, from + Math.max(1, Math.round(hours * perHour)));
  return { until: to, hours: (to - from) / perHour };
}

/** Do the mission's work. `amount` is what the whole party achieves, in the
 *  mission's own unit; `war` is the clan-war multiplier on breakage. */
function work(op: CovertOpId, attacker: Player, target: Player, amount: number, war: number, tick: number, rng: Rng): Work {
  switch (op) {
    case "torch_stores":
    case "steal_resources": {
      const steal = op === "steal_resources";
      const { loose, banked } = takeGoods(target, Math.floor(amount));
      let total = 0;
      const lines: CovertFact[] = [];
      for (const r of RESOURCES) {
        const got = loose[r] + banked[r];
        total += got;
        if (steal) attacker.resources[r] += got;
        if (got > 0) {
          lines.push({
            label: title(r),
            value: fmt(got),
            note: banked[r] > 0 ? `${fmt(banked[r])} of it from the storehouse` : "from outside the storehouse",
          });
        }
      }
      return {
        seal: { big: compact(total), small: steal ? "goods taken" : "goods burned" },
        did: total > 0 ? `${fmt(total)} goods ${steal ? "carried off" : "burned"}` : "",
        lines: lines.length ? lines : [{ label: "Goods", value: steal ? "nothing to carry" : "nothing to burn" }],
        left: total > 0
          ? RESOURCES.map((r) => ({
              label: title(r),
              value: fmt(unstored(target, r)),
              note: `and ${fmt(bankedRes(target)[r])} in the storehouse`,
            }))
          : undefined,
        ...(steal ? { resourcesStolen: total } : { resourcesDestroyed: total }),
      };
    }

    case "steal_gold": {
      const capacity = Math.floor(amount);
      const loose = Math.min(capacity, Math.floor(unbankedGold(target)));
      plunderGold(target, loose);
      const banked = Math.min(Math.floor((capacity - loose) / SPYING.BANKED_SPIES), Math.floor(target.bankedGold));
      plunderGold(target, banked);
      attacker.gold += loose + banked;
      return {
        seal: { big: compact(loose + banked), small: "gold taken" },
        did: loose + banked > 0 ? `${fmt(loose + banked)} gold carried off` : "",
        lines: loose + banked > 0
          ? [
              { label: "Gold", value: fmt(loose + banked) },
              { label: "From outside the vault", value: fmt(loose) },
              { label: "From the vault", value: fmt(banked) },
            ]
          : [{ label: "Gold", value: "nothing to carry" }],
        left: loose + banked > 0
          ? [{ label: "Gold", value: fmt(unbankedGold(target)), note: `and ${fmt(target.bankedGold)} in the vault` }]
          : undefined,
      };
    }

    case "sabotage_walls": {
      const health = wallHealth(target);
      const room = Math.max(0, target.wallIntegrity - SPYING.WALL_FLOOR) * health;
      const done = Math.min(amount * war, room);
      if (health > 0) target.wallIntegrity -= done / health;
      return {
        seal: { big: compact(done), small: "wall health" },
        did: done > 0 ? `${fmt(done)} health cut from the wall` : "",
        lines: done > 0
          ? [
              { label: "Wall health removed", value: fmt(done) },
              { label: "The wall now stands at", value: `${Math.round(target.wallIntegrity * 100)}%`, note: `spies can take it no lower than ${Math.round(SPYING.WALL_FLOOR * 100)}%` },
            ]
          : [{ label: "The wall", value: health > 0 ? "already as low as spies can bring it" : "there is none" }],
        left: done > 0
          ? [{ label: "Wall health", value: fmt(target.wallIntegrity * health), note: `of ${fmt(health)} when whole` }]
          : undefined,
      };
    }

    case "sabotage_siege":
      return sabotage(
        target.army.siegeGear, target.army.siegeGearIntegrity,
        (t: SiegeGearType) => SIEGE_GEAR[t].health, title, amount * war,
      );

    case "sabotage_battlements":
      return sabotage(
        target.army.siegeCounters, target.army.siegeCounterIntegrity,
        (t: CounterType) => SIEGE_COUNTERS[t].health, (t) => SIEGE_COUNTERS[t].name, amount * war,
      );

    case "incite_unrest": {
      const r = linger(target.unrestUntilTick, tick, amount);
      target.unrestUntilTick = r.until;
      return {
        seal: { big: hoursShort(r.hours), small: "of unrest" },
        did: `${hoursText(r.hours)} of unrest`,
        lines: [
          { label: "Unrest", value: hoursText(r.hours), note: `at most ${SPYING.LINGER_HOURS_MAX} hours can be outstanding` },
          { label: "While it lasts", value: `taxes and production down ${Math.round(UNREST.TAX_PENALTY * 100)}%`, note: "and no settlers come" },
        ],
      };
    }

    case "sow_doubt": {
      const r = linger(target.researchDoubtUntilTick, tick, amount);
      target.researchDoubtUntilTick = r.until;
      return {
        seal: { big: hoursShort(r.hours), small: "of doubt" },
        did: `${hoursText(r.hours)} of doubt in the Collegium`,
        lines: [{ label: "Research slowed", value: hoursText(r.hours), note: `at most ${SPYING.LINGER_HOURS_MAX} hours can be outstanding` }],
      };
    }

    case "assassinate_scouts": {
      const a = target.army;
      const all = a.scouts + a.mercenaries.scouts;
      const kills = Math.min(Math.floor(amount), Math.floor(all * SPYING.ASSASSINATE_MAX));
      const own = Math.min(a.scouts, kills);
      a.scouts -= own;
      a.mercenaries.scouts -= kills - own;
      const left = settleMercenaries(target);
      return {
        seal: { big: compact(kills), small: kills === 1 ? "scout killed" : "scouts killed" },
        did: kills > 0 ? `${fmt(kills)} scouts killed` : "",
        lines: kills > 0
          ? [
              { label: "Scouts killed", value: fmt(kills), note: `no more than ${Math.round(SPYING.ASSASSINATE_MAX * 100)}% of them in one night` },
              ...(left > 0 ? [{ label: "Hired scouts who rode off", value: fmt(left), note: "with nobody left to serve under" }] : []),
            ]
          : [{ label: "Scouts", value: all > 0 ? "too few of us to reach one" : "they keep none" }],
        left: kills > 0 ? [{ label: "Scouts", value: fmt(a.scouts + a.mercenaries.scouts) }] : undefined,
      };
    }

    case "steal_research": {
      let best: { field: ResearchField; gap: number } | undefined;
      for (const f of RESEARCH_FIELDS) {
        const gap = researchLevel(target, f.id) - researchLevel(attacker, f.id);
        if (gap > 0 && (!best || gap > best.gap)) best = { field: f.id, gap };
      }
      const nothing = { big: "0", small: "levels copied" };
      if (!best) return { seal: nothing, did: "", lines: [{ label: "Their learning", value: "nothing you do not already know" }] };
      if (rng() >= amount) return { seal: nothing, did: "", lines: [{ label: "Their learning", value: "not copied", note: "too few hands for the time they had" }] };
      const to = Math.min(MAX_FIELD_LEVEL, researchLevel(attacker, best.field) + 1);
      attacker.research.levels[best.field] = to;
      attacker.stolenResearchLevels = (attacker.stolenResearchLevels ?? 0) + 1;
      const name = RESEARCH_FIELDS.find((f) => f.id === best!.field)?.name ?? best.field;
      return {
        seal: { big: `Lv ${to}`, small: name },
        did: `${name} copied to level ${to}`,
        lines: [{ label: name, value: `Level ${to}`, note: "copied; they keep theirs" }],
      };
    }
  }
  return { seal: { big: "0", small: "done" }, did: "", lines: [] };
}

/** May this ruler hold another stolen research level? Stolen learning may be
 *  no more than SPYING.STOLEN_RESEARCH_MAX of all the levels you hold. */
export function mayStealResearch(p: Player): boolean {
  const held = Object.values(p.research.levels).reduce((a: number, b) => a + (b ?? 0), 0);
  return (p.stolenResearchLevels ?? 0) + 1 <= SPYING.STOLEN_RESEARCH_MAX * (held + 1) + 1e-9;
}

// ─── The mission ────────────────────────────────────────────────────────────

/** One side's report: the telling, one line for the tidings, and the lines. */
export interface SpyReport {
  story: string;
  detail: string;
  facts: CovertFact[];
  /** The result at a glance: what was done, as a figure and its unit. */
  seal?: CovertSeal;
}

export interface SpyOutcome {
  outcome: "done" | "refused";
  turnsSpent: number;
  /** The sender's report. */
  sent: SpyReport;
  /** The target's report. Absent on a refusal: nobody crossed the wall. */
  suffered?: SpyReport;
  /** The party's strength against the watch, 1 = full. */
  strength?: number;
  caught: { hired: number; own: number };
  /** A caught spy names the sender. */
  named: boolean;
  resourcesDestroyed?: number;
  resourcesStolen?: number;
  gearDestroyed?: number;
}

/**
 * Send `sent` spies with `turns` against `target`. Decides refusal or does the
 * work, kills the caught and names the sender if any were. Spends nothing: it
 * says what to spend.
 */
export function spyMission(
  op: CovertOpMeta,
  attacker: Player,
  target: Player,
  sent: number,
  turns: number,
  tick: number,
  rng: Rng,
  atWar: boolean,
  beacon = 0,
): SpyOutcome {
  if (op.id === "steal_research" && !mayStealResearch(attacker)) {
    throw new EngineError(
      "research",
      `Stolen learning may be no more than ${Math.round(SPYING.STOLEN_RESEARCH_MAX * 100)}% of the research you hold. Do more of your own first.`,
    );
  }
  const held = attacker.spyTurnsAvailable;
  const pick = (three: Three) => three[Math.floor(rng() * three.length)];
  const names = { target: target.name, spies: sent };
  const nobody = { hired: 0, own: 0 };

  const minimum = spyMinimumTurns(op, sent);
  if (turns < minimum) {
    const lost = wasted(turns, held);
    return {
      outcome: "refused", turnsSpent: lost, caught: nobody, named: false,
      sent: {
        story: fill(pick(REFUSED_TURNS), { ...names, min: minimum, lost }),
        detail: `${op.name}: the spies refused to go for ${turns} turns. ${lost} turns wasted.`,
        facts: [],
      },
    };
  }

  // WHO GOES. The party fills from the hired first; your own count for more.
  const hired = Math.min(attacker.army.mercenaries.spies, sent);
  const own = sent - hired;
  const given = Math.min(turns, minimum * SPYING.PATIENCE.MAX_MULTIPLE);
  const patience = spyPatience(given, minimum);
  const power = (hired + own * REGULAR_SPY_POWER) * RACES[attacker.race].spy * patience.power;
  const strength = power / spiesNeeded(op, target, beacon);

  const share = shareCaught(op, attacker, target, strength, patience.deaths, atWar);
  if (share > SPYING.DEATHS.REFUSE_ABOVE) {
    const lost = wasted(given, held);
    return {
      outcome: "refused", turnsSpent: lost, caught: nobody, named: false, strength,
      sent: {
        story: fill(pick(REFUSED_DANGER), { ...names, lost }),
        detail: `${op.name}: the spies refused; ${target.name} is too well watched for so few. ${lost} turns wasted.`,
        facts: [],
      },
    };
  }

  // WHO IS CAUGHT. Hired spies nine times in ten while any is in the party,
  // unless none of your own came; after that, your own.
  const dead = rollCount(rng, sent, share);
  const caught = { hired: 0, own: 0 };
  for (let i = 0; i < dead; i++) {
    const hiredLeft = hired - caught.hired;
    const ownLeft = own - caught.own;
    if (hiredLeft > 0 && (ownLeft <= 0 || rng() < SPYING.DEATHS.HIRED_SHARE)) caught.hired++;
    else caught.own++;
  }
  attacker.army.mercenaries.spies -= caught.hired;
  attacker.army.spies -= caught.own;
  const named = dead > 0;
  if (named) target.recentAttackers.push({ playerId: attacker.id, tick });

  const watching = target.army.scouts + target.army.mercenaries.scouts;
  const order = scoutOrder(target);
  const amount = spyWork(op.id, level(attacker, "shadow_guild")) * tradecraft(attacker) * power * Math.min(1, strength);
  const done = work(op.id, attacker, target, amount, atWar ? SPYING.WAR_DAMAGE : 1, tick, rng);
  settleMercenaries(attacker);

  const lostText = dead > 0 ? `${fmt(dead)} ${dead === 1 ? "spy" : "spies"} caught; they know it was you.` : "Nobody was caught.";
  // The reports carry the work and the cost. Who was named, how many were
  // caught and the party's strength are on the record itself, not repeated here.
  const sentFacts: CovertFact[] = [
    ...done.lines.map((l) => ({ ...l, group: "What was done" })),
    ...(done.left ?? []).map((l) => ({ ...l, group: "What is left" })),
    { group: "Spies caught", label: "Hired", value: fmt(caught.hired) },
    { group: "Spies caught", label: "Your own", value: fmt(caught.own) },
  ];
  const sufferedFacts: CovertFact[] = [
    ...done.lines.map((l) => ({ ...l, group: "What was lost" })),
    { group: "Your watch", label: "Scouts on duty", value: fmt(watching) },
    {
      group: "Your watch", label: "Scouts' order", value: SCOUT_ORDERS[order].name,
      note: order === "balanced" ? undefined : order === "hunt" ? "hunting catches more spies on every mission" : guards(order, op.id) ? "this is what they were watching for" : "they were watching for something else",
    },
  ];

  return {
    outcome: "done",
    turnsSpent: given,
    strength,
    caught,
    named,
    resourcesDestroyed: done.resourcesDestroyed,
    resourcesStolen: done.resourcesStolen,
    gearDestroyed: done.gearDestroyed,
    sent: {
      seal: done.seal,
      story: fill(pick(SENT[op.id] ?? ["Your spies report.", "", ""]), names),
      detail: `${op.name} on ${target.name}: ${done.did || "nothing done"}. ${lostText}`,
      facts: sentFacts,
    },
    suffered: {
      seal: done.seal,
      story: pick(SUFFERED[op.id] ?? ["Spies were about in the night.", "", ""]),
      detail: `${op.name}: ${done.did || "spies were about, and did nothing"}. ${
        named ? `${fmt(dead)} ${dead === 1 ? "spy" : "spies"} taken, sent by ${attacker.name}.` : "No one was taken, and there is no name to put to it."
      }`,
      facts: sufferedFacts,
    },
  };
}
