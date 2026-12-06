import { describe, expect, it } from "vitest";
import { RACES, SCOUT_ORDERS, SPY_OPS, TURNS_PER_DAY, covertOp, type ScoutOrder } from "../constants";
import { runCovertOp } from "../testing/covert";
import { newEmpire } from "./newEmpire";
import { seededRng } from "./rng";
import { mayStealResearch, spiesNeeded, spyMinimumTurns, spyPatience, spyWatch, spyWork } from "./spying";
import { wallHealth } from "./combat/walls";
import { emptySiegeGear, totalPopulation, type Player } from "./types";

// seededRng's first value barely moves between neighbouring small seeds, so
// loops over seeds spread them out.
const rng = (seed: number) => seededRng(seed * 7919 + 13);
const op = (id: string) => covertOp(id)!;
/** What one hired human spy counts for, before patience. */
const HUMAN = RACES.human.spy;

/** A spymaster with turns to spare. All hired unless `own` is given. */
function master(o: { hired?: number; own?: number; guild?: number; tradecraft?: number } = {}): Player {
  const p = newEmpire({ id: "a", name: "Sender", race: "human" });
  p.buildings.shadow_guild = o.guild ?? 10;
  p.research.levels.tradecraft = o.tradecraft ?? 0;
  p.army.spies = o.own ?? 0;
  p.army.mercenaries.spies = o.hired ?? 0;
  // Ten levels of their own, so stolen learning has something to hide among.
  p.research.levels.forestry = 5;
  p.research.levels.crop_rotation = 5;
  p.spyTurnsAvailable = 1_000_000;
  // Raised spies are people; keep the hire ratio from paying the hired off.
  p.idlePeasants = 1_000_000;
  return p;
}

/** A realm of exactly `people` with no watch at all. 3,000 people need 17. */
function realm(people = 3000, shape?: (t: Player) => void): Player {
  const t = newEmpire({ id: "v", name: "Victim", race: "human" });
  t.buildings.rangers_lodge = 0;
  t.research.levels.pathfinding = 0;
  t.army.scouts = 0;
  t.army.siegeGear = emptySiegeGear();
  t.idlePeasants = 0;
  t.idlePeasants = people - totalPopulation(t);
  t.resources = { food: 0, wood: 0, stone: 0, ore: 0 };
  t.bankedResources = { food: 0, wood: 0, stone: 0, ore: 0 };
  t.gold = 0;
  t.bankedGold = 0;
  shape?.(t);
  return t;
}

/** Hired scouts, so the head-count of the realm itself does not move. */
const watched = (scouts: number, order: ScoutOrder = "balanced") => (t: Player) => {
  t.army.mercenaries.scouts = scouts;
  t.army.scoutOrder = order;
};

const send = (a: Player, t: Player, id: string, spies: number, turnsX = 1, seed = 1, war = false) =>
  runCovertOp(a, t, id, spies, 1000, rng(seed), war, spyMinimumTurns(op(id), spies) * turnsX);

const fact = (r: { facts?: { label: string; value: string; note?: string }[] }, label: string) =>
  r.facts!.find((f) => f.label === label)!;

