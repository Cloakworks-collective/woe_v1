// TEST ONLY. Tests found their own players, the way an account would, and then
// give them what the test needs. Nothing in the game calls this: a real world
// starts empty and every empire in it is founded by a player, a guest or an
// AI ruler's operator.

import { EXPERIENCE } from "../constants";
import type { Race } from "../constants/races";
import { newClan, newEmpire, type Clan, type Player } from "../engine";
import type { World } from "../server/store";

/** Found an ordinary empire into the world, at the world's current turn. */
export function foundPlayer(world: World, id: string, name: string, race: Race = "human"): Player {
  const p = newEmpire({ id, name, race, joinedAtTick: world.meta.tickNumber });
  world.players[id] = p;
  return p;
}

/**
 * Give a player the town and army of an empire about `pop` strong: producers,
 * stores, trainers and walls levelled to match, workers, all three arms across
 * the tiers, engineers and siege gear (trebuchets from level 9), spies, scouts,
 * some veterancy and goods. Fed and housed, so it neither starves nor scatters.
 */
export function arm(p: Player, pop: number): Player {
  const civ = Math.round(pop * 0.7);
  const mil = pop - civ;
  const L = Math.max(1, Math.min(10, Math.round(pop / 150)));

  p.buildings = {
    grange: L,
    masons_quarry: L,
    deepvein_mine: L,
    sawyers_mill: L,
    granary: Math.max(1, L - 1),
    timberyard: Math.max(1, L - 1),
    masons_yard: Math.max(1, L - 1),
    ironhold: Math.max(1, L - 1),
    counting_house: Math.max(1, L - 1),
    market_square: Math.max(1, L - 2),
    collegium: Math.max(1, L - 1),
    shadow_guild: Math.max(1, L - 2),
    rangers_lodge: Math.max(1, L - 2),
    hearthstead: Math.ceil(civ / 10) + 4,
    muster_hall: Math.ceil(mil / 10) + 2,
    drill_yard: Math.min(3, Math.ceil(L / 3)),
    fletchers_range: Math.min(3, Math.ceil(L / 4)),
    knights_stables: Math.min(3, Math.ceil(L / 4)),
    forge: Math.min(3, Math.ceil(L / 3)),
    war_foundry: Math.min(10, L),
    walls: Math.min(10, L),
  };

  const slots = 20 * L;
  const farmers = Math.min(slots, Math.ceil(pop * 0.05));
  const each = Math.min(slots, Math.ceil(pop * 0.035));
  const researchers = Math.min(20 * (p.buildings.collegium ?? 0), Math.ceil(pop * 0.02));
  p.workers = {
    farmers,
    quarrymen: each,
    miners: each,
    lumberjacks: each,
    merchants: Math.min(20 * (p.buildings.market_square ?? 0), 3),
    researchers,
  };
  const spies = Math.min(20 * (p.buildings.shadow_guild ?? 0), Math.round(pop * 0.01));
  const scouts = Math.min(20 * (p.buildings.rangers_lodge ?? 0), Math.round(pop * 0.015));
  p.army.spies = spies;
  p.army.scouts = scouts;
  p.idlePeasants = Math.max(0, civ - farmers - each * 3 - p.workers.merchants - researchers - spies - scouts);

  const arch = Math.round(mil * 0.2);
  const cav = Math.round(mil * 0.12);
  const eng = Math.round(mil * 0.05);
  const foot = Math.max(0, mil - arch - cav - eng);
  const tiered = (n: number) =>
    L >= 6
      ? { light: Math.round(n * 0.4), medium: Math.round(n * 0.45), heavy: Math.round(n * 0.15) }
      : L >= 3
        ? { light: Math.round(n * 0.6), medium: Math.round(n * 0.4), heavy: 0 }
        : { light: n, medium: 0, heavy: 0 };
  p.army.footmen = tiered(foot);
  p.army.archers = tiered(arch);
  p.army.cavalry = tiered(cav);
  p.army.siegeEngineers = eng;
  p.army.siegeGear = {
    siege_towers: L >= 7 ? 2 : 0,
    ropes: L >= 1 ? 4 : 0,
    ladders: L >= 3 ? 3 : 0,
    rams: L >= 5 ? 2 : 0,
    ballistae: L >= 7 ? 2 : 0,
    trebuchets: L >= 9 ? 2 : 0,
  };
  p.army.experiencePoints = Math.min(60, L * 5) * (EXPERIENCE.POINTS_FOR_DOUBLE / 100);

  p.gold = pop * 5;
  p.bankedGold = Math.min(pop * 2, 20000 * (p.buildings.counting_house ?? 0));
  p.resources = { food: pop * 25, wood: pop * 18, stone: pop * 15, ore: pop * 12 };
  if (L >= 3) p.research.levels = { crop_rotation: 1, masonry: 1, art_of_war: L >= 6 ? 2 : 1 };
  return p;
}

/** Found and arm in one step. */
export const foundArmed = (world: World, id: string, name: string, race: Race, pop: number): Player =>
  arm(foundPlayer(world, id, name, race), pop);

/** Raise a clan the way its founder would, with the others sworn in. */
export function foundClan(world: World, id: string, name: string, leaderId: string, memberIds: string[] = []): Clan {
  const clan = newClan(id, name, world.players[leaderId]);
  clan.members.push(...memberIds);
  for (const m of [leaderId, ...memberIds]) {
    world.players[m].clanId = id;
    world.players[m].everJoinedClan = true;
  }
  world.clans[id] = clan;
  return clan;
}

/**
 * Eight armed rulers across every race and size, two of them sworn to a clan
 * with some Storage — the cast the clan, war and endgame tests play out with.
 * Founded at the current turn; the caller lowers shields as it needs.
 */
export const CAST = [
  { id: "freeholt", name: "Freeholt", race: "human", pop: 260 },
  { id: "sylvangrove", name: "Sylvangrove", race: "elf", pop: 380 },
  { id: "bloodfang", name: "Bloodfang Horde", race: "orc", pop: 520 },
  { id: "nightpaw", name: "Nightpaw Dens", race: "gnoll", pop: 640 },
  { id: "eldervale", name: "Eldervale", race: "elf", pop: 900 },
  { id: "grimhold", name: "Grimhold", race: "dwarf", pop: 1150 },
  { id: "stonewatch", name: "Stonewatch", race: "troll", pop: 1500 },
  { id: "karakdun", name: "Karak Dûn", race: "dwarf", pop: 2100 },
] as const satisfies readonly { id: string; name: string; race: Race; pop: number }[];

export function foundCast(world: World): World {
  for (const c of CAST) foundArmed(world, c.id, c.name, c.race, c.pop);
  const pact = foundClan(world, "ironpact", "The Iron Pact", "grimhold", ["karakdun"]);
  pact.buildings.storageLevel = 2;
  pact.storage = { gold: 220000, food: 40000, wood: 90000, stone: 90000, ore: 90000 };
  return world;
}
