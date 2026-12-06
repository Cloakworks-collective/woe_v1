// HOUSEKEEPING — playbooks 1–6. Run at every login, before any brain is asked
// anything. They hold no judgement: each is a thing no sane ruler would leave
// undone. (Resting the army is NOT here — see `stamina-posture` in army.ts.)

import { SCATTERING, SCORE, WORKER_FOOD_PER_TURN } from "../../lib/constants";
import {
  build,
  buildingIntegrity,
  civilians,
  foodUpkeepPerTurn,
  level,
  military,
  musterVacancy,
  productionRates,
  repairSiege,
  totalPopulation,
  type Player,
} from "../../lib/engine";
import type { BuildingId } from "../../lib/constants";
import { readReports } from "../ledger";
import type { Ctx } from "../types";
import { atWar, DAY, foodNet, foodRunway, freeBeds, guard, me, people, RESOURCES, settlersPerDay, stock, tick } from "../view";
import { assign, bankAll, bankAllGold, buy, mendBuilding, mendWalls, move, raise, train } from "./common";
import { did, group, NO, steps } from "./kit";
import { onRulesChange } from "../../lib/constants/rules";

/** Turns of food the realm should hold: a day, so a missed login starves nobody. */
const FOOD_HORIZON = DAY;
/** The guard is kept a little above the line below which peasants walk away. */
export let GARRISON_TARGET = SCATTERING.TROOP_RATIO + 0.03;
onRulesChange(() => {
  GARRISON_TARGET = SCATTERING.TROOP_RATIO + 0.03;
});

/** Regulars and engineers the bot musters toward at the least, as a share of its civilians: the 30% garrison that draws the most settlers, with room for a day's arrivals. */
export const ARMY_SHARE = 0.35;
/** Civilians are never armed below this share of the whole population: they feed, work and pay for the realm. */
export const CIVILIAN_FLOOR_SHARE = 0.6;
/** Days a storming or a bombardment keeps the bot's defences at the top of its list. */
export const SIEGE_MEMORY_DAYS = 5;

/** Where the tick of the last storming or bombardment the bot suffered is kept. */
const SIEGED_KEY = "siegedAtTick";

/** Workers to pull back to the farm first, least missed first. */
const RECALL_ORDER = ["merchants", "researchers", "lumberjacks", "quarrymen", "miners"] as const;

/** The game builds at most this many of a counted building in one order. */
const BUILD_BATCH = 50;

/**
 * Raise a counted building (Hearthsteads, Muster Halls) `count` times in one
 * order. The game builds as many as the purse covers. Returns how many went up.
 */
export async function raiseMany(ctx: Ctx, id: "hearthstead" | "muster_hall", count: number): Promise<number> {
  const n = Math.min(BUILD_BATCH, Math.floor(count));
  if (n <= 0) return 0;
  const before = level(me(ctx.b), id);
  if (!(await move(ctx, "build", { id, count: n }, (p) => build(p, id, n)))) return 0;
  return level(me(ctx.b), id) - before;
}

async function feed(ctx: Ctx): Promise<string | null> {
  const before = foodNet(ctx.b);
  if (!me(ctx.b).starving && foodRunway(ctx.b) >= FOOD_HORIZON) return null;
  const notes: string[] = [];

  // Farmers first: they are free, and they fix it for good.
  if (level(me(ctx.b), "grange") < 1) await raise(ctx, "grange");
  // A farmer eats 5 a turn himself. At a low Grange and a high tax he grows no
  // more than that, and adding farmers feeds nobody: deepen the Grange first.
  const netPerFarmer = () => (productionRates(me(ctx.b)).food ?? 0) / Math.max(1, me(ctx.b).workers.farmers) - WORKER_FOOD_PER_TURN;
  for (let i = 0; i < 2 && level(me(ctx.b), "grange") >= 1 && me(ctx.b).workers.farmers > 0 && netPerFarmer() <= 1; i++) {
    if ((await raise(ctx, "grange")) === 0) break;
    notes.push(`Grange to ${level(me(ctx.b), "grange")}`);
  }
  if (level(me(ctx.b), "grange") >= 1) {
    const perFarmer = Math.max(1, (productionRates(me(ctx.b)).food ?? 0) / Math.max(1, me(ctx.b).workers.farmers));
    let needed = Math.ceil((-foodNet(ctx.b) + foodUpkeepPerTurn(me(ctx.b)) * 0.15) / Math.max(1, perFarmer - 5));
    if (me(ctx.b).workers.farmers === 0) needed = Math.max(needed, 10);
    const fromIdle = Math.min(needed, me(ctx.b).idlePeasants);
    if (fromIdle > 0 && (await assign(ctx, "farmers", fromIdle))) needed -= fromIdle;
    for (const role of RECALL_ORDER) {
      if (needed <= 0) break;
      const take = Math.min(needed, me(ctx.b).workers[role] ?? 0);
      if (take > 0 && (await assign(ctx, role, -take)) && (await assign(ctx, "farmers", take))) needed -= take;
    }
    if (foodNet(ctx.b) > before) notes.push(`farmers to ${me(ctx.b).workers.farmers}`);
  }

  // Then the market, for the gap until the farms catch up.
  if (me(ctx.b).starving || foodRunway(ctx.b) < FOOD_HORIZON / 2) {
    const want = Math.ceil(foodUpkeepPerTurn(me(ctx.b)) * FOOD_HORIZON) - stock(ctx.b, "food");
    if (want > 0 && (await buy(ctx, "food", want))) notes.push(`bought ${want} food`);
  }
  return notes.length ? `fed the realm (${notes.join(", ")})` : null;
}