describe("spies needed: the realm's size, times its watch", () => {
  it("is the scouts' curve for an unwatched realm", () => {
    const table: [number, number][] = [[500, 7], [1500, 13], [3000, 17], [5000, 20], [10000, 22]];
    for (const [people, spies] of table) expect(spiesNeeded(op("torch_stores"), realm(people)), `${people}`).toBe(spies);
  });

  it("their scouts add up to 1.75, half of it at 200", () => {
    expect(spyWatch(realm(), "torch_stores")).toBe(1);
    expect(spyWatch(realm(3000, watched(200)), "torch_stores")).toBeCloseTo(1.875, 6);
    expect(spyWatch(realm(3000, watched(1_000_000)), "torch_stores")).toBeCloseTo(2.75, 3);
  });

  it("their Lodge adds 0.025 a level and their Pathfinding 0.05", () => {
    const t = realm();
    t.buildings.rangers_lodge = 10;
    expect(spyWatch(t, "torch_stores")).toBeCloseTo(1.25, 6);
    t.research.levels.pathfinding = 5;
    expect(spyWatch(t, "torch_stores")).toBeCloseTo(1.5, 6);
  });

  it("a focus counts the scouts twice on its missions and four fifths on the rest", () => {
    const t = realm(3000, watched(200, "stores"));
    expect(spyWatch(t, "torch_stores")).toBeCloseTo(1 + 0.875 * 2, 6);
    expect(spyWatch(t, "steal_gold")).toBeCloseTo(1 + 0.875 * 2, 6);
    expect(spyWatch(t, "sabotage_siege")).toBeCloseTo(1 + 0.875 * 0.8, 6);
    // Hunting guards nothing harder; it catches more (below).
    expect(spyWatch(realm(3000, watched(200, "hunt")), "torch_stores")).toBeCloseTo(1 + 0.875 * 0.8, 6);
  });

  it("every mission belongs to exactly one focus", () => {
    const guarded = Object.values(SCOUT_ORDERS).flatMap((o) => [...o.guards]);
    expect([...guarded].sort()).toEqual(SPY_OPS.map((o) => o.id).sort());
  });

  it("never passes five, and only a focus reaches it", () => {
    const fortress = (order: ScoutOrder) => {
      const t = realm(3000, watched(10_000_000, order));
      t.buildings.rangers_lodge = 10;
      t.research.levels.pathfinding = 5;
      return t;
    };
    expect(spyWatch(fortress("works"), "sabotage_walls")).toBeCloseTo(5, 3);
    expect(spyWatch(fortress("works"), "sabotage_walls")).toBeLessThanOrEqual(5);
    expect(spyWatch(fortress("balanced"), "sabotage_walls")).toBeCloseTo(3.25, 3);
    expect(spiesNeeded(op("sabotage_walls"), fortress("works"))).toBe(84); // 16.67 × 5
  });
});

describe("turns: half a turn per spy per mission level", () => {
  it("is double a scout's price, level for level", () => {
    expect(SPY_OPS.map((o) => spyMinimumTurns(o, 17))).toEqual([9, 17, 26, 34, 43, 51, 60, 68, 77, 85]);
  });

  it("extra turns add power and take off deaths, up to three times the least", () => {
    expect(spyPatience(50, 50)).toEqual({ power: 1, deaths: 1 });
    expect(spyPatience(100, 50)).toEqual({ power: 1.5, deaths: 0.5 });
    expect(spyPatience(150, 50)).toEqual({ power: 2, deaths: 0 });
    expect(spyPatience(900, 50)).toEqual({ power: 2, deaths: 0 });
  });

  it("turns past three times the least are not taken", () => {
    const r = send(master({ hired: 100 }), realm(), "torch_stores", 100, 10);
    expect(r.turnsSpent).toBe(150);
  });

  it("too few turns: they refuse, name the least they will go for, and it costs", () => {
    const r = runCovertOp(master({ hired: 100 }), realm(), "sabotage_siege", 40, 1000, rng(1), false, 60);
    expect(r.outcome).toBe("refused");
    expect(r.story).toMatch(/\b100 turns\b/);
    expect(r.turnsSpent).toBe(30); // half the offer
    expect(r.intercepted).toBe(0);
    expect(r.suffered).toBeUndefined();
    expect(runCovertOp(master({ hired: 100 }), realm(), "sabotage_siege", 40, 1000, rng(1), false, 4).turnsSpent).toBe(10);
  });
});

