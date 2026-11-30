import { describe, expect, it } from "vitest";
import {
  CATAPULT_ORDERS,
  COUNTER_DUEL,
  ENGINEER_RISK,
  HOARDING,
  PARAPET,
  PARAPET_ORDERS,
  SCORE,
  SIEGE_COUNTERS,
  SIEGE_FIRE,
  SIEGE_GEAR,
  WALL_EDGE,
  WALL_STORES,
} from "../constants";
import { buySiegeCounter as buyCounter, setCatapultOrder, setFirePotOrder, sellSiege, setParapetOrder, setSiegeStance } from "./commands";
import {
  crewCounters,
  crewsCovered,
  crewsKilled,
  makePark,
  manParapet,
  parkHealth,
  runDuelRound,
  trebuchetShares,
  trebuchetTarget,
} from "./combat/duel";
import { resolveBattle, resolveBombard, type Player } from "./index";
import { rankingBreakdown } from "./score";
import { newEmpire } from "./newEmpire";
import { emptySiegeCounters, emptySiegeGear, fullCounterIntegrity, fullGearIntegrity, normalizePlayer } from "./types";

/**
 * THE BATTLEMENTS — Wall Engines (crewed), Wall Works (built, no crew) and
 * Wall Stores (ammunition, spent when thrown) — and the standing orders that
 * direct a siege on both sides.
 */
function empire(id: string, mods: (p: Player) => void = () => {}): Player {
  const p = newEmpire({ id, name: id, race: "human", isBot: true });
  p.buildings = { ...p.buildings, muster_hall: 9000, hearthstead: 7000, war_foundry: 10 };
  p.army.footmen = { light: 0, medium: 0, heavy: 0 };
  p.army.stamina = 100;
  p.shieldUntilTick = 0;
  p.gold = 1e9;
  p.resources = { food: 1e9, wood: 1e9, stone: 1e9, ore: 1e9 };
  mods(p);
  return p;
}

/** One duel round between a train and a set of Battlements, luck pinned. */
function duel(gear: Partial<Record<keyof typeof SIEGE_GEAR, number>>, walls: Partial<Record<keyof typeof SIEGE_COUNTERS, number>>, orders: Partial<Player["army"]> = {}, only?: (keyof typeof SIEGE_GEAR)[]) {
  const attacker = empire("a");
  const defender = empire("d", (p) => Object.assign(p.army, orders));
  const atkPark = makePark({ ...emptySiegeGear(), ...gear }, fullGearIntegrity());
  const defPark = makePark({ ...emptySiegeCounters(), ...walls }, fullCounterIntegrity());
  const round = runDuelRound({ attacker, defender, atkPark, defPark, war: false, rng: () => 0.5, defenderEdge: 0, only, pots: walls.fire_pots ?? 0 });
  return { atkPark, defPark, round };
}

const worn = (park: { integrity: Record<string, number> }, t: string) => 1 - park.integrity[t]!;

describe("manning the Battlements", () => {
  it("crews Tower Catapults first, then Springalds", () => {
    const owned = { ...emptySiegeCounters(), counter_engine: 2, springalds: 2 };
    // 10 for the catapults, 6 for the Springalds.
    expect(crewCounters(owned, 16)).toMatchObject({ counter_engine: 2, springalds: 2 });
    // Five short of the catapults' second crew: one catapult, then a Springald.
    expect(crewCounters(owned, 8)).toMatchObject({ counter_engine: 1, springalds: 1 });
  });

  it("needs no engineers for Wall Works and Wall Stores", () => {
    const owned = { ...emptySiegeCounters(), hoardings: 7, fire_pots: 40, boiling_oil: 3, rocks: 90, forkpoles: 6 };
    expect(crewCounters(owned, 0)).toMatchObject({ hoardings: 7, fire_pots: 40, boiling_oil: 3, rocks: 90, forkpoles: 6 });
    for (const t of ["hoardings", "fire_pots", "boiling_oil", "rocks", "forkpoles"] as const) {
      expect(SIEGE_COUNTERS[t].crew).toBe(0);
    }
  });
});