/** Bank the gold and vault the goods the stores have room for. Shared with `spend-it-down`. */
export async function shelter(ctx: Ctx): Promise<string | null> {
  rememberSiege(ctx);
  let n = await bankAllGold(ctx);
  for (const r of RESOURCES) n += await bankAll(ctx, r);
  return n > 0 ? "sheltered gold and goods" : null;
}

/** Attacks on the bot since its last login that came at the wall: a castle attack or a bombardment. */
const siegesNow = (ctx: Ctx) => ctx.b.battles.filter((x) => !x.iAttacked && (x.mode === "siege" || x.mode === "bombard"));

/**
 * A briefing shows only what happened since the last login. This keeps the
 * tick of the last siege, so the defence playbooks stay raised for days and
 * not for one login. It runs with the shelter step, which runs every time.
 */
function rememberSiege(ctx: Ctx): void {
  const hits = siegesNow(ctx);
  if (hits.length) ctx.db.set(ctx.bot.botId, SIEGED_KEY, Math.max(...hits.map((x) => x.tick)));
}

/** The bot's castle has been attacked or bombarded, now or within SIEGE_MEMORY_DAYS. */
export function besieged(ctx: Ctx): boolean {
  if (siegesNow(ctx).length) return true;
  const at = ctx.db.get<number | null>(ctx.bot.botId, SIEGED_KEY, null);
  const ago = at === null ? -1 : tick(ctx.b) - at;
  return ago >= 0 && ago < SIEGE_MEMORY_DAYS * DAY;
}

/** Somebody won a battle against the bot since its last login and carried something off. */
export const lootedSinceLogin = (ctx: Ctx): boolean =>
  ctx.b.battles.some((x) => !x.iAttacked && x.mode !== "bombard" && (x.victor === "attacker" || x.lootGold > 0));

// ── How many soldiers the realm should have ─────────────────────────────────
// Kept here, below both the economy and the army, because both plan by them.

/** Peasants to arm before the army stands at `share` of the civilians left behind. */
export function musterShort(p: Player, share = ARMY_SHARE): number {
  return Math.max(0, Math.ceil((share * civilians(p) - military(p)) / (1 + share)));
}

/**
 * Regulars short of manning the wall in full. The wall draws four settlers a
 * day per level only as far as it is manned, at 200 troops a level, so every
 * fifty soldiers short is a settler a day lost. Capped so the civilians never
 * fall below CIVILIAN_FLOOR_SHARE of the people.
 */
export function wallArmyShort(p: Player): number {
  const wall = level(p, "walls") * SCORE.WALL_TROOPS_PER_LEVEL - military(p);
  const room = Math.floor(totalPopulation(p) * (1 - CIVILIAN_FLOOR_SHARE)) - military(p);
  return Math.max(0, Math.min(wall, room));
}

/** Peasants the bot would arm now: to the garrison's share at the least, and on toward a manned wall. */
export const armyShort = (p: Player): number => Math.max(musterShort(p), wallArmyShort(p));