describe("what one spy does", () => {
  it("goods and gold climb steeply with the Guild", () => {
    expect([1, 5, 10].map((g) => spyWork("torch_stores", g))).toEqual([1312.5, 2812.5, 7500]);
    expect([2, 5, 10].map((g) => spyWork("steal_resources", g))).toEqual([900, 1687.5, 4500]);
    expect([3, 5, 10].map((g) => spyWork("steal_gold", g))).toEqual([3625, 5625, 15000]);
  });

  it("the rest climb in a straight line from half to the top at Guild 10", () => {
    expect(spyWork("sabotage_walls", 10)).toBe(500);
    expect(spyWork("sabotage_walls", 4)).toBeCloseTo(350, 6);
    expect(spyWork("sabotage_siege", 5)).toBeCloseTo(75, 6);
    expect(spyWork("sabotage_siege", 10)).toBe(100);
    // The wall is a fifth harder to reach than the park.
    expect(spyWork("sabotage_battlements", 10)).toBe(80);
    expect(spyWork("incite_unrest", 10)).toBe(1);
    expect(spyWork("assassinate_scouts", 10)).toBeCloseTo(1 / 6, 9);
  });

  it("Tradecraft adds a fifth per level, doubling at five", () => {
    const stock = (t: Player) => { t.resources.food = 100_000_000; };
    const burned = (tradecraft: number) =>
      send(master({ hired: 100, tradecraft }), realm(3000, stock), "torch_stores", 100).resourcesDestroyed!;
    expect(burned(0)).toBe(Math.floor(7500 * 100 * HUMAN));
    expect(burned(5)).toBe(burned(0) * 2);
    expect(burned(1)).toBe(Math.floor(burned(0) * 1.2));
  });

  it("is cut to the party's strength when it is short, and never raised above its own work", () => {
    const stock = (t: Player) => { t.resources.food = 100_000_000; watched(200)(t); }; // needs 32
    const short = send(master({ hired: 20, tradecraft: 5 }), realm(3000, stock), "torch_stores", 20);
    expect(short.strength).toBeCloseTo((20 * HUMAN) / 32, 6);
    expect(short.resourcesDestroyed).toBe(Math.floor(7500 * 2 * 20 * HUMAN * short.strength!));
    const fat = send(master({ hired: 400 }), realm(3000, stock), "torch_stores", 400);
    expect(fat.resourcesDestroyed).toBe(Math.floor(7500 * 400 * HUMAN));
  });

  it("extra turns raise the work: half again on double, twice on triple", () => {
    const stock = (t: Player) => { t.resources.food = 100_000_000; };
    const burned = (x: number) => send(master({ hired: 100 }), realm(3000, stock), "torch_stores", 100, x).resourcesDestroyed!;
    expect(burned(2)).toBe(Math.floor(burned(1) * 1.5));
    expect(burned(3)).toBe(burned(1) * 2);
  });

  it("one of your own counts as two hired", () => {
    const stock = (t: Player) => { t.resources.food = 100_000_000; };
    const hired = send(master({ hired: 50 }), realm(3000, stock), "torch_stores", 50);
    const own = send(master({ own: 50 }), realm(3000, stock), "torch_stores", 50);
    expect(own.resourcesDestroyed).toBe(hired.resourcesDestroyed! * 2);
    expect(own.strength).toBeCloseTo(hired.strength! * 2, 9);
  });
});

describe("how many are caught", () => {
  it("at full strength, 2% of the party per mission level", () => {
    for (const o of SPY_OPS) {
      const r = send(master({ hired: 1000 }), realm(), o.id, 1000);
      expect(r.intercepted, o.id).toBe(o.level * 20);
    }
  });

  it("sending more than is needed never takes it below that", () => {
    const r = send(master({ hired: 5000 }), realm(), "sabotage_siege", 5000);
    expect(r.strength).toBeGreaterThan(100);
    expect(r.intercepted).toBe(500);
  });

  it("a party short of strength loses 8 points more for every tenth it is short", () => {
    const t = () => realm(3000, watched(200)); // needs 32
    const r = send(master({ hired: 20 }), t(), "torch_stores", 20);
    const share = 0.02 + 0.8 * (1 - (20 * HUMAN) / 32);
    expect(share).toBeCloseTo(0.195, 6);
    expect([3, 4]).toContain(r.intercepted); // 20 × 19.5%
  });

  it("Tradecraft divides it: half at level five", () => {
    expect(send(master({ hired: 1000, tradecraft: 5 }), realm(), "steal_research", 1000).intercepted).toBe(100);
  });

  it("double turns halve it and triple turns leave nobody caught", () => {
    expect(send(master({ hired: 1000 }), realm(), "sabotage_siege", 1000, 2).intercepted).toBe(50);
    const clean = send(master({ hired: 1000 }), realm(), "sabotage_siege", 1000, 3);
    expect(clean.intercepted).toBe(0);
    expect(clean.exposed).toBe(false);
  });

  it("a clan war catches half as many again", () => {
    expect(send(master({ hired: 1000 }), realm(), "sabotage_siege", 1000, 1, 1, true).intercepted).toBe(150);
  });

  it("a watch set to hunt catches twice as many, on any mission", () => {
    const t = () => realm(3000, watched(0, "hunt"));
    expect(send(master({ hired: 1000 }), t(), "torch_stores", 1000).intercepted).toBe(40);
    expect(send(master({ hired: 1000 }), t(), "sabotage_siege", 1000).intercepted).toBe(200);
    // And a clean raid on triple turns is still clean.
    expect(send(master({ hired: 1000 }), t(), "sabotage_siege", 1000, 3).intercepted).toBe(0);
  });
});