describe("Tower Catapults", () => {
  const train = { trebuchets: 20, ballistae: 20, siege_towers: 20 };

  it.each(Object.keys(CATAPULT_ORDERS) as (keyof typeof CATAPULT_ORDERS)[])(
    "share their fire across trebuchets, ballistae and siege towers by the %s order",
    (order) => {
      const { atkPark } = duel(train, { counter_engine: 10 }, { catapultOrder: order });
      // Damage landed = wear × the type's health pool; it should follow the
      // order — once the bolt-throwers' glass jaw is taken back out.
      const keen = (t: keyof typeof train) => (t === "ballistae" ? SIEGE_FIRE.STONE_VS_BOLT_THROWERS : 1);
      const landed = (t: keyof typeof train) => (worn(atkPark, t) * SIEGE_GEAR[t].health) / keen(t);
      const total = landed("trebuchets") + landed("ballistae") + landed("siege_towers");
      for (const t of ["trebuchets", "ballistae", "siege_towers"] as const) {
        expect(landed(t) / total).toBeCloseTo(CATAPULT_ORDERS[order][t], 5);
      }
    },
  );

  it("turn everything on the ballistae and towers once the trebuchets are beaten", () => {
    const attacker = empire("a");
    const defender = empire("d");
    const integrity = { ...fullGearIntegrity(), trebuchets: COUNTER_DUEL.SILENCE_FLOOR - 0.01 };
    const atkPark = makePark({ ...emptySiegeGear(), ...train }, integrity);
    const defPark = makePark({ ...emptySiegeCounters(), counter_engine: 10 }, fullCounterIntegrity());
    runDuelRound({ attacker, defender, atkPark, defPark, war: false, rng: () => 0.5, defenderEdge: 0 });
    expect(atkPark.integrity.trebuchets).toBe(integrity.trebuchets); // left alone
    const landed = (t: "ballistae" | "siege_towers") =>
      (worn(atkPark, t) * SIEGE_GEAR[t].health) / (t === "ballistae" ? SIEGE_FIRE.STONE_VS_BOLT_THROWERS : 1);
    // 20 : 10 becomes two-thirds and one-third.
    expect(landed("ballistae") / (landed("ballistae") + landed("siege_towers"))).toBeCloseTo(2 / 3, 5);
  });

  it("put it all on the trebuchets in a bombardment, where nothing else is at the wall", () => {
    const { atkPark } = duel(train, { counter_engine: 10 }, {}, ["trebuchets"]);
    expect(worn(atkPark, "trebuchets")).toBeGreaterThan(0);
    expect(worn(atkPark, "ballistae")).toBe(0);
    expect(worn(atkPark, "siege_towers")).toBe(0);
  });
});

describe("bolt-throwers are glass to a stone-thrower", () => {
  it("a Tower Catapult's stone is worth three times as much against a ballista", () => {
    // The same share of the same fire, at engines of the same health.
    expect(SIEGE_GEAR.ballistae.health).toBe(SIEGE_COUNTERS.springalds.health);
    const order = { catapultOrder: "troops" as const };
    const { atkPark } = duel({ ballistae: 50, trebuchets: 50, siege_towers: 50 }, { counter_engine: 10 }, order);
    const perPoint = (t: "ballistae" | "trebuchets") =>
      (worn(atkPark, t) * SIEGE_GEAR[t].health) / CATAPULT_ORDERS.troops[t];
    expect(perPoint("ballistae") / perPoint("trebuchets")).toBeCloseTo(SIEGE_FIRE.STONE_VS_BOLT_THROWERS, 5);
  });

  it("and a trebuchet's is worth three times as much against a Springald", () => {
    // Springalds and Tower Catapults have the same health: shoot each alone.
    expect(SIEGE_COUNTERS.springalds.health).toBe(SIEGE_COUNTERS.counter_engine.health);
    const atSpringalds = duel({ trebuchets: 10 }, { springalds: 50 }).defPark;
    const atCatapults = duel({ trebuchets: 10 }, { counter_engine: 50 }).defPark;
    expect(worn(atSpringalds, "springalds") / worn(atCatapults, "counter_engine")).toBeCloseTo(
      SIEGE_FIRE.STONE_VS_BOLT_THROWERS,
      5,
    );
  });

  it("so Springalds behind Tower Catapults are safe until the catapults are silent", () => {
    const { defPark } = duel({ trebuchets: 30 }, { counter_engine: 10, springalds: 10 });
    expect(worn(defPark, "springalds")).toBe(0);
    expect(worn(defPark, "counter_engine")).toBeGreaterThan(0);
  });
});

describe("Fire Pots", () => {
  it("burn one siege tower for every ten thrown, and are spent", () => {
    const { atkPark, defPark } = duel({ siege_towers: 10 }, { fire_pots: 35 });
    expect(atkPark.crewed.siege_towers).toBe(7); // 30 pots, three towers
    expect(atkPark.integrity.siege_towers).toBeLessThan(1); // the other 5 scorch
    expect(defPark.crewed.fire_pots).toBe(0);
    expect(defPark.destroyed.fire_pots).toBe(35);
  });

  it("throw only as many as the parapet can bring to bear", () => {
    const attacker = empire("a");
    const defender = empire("d");
    const atkPark = makePark({ ...emptySiegeGear(), siege_towers: 10 }, fullGearIntegrity());
    const defPark = makePark({ ...emptySiegeCounters(), fire_pots: 100 }, fullCounterIntegrity());
    runDuelRound({ attacker, defender, atkPark, defPark, war: false, rng: () => 0.5, defenderEdge: 0, pots: 20 });
    expect(atkPark.crewed.siege_towers).toBe(8);
    expect(defPark.crewed.fire_pots).toBe(80);
  });

  it("throw no more than there are engines to burn", () => {
    const { atkPark, defPark } = duel({ siege_towers: 2 }, { fire_pots: 100 });
    expect(atkPark.crewed.siege_towers).toBe(0);
    expect(defPark.crewed.fire_pots).toBe(100 - 2 * WALL_STORES.POTS_PER_ENGINE);
  });

  it("go at towers first by default, rams first on that order, and nowhere on hold", () => {
    const train = { siege_towers: 3, rams: 3 };
    const towersFirst = duel(train, { fire_pots: 30 }).atkPark;
    expect(towersFirst.crewed).toMatchObject({ siege_towers: 0, rams: 3 });
    const ramsFirst = duel(train, { fire_pots: 30 }, { firePotOrder: "rams" }).atkPark;
    expect(ramsFirst.crewed).toMatchObject({ siege_towers: 3, rams: 0 });
    const spill = duel(train, { fire_pots: 40 }).atkPark;
    expect(spill.crewed).toMatchObject({ siege_towers: 0, rams: 2 }); // the spare ten
    const held = duel(train, { fire_pots: 30 }, { firePotOrder: "hold" });
    expect(held.atkPark.crewed).toMatchObject({ siege_towers: 3, rams: 3 });
    expect(held.defPark.crewed.fire_pots).toBe(30);
  });

  it("are not thrown in a bombardment, and cannot be shot at", () => {
    const { atkPark, defPark } = duel({ trebuchets: 30 }, { fire_pots: 50 }, {}, ["trebuchets"]);
    expect(defPark.crewed.fire_pots).toBe(50);
    expect(defPark.integrity.fire_pots).toBe(1);
    expect(atkPark.crewed.trebuchets).toBe(30);
  });
});