/** Troops short of the garrison line. */
export function garrisonShort(ctx: Ctx): number {
  if (totalPopulation(me(ctx.b)) < SCATTERING.EXEMPT_BELOW_POPULATION) return 0;
  return Math.max(0, Math.ceil(people(ctx.b) * GARRISON_TARGET) - guard(ctx.b));
}

async function holdGarrison(ctx: Ctx): Promise<string | null> {
  const short = garrisonShort(ctx);
  if (short <= 0) return null;
  if (level(me(ctx.b), "drill_yard") < 1) await raise(ctx, "drill_yard");
  const trained = await train(ctx, "footman", "light", short);
  return trained > 0 ? `trained ${trained} footmen to hold the garrison line` : null;
}

async function beds(ctx: Ctx): Promise<string | null> {
  const short = settlersPerDay(ctx.b) - freeBeds(ctx.b);
  if (short <= 0) return null;
  // One spare cottage, so tomorrow's growth has a bed too.
  const built = await raiseMany(ctx, "hearthstead", Math.ceil(short / 10) + 1);
  return built > 0 ? `raised ${built} Hearthsteads` : null;
}

/** A bombardment landed since the last login: mending the wall now may be wasted. */
function underBombardment(ctx: Ctx): boolean {
  return ctx.b.battles.some((x) => !x.iAttacked && x.mode === "bombard");
}

async function mend(ctx: Ctx): Promise<string | null> {
  const notes: string[] = [];
  const p: Player = me(ctx.b);
  // In wartime, between volleys, the wall is a judgement (playbook 31).
  if (p.wallIntegrity < 1 && level(p, "walls") > 0 && !(atWar(ctx.b) && underBombardment(ctx))) {
    if (await mendWalls(ctx)) notes.push("walls");
  }
  for (const id of Object.keys(p.buildings) as BuildingId[]) {
    if (id === "walls") continue;
    if (buildingIntegrity(me(ctx.b), id) < 1 && (await mendBuilding(ctx, id))) notes.push(id);
  }
  const army = me(ctx.b).army;
  for (const [type, integrity] of [...Object.entries(army.siegeGearIntegrity), ...Object.entries(army.siegeCounterIntegrity)]) {
    if (integrity < 1 && (await move(ctx, "repairSiege", { type }, (q) => repairSiege(q, type as never)))) notes.push(type);
  }
  return notes.length ? `mended ${notes.join(", ")}` : null;
}

export const housekeeping = group("housekeeping", [
  {
    id: 1,
    key: "feed-the-realm",
    title: "Feed the realm",
    tier: "housekeeping",
    summary: "Keeps a day of food by assigning farmers or buying food. Starvation is the first emergency.",
    want: (ctx) => (me(ctx.b).starving || foodRunway(ctx.b) < FOOD_HORIZON ? 100 : 0),
    run: (ctx) => steps(ctx, feed),
  },
  {
    id: 2,
    key: "shelter",
    title: "Shelter gold and goods",
    tier: "housekeeping",
    summary: "Banks gold and vaults goods up to capacity; only what sits outside can be looted.",
    want: () => 90,
    run: (ctx) => steps(ctx, shelter),
  },
  {
    id: 3,
    key: "garrison-line",
    title: "Hold the garrison line",
    tier: "housekeeping",
    summary: "Keeps troops above the share of civilians below which peasants walk away at dawn.",
    want: (ctx) => (garrisonShort(ctx) > 0 ? 95 : 0),
    run: (ctx) => steps(ctx, holdGarrison),
  },
  {
    id: 4,
    key: "beds-before-dawn",
    title: "Beds before dawn",
    tier: "housekeeping",
    summary: "Builds Hearthsteads ahead of the day's settlers; arrivals with no bed are lost.",
    want: (ctx) => (settlersPerDay(ctx.b) > freeBeds(ctx.b) ? 90 : 0),
    run: (ctx) => steps(ctx, beds),
  },
  {
    id: 5,
    key: "mend",
    title: "Mend what is broken",
    tier: "housekeeping",
    summary: "Repairs walls, cracked buildings and battered engines.",
    want: () => 80,
    run: (ctx) => steps(ctx, mend),
  },
  {
    id: 6,
    key: "read-reports",
    title: "Read the reports",
    tier: "housekeeping",
    summary: "Reads battle, scout and spy reports into the ledger: who struck, and how many times.",
    want: () => 100,
    run: async (ctx) => {
      const lines = readReports(ctx);
      return lines.length ? did(lines.join("; ")) : NO;
    },
  },
]);

export { musterVacancy };