describe("they will not go if more than half would be caught", () => {
  const t = () => realm(3000, watched(200)); // needs 32

  it("refuses a party that small, takes the turns, and touches nobody", () => {
    const target = t();
    const r = send(master({ hired: 8 }), target, "torch_stores", 8); // strength 31%: 57% caught
    expect(r.outcome).toBe("refused");
    expect(r.turnsSpent).toBe(10);
    expect(r.intercepted).toBe(0);
    expect(r.exposed).toBe(false);
    expect(r.suffered).toBeUndefined();
    expect(r.defender).toEqual(target);
    expect(r.story).toMatch(/Victim/);
    expect(r.story).not.toMatch(/\d+ spies|\b32\b/); // the watch is theirs to learn
  });

  it("is judged after research: the same party goes with Tradecraft 5", () => {
    const r = send(master({ hired: 8, tradecraft: 5 }), t(), "torch_stores", 8);
    expect(r.outcome).toBe("done");
  });

  it("and after patience: the same party goes on triple turns, and nobody is caught", () => {
    const r = send(master({ hired: 8 }), t(), "torch_stores", 8, 3);
    expect(r.outcome).toBe("done");
    expect(r.intercepted).toBe(0);
  });

  it("a harder mission needs a fuller party", () => {
    const smallest = (id: string) => {
      for (let n = 1; n < 200; n++) if (send(master({ hired: 200 }), realm(), id, n).outcome === "done") return n;
      return 0;
    };
    expect(smallest("torch_stores")).toBeLessThan(smallest("sabotage_siege"));
    expect(smallest("sabotage_siege")).toBeLessThan(smallest("steal_research"));
  });
});

describe("who is caught, and what it costs you", () => {
  it("a party fills from the hired first", () => {
    // Three of your own for every one hired, which is all the hire ratio allows.
    const r = send(master({ hired: 1000, own: 3000 }), realm(), "steal_research", 1000);
    expect(r.attacker.army.mercenaries.spies).toBe(800);
    expect(r.attacker.army.spies).toBe(3000);
  });

  it("with both in the party, nine caught in ten are hired", () => {
    const r = send(master({ hired: 2000, own: 6000 }), realm(), "steal_research", 4000); // 800 caught
    const own = 6000 - r.attacker.army.spies;
    const hired = 2000 - r.attacker.army.mercenaries.spies;
    expect(own + hired).toBe(800);
    expect(own).toBeGreaterThan(50);
    expect(own).toBeLessThan(115);
  });

  it("once the hired in the party are gone, your own are caught", () => {
    const r = send(master({ hired: 10, own: 990 }), realm(), "steal_research", 1000); // 200 caught
    expect(r.attacker.army.mercenaries.spies).toBe(0);
    expect(r.attacker.army.spies).toBe(990 - 190);
  });

  it("one caught spy names you and opens their revenge", () => {
    const r = send(master({ hired: 100 }), realm(), "sabotage_siege", 100);
    expect(r.exposed).toBe(true);
    expect(r.defender.recentAttackers).toEqual([{ playerId: "a", tick: 1000 }]);
    expect(r.detail).toMatch(/they know it was you/);
    expect(r.suffered!.detail).toMatch(/sent by Sender/);
  });

  it("a raid in which nobody is caught leaves no name", () => {
    const r = send(master({ hired: 100 }), realm(), "sabotage_siege", 100, 3);
    expect(r.exposed).toBe(false);
    expect(r.defender.recentAttackers).toEqual([]);
    expect(r.suffered!.detail).toMatch(/no name/i);
    expect(JSON.stringify(r.suffered)).not.toMatch(/Sender/);
  });

  it("a small party on an easy mission often gets away clean", () => {
    let clean = 0;
    for (let seed = 1; seed <= 200; seed++) {
      if (send(master({ hired: 20 }), realm(), "torch_stores", 20, 1, seed).intercepted === 0) clean++;
    }
    expect(clean).toBeGreaterThan(90); // 20 × 2% = 0.4 expected
    expect(clean).toBeLessThan(150);
  });
});