describe("the trebuchets' target and standing order", () => {
  it("take the Tower Catapults, then the Springalds, then the Hoardings", () => {
    const park = (crewed: Partial<Record<keyof typeof SIEGE_COUNTERS, number>>, low: (keyof typeof SIEGE_COUNTERS)[] = []) => {
      const integrity = fullCounterIntegrity();
      for (const t of low) integrity[t] = COUNTER_DUEL.SILENCE_FLOOR - 0.01;
      return makePark({ ...emptySiegeCounters(), ...crewed }, integrity);
    };
    const all = { counter_engine: 5, springalds: 5, hoardings: 5, fire_pots: 50 };
    expect(trebuchetTarget(park(all))).toBe("counter_engine");
    expect(trebuchetTarget(park(all, ["counter_engine"]))).toBe("springalds");
    expect(trebuchetTarget(park(all, ["counter_engine", "springalds"]))).toBe("hoardings");
    // Ammunition is not a target, and neither is a beaten engine.
    expect(trebuchetTarget(park({ fire_pots: 50, boiling_oil: 5 }))).toBeNull();
  });

  it("divide the barrage between the Battlements and the wall by order", () => {
    const a = empire("a");
    const balanced = trebuchetShares(a, "balanced", true);
    expect(balanced.counterShare).toBeGreaterThan(0);
    expect(balanced.counterShare + balanced.structureShare).toBeCloseTo(1);
    const duelling = trebuchetShares(a, "duel", true);
    expect(duelling.counterShare).toBeGreaterThan(balanced.counterShare);
    expect(duelling.structureShare).toBe(0);
    expect(trebuchetShares(a, "wall", true)).toEqual({ counterShare: 0, structureShare: 1 });
    // Nothing left to duel: the wall gets it all, whatever the order.
    expect(trebuchetShares(a, "duel", false)).toEqual({ counterShare: 0, structureShare: 1 });
  });
});

describe("the parapet: pots, oil, fork poles, rocks and the hands that work them", () => {
  const train = { ...emptySiegeGear(), siege_towers: 4, rams: 0, ladders: 20, ropes: 30 };
  const stocked = (mods: (p: Player) => void = () => {}) => empire("d", (p) => {
    p.army.siegeCounters = { ...emptySiegeCounters(), fire_pots: 1000, boiling_oil: 35, forkpoles: 100, rocks: 5000 };
    mods(p);
  });
  const OIL_CAP = Math.ceil(COUNTER_DUEL.OIL_SCALD_CAP / COUNTER_DUEL.OIL_SCALD_PER_CAULDRON);

  it("brings a fixed amount to bear per wall level", () => {
    const got = manParapet(stocked(), 7, 1e6, { ...train, siege_towers: 100, ladders: 100, ropes: 1000 });
    expect(got).toEqual({
      fire_pots: PARAPET.PER_WALL_LEVEL.fire_pots * 7,
      boiling_oil: 0, // no rams, no oil
      forkpoles: PARAPET.PER_WALL_LEVEL.forkpoles * 7,
      rocks: PARAPET.PER_WALL_LEVEL.rocks * 7,
    });
  });

  it("uses no more than there is to use it on, or than is in store", () => {
    // 4 towers want 40 pots but the wall throws 35; 20 ladders want 20 poles
    // but the wall works 14; 30 ropes carry 300 climbers, so 1,500 rocks at
    // most — the wall throws 140.
    expect(manParapet(stocked(), 7, 1e6, train)).toMatchObject({ fire_pots: 35, forkpoles: 14, rocks: 140 });
    expect(manParapet(stocked(), 7, 1e6, { ...train, siege_towers: 1, ladders: 3, ropes: 1 })).toMatchObject({
      fire_pots: 10, forkpoles: 3, rocks: 1 * WALL_EDGE.TROOPS_PER_GRAPPLE * PARAPET.ROCKS_PER_KILL,
    });
    const thin = stocked((p) => { p.army.siegeCounters = { ...emptySiegeCounters(), fire_pots: 4, forkpoles: 2, rocks: 9 }; });
    expect(manParapet(thin, 7, 1e6, train)).toMatchObject({ fire_pots: 4, forkpoles: 2, rocks: 9 });
    // Pots held back by standing order free their hands for the rest.
    expect(manParapet(stocked((p) => { p.army.firePotOrder = "hold"; }), 7, 1e6, train).fire_pots).toBe(0);
  });

  it("pours oil only at rams, and only up to the scald cap", () => {
    expect(manParapet(stocked(), 7, 1e6, { ...train, rams: 5 }).boiling_oil).toBe(OIL_CAP);
    expect(manParapet(stocked(), 7, 1e6, train).boiling_oil).toBe(0);
    const two = stocked((p) => { p.army.siegeCounters.boiling_oil = 2; });
    expect(manParapet(two, 7, 1e6, { ...train, rams: 5 }).boiling_oil).toBe(2);
  });

  it("needs a soldier per pot and per rock, two per cauldron and four per fork pole", () => {
    expect(PARAPET.HANDS).toEqual({ fire_pots: 1, boiling_oil: 2, forkpoles: 4, rocks: 1 });
    // 35 hands throw the pots; 40 more work ten poles; nobody is left for rocks.
    expect(manParapet(stocked(), 7, 75, train)).toMatchObject({ fire_pots: 35, forkpoles: 10, rocks: 0 });
    // With rams at the gate: 35 pots, then 12 hands pour the six cauldrons.
    expect(manParapet(stocked(), 7, 45, { ...train, rams: 5 })).toMatchObject({ fire_pots: 35, boiling_oil: 5, forkpoles: 0 });
    expect(manParapet(stocked(), 7, 0, train)).toEqual({ fire_pots: 0, boiling_oil: 0, forkpoles: 0, rocks: 0 });
  });

  it("mans the jobs in the garrison's standing order — pots, oil, poles, rocks by default", () => {
    expect(PARAPET_ORDERS.towers.order).toEqual(["fire_pots", "boiling_oil", "forkpoles", "rocks"]);
    const at = (order: keyof typeof PARAPET_ORDERS) =>
      manParapet(stocked((p) => { p.army.parapetOrder = order; }), 7, 60, train);
    expect(at("towers")).toMatchObject({ fire_pots: 35, forkpoles: 6, rocks: 1 });
    expect(at("ladders")).toMatchObject({ fire_pots: 4, forkpoles: 14, rocks: 0 });
    expect(at("ropes")).toMatchObject({ fire_pots: 0, forkpoles: 0, rocks: 60 });
  });

  // ── In a real castle attack ────────────────────────────────────────────
  const besieger = (gear: Partial<Record<keyof typeof SIEGE_GEAR, number>>) => empire("a", (p) => {
    p.army.footmen.heavy = 1000;
    p.army.siegeGear = { ...emptySiegeGear(), ...gear };
    p.army.siegeEngineers = 200;
  });
  const garrison = (counters: Partial<Record<keyof typeof SIEGE_COUNTERS, number>>, archersOnly = false) => empire("d", (p) => {
    p.army[archersOnly ? "archers" : "footmen"].heavy = 1000;
    p.buildings.walls = 5;
    p.wallIntegrity = 1;
    p.army.siegeCounters = { ...emptySiegeCounters(), ...counters };
  });
  const fight = (a: Player, d: Player, war = true) =>
    resolveBattle(a, d, "siege", { rng: () => 0.5, battleId: "b", tick: 1, warBonus: war });
  const climbLine = (r: ReturnType<typeof fight>) =>
    r.report.log.find((l) => /killed in the climb/.test(l.text))?.text ?? "";

  it("rocks kill one rope climber for every five thrown, and are spent", () => {
    const r = fight(besieger({ ropes: 30 }), garrison({ rocks: 1000 }));
    const thrown = PARAPET.PER_WALL_LEVEL.rocks * 5; // 100 at a level 5 wall
    expect(r.defender.army.siegeCounters.rocks).toBe(1000 - thrown);
    // All regulars, at war: each costs twice as much to kill.
    expect(climbLine(r)).toMatch(new RegExp(`^${thrown / PARAPET.ROCKS_PER_KILL / 2} of ours`));
    // The ropes are not cut, and their crews are not touched.
    expect(r.attacker.army.siegeGearIntegrity.ropes).toBe(1);
    expect(r.attacker.army.siegeEngineers).toBe(200);
    // The rest of the rope parties still got over.
    expect(r.report.escalade?.grappled).toBeGreaterThan(250);
  });

  it("fork poles push ladders off: their troops stay out and a tenth of them die", () => {
    const r = fight(besieger({ ladders: 20 }), garrison({ forkpoles: 10 }));
    // 10 poles at a level 5 wall, 30 troops a ladder: 300 thrown back, 30 dead
    // — 15 of them when every one is a regular.
    expect(r.report.log.some((l) => /fork poles push 10 of our 20 ladders/.test(l.text))).toBe(true);
    expect(climbLine(r)).toMatch(/^15 of ours/);
    expect(r.report.escalade?.laddered).toBeLessThanOrEqual(10 * WALL_EDGE.TROOPS_PER_LADDER);
    // Not broken, not spent, and nobody on either crew is hurt.
    expect(r.attacker.army.siegeGear.ladders).toBeGreaterThanOrEqual(10);
    expect(r.attacker.army.siegeGearIntegrity.ladders).toBe(1);
    expect(r.defender.army.siegeCounters.forkpoles).toBe(10);
    expect(r.defender.army.siegeCounterIntegrity.forkpoles).toBe(1);
  });

  it("archers cannot work the parapet", () => {
    const r = fight(besieger({ ropes: 30, ladders: 20, siege_towers: 2 }), garrison({ rocks: 1000, forkpoles: 10, fire_pots: 100 }, true));
    expect(r.defender.army.siegeCounters).toMatchObject({ rocks: 1000, forkpoles: 10, fire_pots: 100 });
    expect(climbLine(r)).toBe("");
  });

  it("nothing is thrown at a host that brought nothing to climb with", () => {
    const r = fight(besieger({}), garrison({ rocks: 1000, forkpoles: 10, fire_pots: 100 }));
    expect(r.defender.army.siegeCounters).toMatchObject({ rocks: 1000, forkpoles: 10, fire_pots: 100 });
  });
});