describe("burning and stealing", () => {
  /** A hamlet, so a handful of spies is full strength, with full stores. */
  const stocked = () => realm(100, (t) => {
    t.resources = { food: 40_000, wood: 20_000, stone: 0, ore: 0 };
    t.bankedResources = { food: 300_000, wood: 0, stone: 300_000, ore: 0 };
    t.buildings.granary = 12;
    t.buildings.masons_yard = 12;
    t.gold = 75_000;
    t.bankedGold = 900_000;
    t.buildings.counting_house = 12;
  });
  // At Guild 10 a hired human spy burns 7,500 × 1.25 = 9,375, carries off
  // 5,625 goods, or 18,750 gold.

  it("takes what lies outside first, in proportion to what is there", () => {
    const r = send(master({ hired: 4 }), stocked(), "torch_stores", 4); // 37,500
    expect(r.defender.resources).toEqual({ food: 15_000, wood: 7_500, stone: 0, ore: 0 });
    expect(r.defender.bankedResources).toEqual({ food: 300_000, wood: 0, stone: 300_000, ore: 0 });
    expect(r.resourcesDestroyed).toBe(37_500);
    expect(fact(r, "Food").note).toBe("from outside the storehouse");
  });

  it("then the storehouses, where it takes three times the spies", () => {
    const r = send(master({ hired: 32 }), stocked(), "torch_stores", 32); // 300,000
    expect(r.defender.resources).toEqual({ food: 0, wood: 0, stone: 0, ore: 0 });
    // 60,000 outside, then 240,000 of carrying takes 80,000 from the stores.
    expect(r.defender.bankedResources).toEqual({ food: 260_000, wood: 0, stone: 260_000, ore: 0 });
    expect(r.resourcesDestroyed).toBe(140_000);
    expect(fact(r, "Food").note).toMatch(/40,000 of it from the storehouse/);
  });

  it("a storehouse can be emptied, by a raid large enough", () => {
    const r = send(master({ hired: 200 }), stocked(), "torch_stores", 200); // 1,875,000
    expect(r.defender.bankedResources).toEqual({ food: 0, wood: 0, stone: 0, ore: 0 });
    expect(r.resourcesDestroyed).toBe(660_000);
  });

  it("stolen goods come home; burned ones do not", () => {
    const a = master({ hired: 32 });
    const r = send(a, stocked(), "steal_resources", 32); // 180,000: 60,000 outside, 40,000 from the stores
    expect(r.resourcesStolen).toBe(100_000);
    expect(r.resourcesDestroyed).toBeUndefined();
    expect(r.attacker.resources.food - a.resources.food).toBe(60_000);
    expect(r.attacker.resources.stone - a.resources.stone).toBe(20_000);
    const b = master({ hired: 32 });
    expect(send(b, stocked(), "torch_stores", 32).attacker.resources).toEqual(b.resources);
  });

  it("gold works the same way: outside the vault first, then the vault", () => {
    const a = master({ hired: 20 });
    const r = send(a, stocked(), "steal_gold", 20); // 375,000
    expect(r.defender.gold).toBe(0);
    expect(r.defender.bankedGold).toBe(800_000);
    expect(r.attacker.gold - a.gold).toBe(175_000);
    expect(fact(r, "From the vault").value).toBe("100,000");
  });

  it("an empty realm has nothing to take", () => {
    const r = send(master({ hired: 50 }), realm(), "torch_stores", 50);
    expect(r.resourcesDestroyed).toBe(0);
    expect(fact(r, "Goods").value).toMatch(/nothing to burn/);
  });
});