describe("the bolt-throwers and the Hoardings", () => {
  const dead = (before: Player, after: Player) =>
    before.army.footmen.heavy - after.army.footmen.heavy;
  const besieger = (ballistae: number) => empire("a", (p) => {
    p.army.footmen.heavy = 3000;
    p.army.siegeGear.ballistae = ballistae;
    p.army.siegeEngineers = ballistae * 3;
  });
  const garrison = (mods: (p: Player) => void = () => {}) => empire("d", (p) => {
    p.army.footmen.heavy = 3000;
    p.buildings.walls = 5;
    p.wallIntegrity = 1;
    mods(p);
  });
  const fight = (a: Player, d: Player) =>
    resolveBattle(a, d, "siege", { rng: () => 0.5, battleId: "b", tick: 1, warBonus: true });

  it("ballistae kill men in numbers", () => {
    const d = garrison();
    const without = dead(d, fight(besieger(0), d).defender);
    const with20 = dead(d, fight(besieger(20), d).defender);
    expect(SIEGE_FIRE.BALLISTA).toBeGreaterThan(1);
    expect(with20 - without).toBeGreaterThan(20);
  });

  it("five Hoardings neutralise one ballista, and take the fire they stop", () => {
    const bare = garrison();
    const sheltered = garrison((p) => { p.army.siegeCounters.hoardings = 100; }); // 20 ballistae's worth
    const half = garrison((p) => { p.army.siegeCounters.hoardings = 50; });
    const base = dead(bare, fight(besieger(0), bare).defender);
    const extra = (d: Player) => dead(d, fight(besieger(20), d).defender) - base;
    expect(HOARDING.BALLISTAE_SHELTERED * 5).toBe(1);
    expect(extra(sheltered)).toBe(0);
    expect(extra(half)).toBeGreaterThan(0);
    expect(extra(half)).toBeLessThan(extra(bare));
    expect(fight(besieger(20), sheltered).defender.army.siegeCounterIntegrity.hoardings).toBeLessThan(1);
  });

  it("Springalds hit the host harder than ballistae do, from a standing wall", () => {
    const a = besieger(0);
    const none = garrison();
    const armed = garrison((p) => { p.army.siegeCounters.springalds = 20; p.army.siegeEngineers = 60; });
    const onRubble = garrison((p) => { p.army.siegeCounters.springalds = 20; p.army.siegeEngineers = 60; p.wallIntegrity = 0.0001; });
    const base = dead(a, fight(a, none).attacker);
    const fromWall = dead(a, fight(a, armed).attacker) - base;
    expect(fromWall).toBeGreaterThan(20);
    expect(SIEGE_FIRE.SPRINGALD_ON_WALL).toBeGreaterThan(SIEGE_FIRE.BALLISTA);
    // Same Springalds on a wall that is all but gone: less of an edge.
    const rubbleBase = dead(a, fight(a, garrison((p) => { p.wallIntegrity = 0.0001; })).attacker);
    expect(dead(a, fight(a, onRubble).attacker) - rubbleBase).toBeLessThan(fromWall);
  });
});

describe("Boiling Oil and the rams", () => {
  const besieger = (rams: number) => empire("a", (p) => {
    p.army.footmen.heavy = 3000;
    p.army.siegeGear.rams = rams;
    p.army.siegeEngineers = rams * 2;
  });
  const garrison = (oil: number) => empire("d", (p) => {
    p.army.footmen.heavy = 3000;
    p.buildings.walls = 10; // a Citadel: twenty rams cannot level it in one go
    p.wallIntegrity = 1;
    p.army.siegeCounters.boiling_oil = oil;
  });
  const fight = (a: Player, d: Player) =>
    resolveBattle(a, d, "siege", { rng: () => 0.5, battleId: "b", tick: 1, warBonus: true });

  it("pours no more than reaches the cap, and every cauldron poured is spent", () => {
    const most = Math.ceil(COUNTER_DUEL.OIL_SCALD_CAP / COUNTER_DUEL.OIL_SCALD_PER_CAULDRON);
    const out = fight(besieger(20), garrison(most + 4));
    expect(out.defender.army.siegeCounters.boiling_oil).toBe(4);
    expect(out.report.log.map((l) => l.text).join("\n")).toMatch(/boiling oil come over the parapet/);
    // No rams, nothing to pour on: the oil stays in the stores.
    expect(fight(besieger(0), garrison(most + 4)).defender.army.siegeCounters.boiling_oil).toBe(most + 4);
  });

  it("ten rams take about a tenth off a Citadel in one castle attack", () => {
    const peace = resolveBattle(besieger(10), garrison(0), "siege", { rng: () => 0.5, battleId: "b", tick: 1 });
    expect(peace.report.wallIntegrityDamage).toBeGreaterThan(0.08);
    expect(peace.report.wallIntegrityDamage).toBeLessThan(0.12);
  });

  it("takes rams off the wall by killing the men who push them", () => {
    const wall = (oil: number) => fight(besieger(20), garrison(oil)).report.wallIntegrityDamage;
    expect(wall(0)).toBeGreaterThan(0);
    expect(wall(0)).toBeLessThan(1);
    // The oil reaches its cap of 60% of the pushers — but these are all
    // regulars, hearthsworn, so half of that die: 30% fewer rams at work.
    expect(wall(20)).toBeLessThan(wall(0) * 0.75);
  });
});

describe("when engineers die", () => {
  /** A park of 20 trebuchets (100 crew), worn by `lost` of its health. */
  const hit = (lost: number, roll: number, covered: boolean) => {
    const park = makePark({ ...emptySiegeGear(), trebuchets: 20, rams: 10 }, fullGearIntegrity());
    const before = parkHealth(park);
    park.integrity.trebuchets = 1 - lost;
    return crewsKilled(() => roll, before, park, (t) => SIEGE_GEAR[t].crew, covered);
  };

  it("nobody, until that kind of engine has lost a tenth of its health", () => {
    expect(hit(ENGINEER_RISK.TRIGGER - 0.01, 0.99, false)).toBe(0);
    expect(hit(ENGINEER_RISK.TRIGGER + 0.01, 0.5, true)).toBeGreaterThan(0);
  });

  it("then a rolled 10–20% of the crews that manned it — and only of that kind", () => {
    // 100 trebuchet crew; the untouched rams' 20 are not at risk.
    const low = hit(0.5, 0, true);
    const high = hit(0.5, 0.999, true);
    expect(low).toBeGreaterThanOrEqual(Math.floor(100 * ENGINEER_RISK.CHANCE.min));
    expect(high).toBeLessThanOrEqual(Math.ceil(100 * ENGINEER_RISK.CHANCE.max));
    expect(high).toBeGreaterThan(low);
  });

  it("three times as many with no army around them", () => {
    const covered = hit(0.5, 0.5, true);
    const bare = hit(0.5, 0.5, false);
    expect(bare / covered).toBeCloseTo(ENGINEER_RISK.UNCOVERED, 0);
  });

  it("counts destroyed engines as health lost, not just worn ones", () => {
    const park = makePark({ ...emptySiegeGear(), siege_towers: 10 }, fullGearIntegrity());
    const before = parkHealth(park);
    park.crewed.siege_towers = 7; // three burnt by Fire Pots
    expect(crewsKilled(() => 0.5, before, park, (t) => SIEGE_GEAR[t].crew, true)).toBeGreaterThan(0);
  });

  it("covers the crews with ten troops for every engineer, hired and raised alike", () => {
    const p = empire("p", (x) => {
      x.army.footmen.heavy = 700;
      x.army.mercenaries.footmen.heavy = 300; // 1,000 troops in all
      x.army.siegeEngineers = 70;
      x.army.mercenaries.engineers = 30; // 100 engineers in all
    });
    expect(crewsCovered(p)).toBe(true);
    p.army.mercenaries.engineers = 31;
    expect(crewsCovered(p)).toBe(false);
    // An army cut from under its crews leaves them exposed.
    p.army.mercenaries.engineers = 30;
    p.army.footmen.heavy = 600;
    expect(crewsCovered(p)).toBe(false);
  });

  it("divides the dead by the ordinary casualty rule, in a real bombardment", () => {
    // Thirty Tower Catapults shoot ten trebuchets to pieces.
    const a = empire("a", (x) => {
      x.army.footmen.heavy = 2000;
      x.army.siegeGear.trebuchets = 10;
      x.army.siegeEngineers = 30;
      x.army.mercenaries.engineers = 20;
    });
    const d = empire("d", (x) => {
      x.army.footmen.heavy = 2000;
      x.buildings.walls = 5;
      x.wallIntegrity = 1;
      x.army.siegeCounters.counter_engine = 30;
      x.army.siegeEngineers = 150;
    });
    const out = resolveBombard(a, d, { rng: () => 0.5, battleId: "b", tick: 1, warBonus: true });
    const hiredDead = 20 - out.attacker.army.mercenaries.engineers;
    const ownDead = 30 - out.attacker.army.siegeEngineers;
    expect(hiredDead).toBeGreaterThan(0);
    expect(hiredDead).toBeGreaterThan(ownDead); // the hired take 90%, and yours are hearthsworn
  });
});