describe("walls and engines", () => {
  const walled = (t: Player) => { t.buildings.walls = 3; t.wallIntegrity = 1; };
  const stone = wallHealth(realm(3000, walled));

  it("undermining removes wall health and stops at half", () => {
    const some = send(master({ hired: 8 }), realm(3000, walled), "sabotage_walls", 8, 3); // 8 × 500 × 1.25 × 2
    expect(some.defender.wallIntegrity).toBeCloseTo(1 - 10_000 / stone, 6);
    const all = send(master({ hired: 5000 }), realm(3000, walled), "sabotage_walls", 5000);
    expect(all.defender.wallIntegrity).toBeCloseTo(0.5, 9);
    const none = send(master({ hired: 5000 }), all.defender, "sabotage_walls", 5000);
    expect(none.defender.wallIntegrity).toBeCloseTo(0.5, 9);
    expect(fact(none, "The wall").value).toMatch(/as low as spies can bring it/);
  });

  it("a clan war doubles wall and engine damage, and nothing else", () => {
    const wall = (war: boolean) => 1 - send(master({ hired: 8 }), realm(3000, walled), "sabotage_walls", 8, 3, 1, war).defender.wallIntegrity;
    expect(wall(true)).toBeCloseTo(wall(false) * 2, 6);
    const stock = (t: Player) => { t.resources.food = 100_000_000; };
    const burn = (war: boolean) => send(master({ hired: 100 }), realm(3000, stock), "torch_stores", 100, 3, 1, war).resourcesDestroyed;
    expect(burn(true)).toBe(burn(false));
  });

  it("sabotage wrecks whole engines, the lightest first", () => {
    const park = (t: Player) => { t.army.siegeGear = { ...emptySiegeGear(), ropes: 50, rams: 2, ballistae: 2, trebuchets: 5 }; };
    // 16 spies × 100 × 1.25 = 2,000 health: both rams (1,200) and one ballista (800).
    const r = send(master({ hired: 16 }), realm(3000, park), "sabotage_siege", 16, 3 / 3);
    const g = r.defender.army.siegeGear;
    expect([g.ropes, g.rams, g.ballistae, g.trebuchets]).toEqual([50, 0, 1, 5]);
    expect(r.gearDestroyed).toBe(3);
    expect(fact(r, "Rams").value).toBe("2 wrecked");
  });

  it("what is left of the blow wears the next engines without wrecking one", () => {
    const park = (t: Player) => { t.army.siegeGear = { ...emptySiegeGear(), trebuchets: 4 }; };
    // 20 spies × 100 × 1.25 = 2,500: two trebuchets, and 500 across the other two.
    const r = send(master({ hired: 20 }), realm(3000, park), "sabotage_siege", 20);
    expect(r.defender.army.siegeGear.trebuchets).toBe(2);
    expect(r.defender.army.siegeGearIntegrity.trebuchets).toBeCloseTo(0.75, 6);
    expect(fact(r, "Trebuchets").note).toMatch(/75% sound/);
  });

  it("the Battlements are a fifth harder, and stores cannot be touched", () => {
    const wall = (t: Player) => {
      t.army.siegeCounters = { ...t.army.siegeCounters, counter_engine: 3, springalds: 3, hoardings: 2, fire_pots: 40, rocks: 100 };
    };
    // 40 spies × 80 × 1.25 = 4,000: the lowest health first, six pieces at 800.
    const r = send(master({ hired: 40 }), realm(3000, wall), "sabotage_battlements", 40);
    const c = r.defender.army.siegeCounters;
    expect(c.counter_engine + c.springalds).toBe(1);
    expect([c.hoardings, c.fire_pots, c.rocks]).toEqual([2, 40, 100]);
    expect(r.gearDestroyed).toBe(5);
  });
});

describe("unrest and doubt", () => {
  const hour = TURNS_PER_DAY / 24;

  it("each spy adds up to an hour at Guild 10, two with Tradecraft 5", () => {
    const eight = send(master({ hired: 8 }), realm(), "incite_unrest", 8, 3); // 8 × 1.25 × 2 = 20 hours
    expect(eight.defender.unrestUntilTick).toBe(1000 + 20 * hour);
    const doubt = send(master({ hired: 4, tradecraft: 5 }), realm(100), "sow_doubt", 4, 3);
    expect(doubt.defender.researchDoubtUntilTick).toBe(1000 + 20 * hour);
  });

  it("no more than 24 hours can be outstanding, however many go", () => {
    const first = send(master({ hired: 500 }), realm(), "incite_unrest", 500);
    expect(first.defender.unrestUntilTick).toBe(1000 + TURNS_PER_DAY);
    const again = send(master({ hired: 500 }), first.defender, "incite_unrest", 500);
    expect(again.defender.unrestUntilTick).toBe(1000 + TURNS_PER_DAY);
  });
});

describe("assassinating scouts", () => {
  it("takes six spies a scout at Guild 10, three with Tradecraft 5", () => {
    const t = () => realm(100_000, (x) => { x.army.scouts = 400; });
    // Their own scouts are on watch, so read the strength back to know the work.
    const plain = send(master({ hired: 2000 }), t(), "assassinate_scouts", 2000);
    expect(plain.strength).toBeGreaterThan(1);
    expect(400 - plain.defender.army.scouts).toBe(Math.min(200, Math.floor((2000 * HUMAN) / 6)));
    const few = send(master({ hired: 96 }), t(), "assassinate_scouts", 96, 3);
    expect(400 - few.defender.army.scouts).toBe(Math.floor((96 * HUMAN * 2 * Math.min(1, few.strength!)) / 6));
  });

  it("never more than half of them in one night, their own first", () => {
    const t = realm(3000, (x) => { x.army.scouts = 30; x.army.mercenaries.scouts = 10; });
    const r = send(master({ hired: 5000 }), t, "assassinate_scouts", 5000);
    expect(r.defender.army.scouts).toBe(10);
    expect(fact(r, "Scouts killed").value).toBe("20");
  });
});

describe("stealing the learning", () => {
  const learned = (t: Player) => { t.research.levels.siegecraft = 4; t.research.levels.masonry = 2; };

  it("copies one level of the field where they are furthest ahead; they keep theirs", () => {
    const a = master({ hired: 100 });
    const r = send(a, realm(3000, learned), "steal_research", 100);
    expect(r.attacker.research.levels.siegecraft).toBe(1);
    expect(r.attacker.stolenResearchLevels).toBe(1);
    expect(r.defender.research.levels.siegecraft).toBe(4);
    expect(r.detail).toMatch(/Siegecraft copied to level 1/);
  });

  it("is certain with enough hands, and a gamble with fewer", () => {
    const a = () => master({ hired: 100 });
    let got = 0;
    for (let seed = 1; seed <= 100; seed++) {
      // 4 spies on triple turns: 4 × 5% × 1.25 × 2, less for being under strength.
      if (send(a(), realm(3000, learned), "steal_research", 4, 3, seed).attacker.stolenResearchLevels) got++;
    }
    expect(got).toBeGreaterThan(3);
    expect(got).toBeLessThan(50);
    expect(send(a(), realm(3000, learned), "steal_research", 100).attacker.stolenResearchLevels).toBe(1);
  });

  it("stolen levels may be no more than a tenth of what you hold", () => {
    const a = master({ hired: 100 });
    a.research.levels.forestry = 0; a.research.levels.crop_rotation = 0;
    expect(mayStealResearch(a)).toBe(false); // nothing of your own to hide it among
    a.research.levels.forestry = 5; a.research.levels.masonry = 4; // 9 of your own
    expect(mayStealResearch(a)).toBe(true);
    a.research.levels.siegecraft = 1; a.stolenResearchLevels = 1; // 10 held, 1 stolen
    expect(mayStealResearch(a)).toBe(false);
    expect(() => send(a, realm(3000, learned), "steal_research", 100)).toThrow(/10%/);
    a.research.levels.forestry = 5; a.research.levels.crop_rotation = 5; a.research.levels.deep_smelting = 4; // 19 held
    expect(mayStealResearch(a)).toBe(true);
  });

  it("finds nothing where they know nothing you do not", () => {
    const r = send(master({ hired: 100 }), realm(), "steal_research", 100);
    expect(r.attacker.stolenResearchLevels ?? 0).toBe(0);
    expect(fact(r, "Their learning").value).toMatch(/nothing you do not already know/);
  });
});