describe("a sally in a bombardment", () => {
  const besieger = (line: number) => empire("a", (x) => {
    x.army.footmen.heavy = line;
    x.army.siegeGear.trebuchets = 10;
    x.army.siegeEngineers = 35;
    x.army.mercenaries.engineers = 15;
  });
  const garrison = (sortie: boolean) => empire("d", (x) => {
    x.army.cavalry = { light: 0, medium: 0, heavy: 700 };
    x.army.mercenaries.cavalry = { light: 0, medium: 0, heavy: 300 };
    x.buildings.walls = 5;
    x.wallIntegrity = 1;
    x.army.sortieEnabled = sortie;
  });
  const bombard = (a: Player, d: Player) => resolveBombard(a, d, { rng: () => 0.5, battleId: "b", tick: 1 });
  const troops = (p: Player) => p.army.footmen.heavy + p.army.cavalry.heavy + p.army.mercenaries.cavalry.heavy;

  it("rides out at a gun-line the besieger's army cannot cover, and troops die", () => {
    const a = besieger(200);
    const d = garrison(true);
    const out = bombard(a, d);
    expect(out.report.sortied).toBe(true);
    expect(out.report.log.some((l) => l.phase === "sortie")).toBe(true);
    expect(troops(out.attacker)).toBeLessThan(troops(a));
    expect(troops(out.defender)).toBeLessThan(troops(d));
    // It got in among the trebuchets: engines worn, and crews dead with no
    // minimum and no cover, though nothing in the Battlements shot at them.
    expect(out.attacker.army.siegeGearIntegrity.trebuchets).toBeLessThan(1);
    expect(out.attacker.army.mercenaries.engineers).toBeLessThan(15);
  });

  it("stays behind the wall without the order, or against a host that outweighs it", () => {
    const unordered = bombard(besieger(200), garrison(false));
    expect(unordered.report.sortied).toBeFalsy();
    expect(troops(unordered.attacker)).toBe(troops(besieger(200)));
    const covered = bombard(besieger(4000), garrison(true));
    expect(covered.report.sortied).toBeFalsy();
    expect(covered.attacker.army.mercenaries.engineers).toBe(15);
  });
});

describe("what a wall can hold, and what a ruler may order", () => {
  it("caps Wall Works and Wall Stores by wall level, not by crew", () => {
    const p = empire("p", (x) => { x.buildings.walls = 3; });
    const room = WALL_STORES.FIRE_POTS_PER_WALL_LEVEL * 3;
    expect(buyCounter(p, "fire_pots", room).player.army.siegeCounters.fire_pots).toBe(room);
    expect(() => buyCounter(p, "fire_pots", room + 1)).toThrow(/wall has room/);
    expect(() => buyCounter(p, "boiling_oil", WALL_STORES.BOILING_OIL_PER_WALL_LEVEL * 3 + 1)).toThrow(/wall has room/);
    expect(() => buyCounter(p, "hoardings", WALL_STORES.HOARDINGS_PER_WALL_LEVEL * 3 + 1)).toThrow(/wall has room/);
    expect(() => buyCounter(p, "rocks", WALL_STORES.ROCKS_PER_WALL_LEVEL * 3 + 1)).toThrow(/wall has room/);
    // Fork Poles need no engineers now: a wall keeps what it can use.
    expect(buyCounter(p, "forkpoles", 6).player.army.siegeCounters.forkpoles).toBe(6);
    expect(() => buyCounter(p, "forkpoles", 7)).toThrow(/wall has room/);
    // No wall, no stores.
    expect(() => buyCounter(empire("q"), "fire_pots", 1)).toThrow(/wall has room/);
  });

  it("sells rocks for stone and gold", () => {
    const p = empire("p", (x) => { x.buildings.walls = 3; });
    const after = buyCounter(p, "rocks", 10).player;
    expect(p.gold - after.gold).toBe(10 * SIEGE_COUNTERS.rocks.gold);
    expect(p.resources.stone - after.resources.stone).toBe(10 * SIEGE_COUNTERS.rocks.stone);
    expect(SIEGE_COUNTERS.rocks).toMatchObject({ gold: 100, stone: 100, wood: 0, ore: 0 });
  });

  it("sells only what is in full repair, for half the build cost — stone included", () => {
    const p = empire("p", (x) => { x.buildings.walls = 3; x.army.siegeCounters.hoardings = 4; });
    const sold = sellSiege(p, "hoardings", 2).player;
    expect(sold.army.siegeCounters.hoardings).toBe(2);
    for (const r of ["wood", "stone", "ore"] as const) {
      expect(sold.resources[r] - p.resources[r]).toBe(2 * SIEGE_COUNTERS.hoardings[r] * 0.5);
    }
    expect(sold.gold - p.gold).toBe(2 * SIEGE_COUNTERS.hoardings.gold * 0.5);
    const worn = empire("w", (x) => { x.army.siegeCounters.hoardings = 4; x.army.siegeCounterIntegrity.hoardings = 0.99; });
    expect(() => sellSiege(worn, "hoardings", 1)).toThrow(/full repair/);
  });

  it("still caps Wall Engines by the crews that can man them", () => {
    const p = empire("p", (x) => { x.buildings.walls = 3; x.army.siegeEngineers = 3; });
    expect(buyCounter(p, "springalds", 2).player.army.siegeCounters.springalds).toBe(2);
    expect(() => buyCounter(p, "springalds", 3)).toThrow(/engineers can only keep/);
  });

  it("keeps the three standing orders, and falls back to the default on nonsense", () => {
    const p = empire("p");
    expect(setSiegeStance(p, "wall").player.army.siegeStance).toBe("wall");
    expect(setSiegeStance(p, "sideways").player.army.siegeStance).toBe("balanced");
    expect(setCatapultOrder(p, "troops").player.army.catapultOrder).toBe("troops");
    expect(setCatapultOrder(p, "").player.army.catapultOrder).toBe("duel");
    expect(setFirePotOrder(p, "hold").player.army.firePotOrder).toBe("hold");
    expect(setFirePotOrder(p, "x").player.army.firePotOrder).toBe("towers");
    expect(setParapetOrder(p, "ropes").player.army.parapetOrder).toBe("ropes");
    expect(setParapetOrder(p, "x").player.army.parapetOrder).toBe("towers");
  });

  it("brings old records forward", () => {
    const p = empire("p");
    delete (p.army.siegeCounters as Partial<typeof p.army.siegeCounters>).springalds;
    (p.army as { siegeStance?: string }).siegeStance = "counter";
    delete (p.army.siegeCounters as Partial<typeof p.army.siegeCounters>).rocks;
    (p.army.siegeCounters as Record<string, number>).billhooks = 12;
    const n = normalizePlayer(p);
    expect(n.army.siegeCounters.rocks).toBe(0);
    expect("billhooks" in n.army.siegeCounters).toBe(false);
    expect(n.army.siegeCounters.springalds).toBe(0);
    expect(n.army.siegeCounterIntegrity.springalds).toBe(1);
    expect(n.army.siegeStance).toBe("duel");
  });
});

describe("what the Battlements are worth on the ladder", () => {
  const part = (p: Player, label: string) => rankingBreakdown(p).find((x) => x.label === label)!.points;
  const base = (mods: (p: Player) => void) => empire("r", (p) => { p.buildings.walls = 5; mods(p); });

  it("scores a manned Tower Catapult or Springald at 1,000, and an unmanned one at nothing", () => {
    const unmanned = base((p) => { p.army.siegeCounters.counter_engine = 4; p.army.siegeCounters.springalds = 2; });
    expect(part(unmanned, "Battlements")).toBe(0);
    // 13 engineers man two catapults (10) and one Springald (3).
    const manned = base((p) => {
      p.army.siegeCounters.counter_engine = 4; p.army.siegeCounters.springalds = 2; p.army.siegeEngineers = 13;
    });
    expect(part(manned, "Battlements")).toBe(3 * 1000);
  });

  it("scores Hoardings at 200 each, up to what the wall holds", () => {
    expect(part(base((p) => { p.army.siegeCounters.hoardings = 30; }), "Battlements")).toBe(30 * SCORE.PER_HOARDING);
    const over = base((p) => { p.army.siegeCounters.hoardings = 80; });
    expect(part(over, "Battlements")).toBe(WALL_STORES.HOARDINGS_PER_WALL_LEVEL * 5 * 200);
  });

  it("scores Fork Poles and ammunition at nothing", () => {
    const p = base((x) => {
      x.army.siegeCounters = { ...emptySiegeCounters(), forkpoles: 10, fire_pots: 1000, boiling_oil: 15, rocks: 1000 };
    });
    expect(part(p, "Battlements")).toBe(0);
  });

  it("scores civilians at 20, engineers at 30 (hired 25), spies and scouts at 60 (hired 30), sellswords at half", () => {
    expect(SCORE).toMatchObject({
      PER_CIVILIAN: 20, PER_ENGINEER: 30, PER_MERC_ENGINEER: 25, PER_AGENT: 60, PER_MERC_AGENT: 30, MERC_POWER_FACTOR: 0.5,
    });
    expect(SCORE.PER_AGENT).toBe(2 * SCORE.PER_ENGINEER);
    const p = base((x) => {
      x.idlePeasants = 100; x.army.scouts = 10; x.army.spies = 5; x.army.siegeEngineers = 10;
      x.army.mercenaries.engineers = 4; x.army.mercenaries.spies = 2; x.army.mercenaries.scouts = 2;
      x.army.mercenaries.footmen.heavy = 100;
    });
    expect(part(p, "Spies & scouts")).toBe(15 * 60 + 4 * 30);
    expect(part(p, "Engineers")).toBe(10 * 30 + 4 * 25);
    expect(part(p, "Sellswords")).toBe(100 * 30 * 0.5);
  });
});