describe("two reports, one for each side", () => {
  const stock = (t: Player) => { t.resources.food = 500_000; watched(40, "stores")(t); };

  it("both carry the same account of what was done", () => {
    const r = send(master({ hired: 100 }), realm(3000, stock), "torch_stores", 100);
    expect(fact(r, "Food").value).toBe(fact(r.suffered!, "Food").value);
    expect(r.facts!.filter((f) => f.group === "What was done")).toHaveLength(1);
    expect(r.suffered!.facts.filter((f) => f.group === "What was lost")).toHaveLength(1);
  });

  it("each carries the result for its seal: a short figure and what it counts", () => {
    const r = send(master({ hired: 100 }), realm(3000, stock), "torch_stores", 100);
    expect(r.seal).toEqual({ big: "500K", small: "goods burned" }); // everything outside
    expect(r.suffered!.seal).toEqual(r.seal);
    expect(send(master({ hired: 100 }), realm(), "torch_stores", 100).seal).toEqual({ big: "0", small: "goods burned" });
    const park = (t: Player) => { t.army.siegeGear = { ...emptySiegeGear(), rams: 1, trebuchets: 9 }; };
    expect(send(master({ hired: 8 }), realm(100, park), "sabotage_siege", 8).seal).toEqual({ big: "1", small: "engine wrecked" });
    expect(send(master({ hired: 8 }), realm(), "incite_unrest", 8, 3).seal).toEqual({ big: "20h", small: "of unrest" });
    const learned = (t: Player) => { t.research.levels.siegecraft = 4; };
    expect(send(master({ hired: 100 }), realm(3000, learned), "steal_research", 100).seal).toEqual({ big: "Lv 1", small: "Siegecraft" });
  });

  it("the sender learns which of their spies were caught", () => {
    const r = send(master({ hired: 60, own: 140 }), realm(3000, stock), "steal_research", 100);
    expect(Number(fact(r, "Hired").value) + Number(fact(r, "Your own").value)).toBe(r.intercepted);
    expect(r.facts!.map((f) => f.group)).toEqual(expect.arrayContaining(["What was done", "Spies caught"]));
  });

  it("the target learns how the watch stood, and never how many came", () => {
    const r = send(master({ hired: 100 }), realm(3000, stock), "torch_stores", 100);
    expect(fact(r.suffered!, "Scouts on duty").value).toBe("40");
    expect(fact(r.suffered!, "Scouts' order").value).toBe("The stores");
    expect(fact(r.suffered!, "Scouts' order").note).toMatch(/what they were watching for/);
    expect(r.suffered!.facts.some((f) => /strength|party|spies sent/i.test(f.label))).toBe(false);
  });

  it("every mission has three tellings for each side, and three for each refusal", () => {
    for (const o of SPY_OPS) {
      const sent = new Set<string>(), suffered = new Set<string>();
      for (let seed = 1; seed <= 60; seed++) {
        const r = send(master({ hired: 100 }), realm(), o.id, 100, 1, seed);
        expect(r.outcome, o.id).toBe("done");
        sent.add(r.story);
        suffered.add(r.suffered!.story);
      }
      expect(sent.size, o.id).toBe(3);
      expect(suffered.size, o.id).toBe(3);
      expect([...sent].every((s) => s.includes("Victim")), o.id).toBe(true);
    }
    const turns = new Set<string>(), danger = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) {
      turns.add(runCovertOp(master({ hired: 50 }), realm(), "sabotage_siege", 40, 1000, rng(seed), false, 5).story);
      danger.add(send(master({ hired: 50 }), realm(3000, watched(200)), "torch_stores", 8, 1, seed).story);
    }
    expect(turns.size).toBe(3);
    expect(danger.size).toBe(3);
  });
});
