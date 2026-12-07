import { RACES } from "../constants";
import { describe, expect, it } from "vitest";
import {
  CATAPULT_ORDERS,
  COUNTER_DUEL,
  ENGINEER_RISK,
  HOARDING,
  PARAPET,
  FIRE_POT_ORDER,
  PARAPET_ORDER,
  type ParapetPiece,
  ranked,
  type ArcherOrder,
  SALLY_ORDERS,
  type SallyOrder,
  SORTIE,
  SCORE,
  SIEGE_COUNTERS,
  SIEGE_ACCURACY,
  SIEGE_FIRE,
  SIEGE_GEAR,
  BOMBARDABLE,
  BOMBARD_ORDER,
  TREBUCHET_ORDER,
  WALL_BREACH_PIVOT,
  WALL_EDGE,
  WALL_STORES,
} from "../constants";
import { buySiegeCounter as buyCounter, setCatapultOrder, setFirePotOrder, setFirePotsHeld, setSallyOrder, setArcherOrder, sellSiege, setParapetOrder, setTrebuchetOrder, setBombardOrder, setTownAim } from "./commands";
import {
  crewCounters,
  crewsCovered,
  crewsKilled,
  makePark,
  manParapet,
  parkHealth,
  runDuelRound,
  type Barrage,
} from "./combat/duel";
import { resolveBattle, resolveBombard, type Player } from "./index";
import { rankingBreakdown } from "./score";
import { boltDelivery } from "./combat/model";
import { newEmpire } from "./newEmpire";
import { emptySiegeCounters, emptySiegeGear, fullCounterIntegrity, fullGearIntegrity, normalizePlayer } from "./types";

/**
 * THE BATTLEMENTS — Wall Engines (crewed), Wall Works (built, no crew) and
 * Wall Stores (ammunition, spent when thrown) — and the standing orders that
 * direct a siege on both sides.
 */
function empire(id: string, mods: (p: Player) => void = () => {}): Player {
  const p = newEmpire({ id, name: id, race: "human" });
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
  const round = runDuelRound({ attacker, defender, atkPark, defPark, war: false, defenderEdge: 0, only, pots: walls.fire_pots ?? 0 });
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
    runDuelRound({ attacker, defender, atkPark, defPark, war: false, defenderEdge: 0 });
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
    // Springalds and Hoardings neither shoot back: shoot each alone, and weigh
    // the wear by the health it was taken from.
    const atSpringalds = duel({ trebuchets: 10 }, { springalds: 50 }).defPark;
    const atTimber = duel({ trebuchets: 10 }, { hoardings: 500 }).defPark;
    const lost = (park: typeof atTimber, t: "springalds" | "hoardings", n: number) =>
      worn(park, t) * n * SIEGE_COUNTERS[t].health;
    expect(lost(atSpringalds, "springalds", 50) / lost(atTimber, "hoardings", 500)).toBeCloseTo(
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
    runDuelRound({ attacker, defender, atkPark, defPark, war: false, defenderEdge: 0, pots: 20 });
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
    const ramsFirst = duel(train, { fire_pots: 30 }, { firePotOrder: ["rams", "siege_towers"] }).atkPark;
    expect(ramsFirst.crewed).toMatchObject({ siege_towers: 3, rams: 0 });
    const spill = duel(train, { fire_pots: 40 }).atkPark;
    expect(spill.crewed).toMatchObject({ siege_towers: 0, rams: 2 }); // the spare ten
    const held = duel(train, { fire_pots: 30 }, { firePotsHeld: true });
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

describe("the trebuchets' list", () => {
  // Ten trebuchets against whatever is on the wall, with a wall that never runs out.
  const fire = (
    walls: Partial<Record<keyof typeof SIEGE_COUNTERS, number>>,
    barrage: Partial<Barrage> = {},
    trebuchets = 10,
  ) => {
    const atkPark = makePark({ ...emptySiegeGear(), trebuchets }, fullGearIntegrity());
    const defPark = makePark({ ...emptySiegeCounters(), ...walls }, fullCounterIntegrity());
    const round = runDuelRound({
      attacker: empire("a"), defender: empire("d"), atkPark, defPark, war: false, defenderEdge: 0,
      barrage: { order: TREBUCHET_ORDER, wallRoom: 1e12, ...barrage },
    });
    return { round, defPark };
  };
  const wallFirst = ["wall", "counter_engine", "springalds", "hoardings"] as const;
  const vsWall = SIEGE_ACCURACY.walls.from;
  const vsBattlements = SIEGE_ACCURACY.siege.from;
  // Everything ten trebuchets throw, read back off a wall that took all of it.
  const thrown = fire({}, { order: wallFirst }).round.wallDamage / vsWall;

  it("puts everything on the wall when the wall is first, and leaves the Battlements to shoot", () => {
    const { round, defPark } = fire({ springalds: 5, hoardings: 50 }, { order: wallFirst });
    expect(round.wallDamage).toBeCloseTo(thrown * vsWall, 3);
    expect(round.strayWall).toBe(0);
    expect(round.counterDamage).toEqual({});
    expect(defPark.integrity.springalds).toBe(1);
  });

  it("answers Tower Catapults only with the trebuchets they left standing — the tower shoots first", () => {
    expect(COUNTER_DUEL.FIRST_STRIKE).toBe(1);
    // Catapults ranked last, so the trebuchets never touch them: the wall takes
    // everything that is thrown, and less is thrown for every engine broken.
    const shotAt = fire({ counter_engine: 5 }, { order: wallFirst });
    expect(shotAt.round.gearDamage.trebuchets!).toBeGreaterThan(0);
    expect(shotAt.round.wallDamage).toBeLessThan(thrown * vsWall);
    expect(shotAt.defPark.integrity.counter_engine).toBe(1);
    // An even duel between masters: the train is wrecked and gets no stone away.
    const masters = (p: Player) => { p.research.levels.siegecraft = 5; };
    const out = resolveBombard(
      empire("a", (p) => { p.army.siegeGear.trebuchets = 20; p.army.siegeEngineers = 200; masters(p); }),
      empire("d", (p) => {
        p.buildings.walls = 5; p.wallIntegrity = 1; masters(p);
        p.army.siegeCounters.counter_engine = 20; p.army.siegeEngineers = 200;
      }),
      { rng: () => 0.5, battleId: "b", tick: 1 },
    );
    expect(out.attacker.army.siegeGear.trebuchets).toBe(0);
    expect(out.defender.army.siegeCounters.counter_engine).toBe(20);
    expect(out.defender.army.siegeCounterIntegrity.counter_engine).toBe(1);
  });

  it("lands its accuracy on the Battlements, and half of what misses strikes the wall beneath", () => {
    expect(SIEGE_FIRE.MISS_ONTO_WALL).toBe(0.5);
    // More timber than ten trebuchets can chew through: nothing spills.
    const { round } = fire({ hoardings: 100_000 });
    expect(round.counterDamage.hoardings).toBeCloseTo(thrown * vsBattlements, 3);
    const strays = thrown * (1 - vsBattlements) * SIEGE_FIRE.MISS_ONTO_WALL * vsWall;
    expect(round.strayWall).toBeCloseTo(strays, 3);
    expect(round.wallDamage).toBeCloseTo(strays, 3);
    // …and no stone strays onto a wall that is not there.
    expect(fire({ hoardings: 100_000 }, { wallRoom: 0 }).round.wallDamage).toBe(0);
  });

  it("shoots each target until it is wrecked, then spills down the list", () => {
    const { round, defPark } = fire({ counter_engine: 1, springalds: 1, hoardings: 2 }, {}, 200);
    // Wrecked outright — not left silent to be mended.
    expect(defPark.crewed).toMatchObject({ counter_engine: 0, springalds: 0, hoardings: 0 });
    expect(round.countersBroken).toMatchObject({ counter_engine: 1, springalds: 1, hoardings: 2 });
    // …and the wall, last on the list, takes aimed fire on top of the strays.
    expect(round.wallDamage).toBeGreaterThan(round.strayWall);
    expect(round.strayWall).toBeGreaterThan(0);
    // Too little fire for the first target: nothing reaches the second.
    const short = fire({ counter_engine: 50, springalds: 5 }).defPark;
    expect(short.crewed.counter_engine).toBeGreaterThan(0);
    expect(short.integrity.springalds).toBe(1);
    // An engine already beaten silent is still a target until it is wrecked.
    const quiet = makePark({ ...emptySiegeCounters(), counter_engine: 5 }, { ...fullCounterIntegrity(), counter_engine: 0.22 });
    runDuelRound({
      attacker: empire("a"), defender: empire("d"), defPark: quiet, war: false, defenderEdge: 0,
      atkPark: makePark({ ...emptySiegeGear(), trebuchets: 200 }, fullGearIntegrity()),
      barrage: { order: TREBUCHET_ORDER, wallRoom: 1e12 },
    });
    expect(quiet.crewed.counter_engine).toBe(0);
  });

  it("in a bombardment stops the wall at the breach and sends the rest on to the town", () => {
    const room = thrown * vsWall * 0.25;
    const { round, defPark } = fire({ springalds: 5 }, { order: BOMBARD_ORDER, wallRoom: room, town: true });
    expect(round.wallDamage).toBeCloseTo(room, 3);
    expect(round.townFire).toBeCloseTo(thrown * 0.75, 3);
    // Whatever is ranked below the wall is never shot at.
    expect(defPark.integrity.springalds).toBe(1);
    // With no wall to breach, the whole barrage is the town's.
    expect(fire({}, { order: BOMBARD_ORDER, wallRoom: 0, town: true }).round.townFire).toBeCloseTo(thrown, 3);
  });

  it("Tower Catapults spill what a wrecked target could not absorb onto the others", () => {
    // One ballista and thirty catapults on 'Protect the troops': the ballista
    // cannot soak 70% of that, so the trebuchets take more than their 20%.
    const park = (gear: Partial<Record<keyof typeof SIEGE_GEAR, number>>) =>
      duel(gear, { counter_engine: 30 }, { catapultOrder: "troops" });
    const alone = park({ trebuchets: 30, siege_towers: 30, ballistae: 30 }).round.gearDamage.trebuchets!;
    const spilled = park({ trebuchets: 30, siege_towers: 30, ballistae: 1 });
    expect(spilled.atkPark.crewed.ballistae).toBe(0);
    expect(spilled.round.gearDamage.trebuchets!).toBeGreaterThan(alone * 1.5);
  });
});

describe("a bombardment's list and its aim in the town", () => {
  const besieger = (mods: (p: Player) => void = () => {}) => empire("a", (p) => {
    p.army.siegeGear.trebuchets = 40;
    p.army.siegeEngineers = 400;
    p.army.footmen.heavy = 5000;
    mods(p);
  });
  const town = (wall: number) => empire("d", (p) => {
    p.buildings.walls = 3;
    p.wallIntegrity = wall;
    for (const b of BOMBARDABLE) (p.buildings as Record<string, number>)[b.id] = 3;
  });
  const bombard = (a: Player, d: Player, roll = 0.5) =>
    resolveBombard(a, d, { rng: () => roll, battleId: "b", tick: 1 });

  it("breaches the wall and burns the town in the same bombardment", () => {
    const out = bombard(besieger(), town(0.52));
    expect(out.defender.wallIntegrity).toBe(WALL_BREACH_PIVOT);
    const keys = out.report.steps!.map((x) => x.key);
    expect(keys).toContain("wall");
    expect(keys).toContain("town");
    expect((out.report.buildingDamage ?? []).length).toBeGreaterThan(0);
  });

  it("never takes a wall below the breach", () => {
    const out = bombard(besieger(), town(WALL_BREACH_PIVOT));
    expect(out.defender.wallIntegrity).toBe(WALL_BREACH_PIVOT);
    expect(out.report.steps!.map((x) => x.key)).not.toContain("wall");
  });

  it("leans on the kind of building ordered, as often as the trebuchets find a building at all", () => {
    const kinds = (aim: "random" | "stores" | "producers", roll: number) => {
      const out = bombard(besieger((p) => { p.army.townAim = aim; }), town(WALL_BREACH_PIVOT), roll);
      return (out.report.buildingDamage ?? []).map((b) => BOMBARDABLE.find((x) => x.id === b.building)!.kind);
    };
    // A roll under the accuracy: every stone finds what it was sent for.
    const low = SIEGE_ACCURACY.buildings.from / 2;
    expect(new Set(kinds("producers", low))).toEqual(new Set(["producers"]));
    expect(new Set(kinds("stores", low))).toEqual(new Set(["stores"]));
    // A roll over it: the aim does nothing, and the stones fall as at random.
    expect(kinds("producers", 0.9)).toEqual(kinds("random", 0.9));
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
    expect(manParapet(stocked((p) => { p.army.firePotsHeld = true; }), 7, 1e6, train).fire_pots).toBe(0);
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

  it("mans the jobs in the garrison's own order — pots, oil, poles, rocks by default", () => {
    expect(PARAPET_ORDER).toEqual(["fire_pots", "boiling_oil", "forkpoles", "rocks"]);
    const at = (order?: ParapetPiece[]) =>
      manParapet(stocked((p) => { p.army.parapetOrder = order; }), 7, 60, train);
    expect(at()).toMatchObject({ fire_pots: 35, forkpoles: 6, rocks: 1 });
    expect(at(["forkpoles", "fire_pots", "boiling_oil", "rocks"])).toMatchObject({ fire_pots: 4, forkpoles: 14, rocks: 0 });
    expect(at(["rocks", "forkpoles", "fire_pots", "boiling_oil"])).toMatchObject({ fire_pots: 0, forkpoles: 0, rocks: 60 });
    // Any arrangement of the four is allowed, not just three presets.
    expect(at(["forkpoles", "rocks", "boiling_oil", "fire_pots"])).toMatchObject({ fire_pots: 0, forkpoles: 14, rocks: 4 });
  });

  it("reads a ranking only when it is a full reordering", () => {
    expect(ranked("rams,siege_towers", FIRE_POT_ORDER)).toEqual(["rams", "siege_towers"]);
    expect(ranked(["rams"], FIRE_POT_ORDER)).toEqual([...FIRE_POT_ORDER]);
    expect(ranked("rams,rams", FIRE_POT_ORDER)).toEqual([...FIRE_POT_ORDER]);
    expect(ranked(undefined, PARAPET_ORDER)).toEqual([...PARAPET_ORDER]);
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
    expect(with20 - without).toBeGreaterThan(15);
  });

  it("Siegecraft aims the bolt-throwers: 30% of their fire lands untrained, 60% at mastery", () => {
    expect(SIEGE_ACCURACY.bolts).toEqual({ from: 0.3, to: 0.6 });
    const trained = (p: Player) => { p.research.levels.siegecraft = 5; return p; };
    expect(boltDelivery(besieger(1))).toBeCloseTo(0.3);
    expect(boltDelivery(trained(besieger(1)))).toBeCloseTo(0.6);
    // In the field mastery adds +100% power as well. These fights are at clan
    // war (another +100%), so power goes 2 → 3 while accuracy doubles: 3×.
    const d = garrison();
    const base = dead(d, fight(besieger(0), d).defender);
    const raw = dead(d, fight(besieger(20), d).defender) - base;
    const masters = dead(d, fight(trained(besieger(20)), d).defender) - dead(d, fight(trained(besieger(0)), d).defender);
    expect(masters / raw).toBeGreaterThan(2.7);
    expect(masters / raw).toBeLessThan(3.3);
    // The wall's Springalds are aimed by the garrison's own study.
    const walled = (lvl: number) => garrison((p) => {
      p.army.siegeCounters.springalds = 10;
      p.army.siegeEngineers = 30;
      p.research.levels.siegecraft = lvl;
    });
    const fallen = (g: Player) => 3000 - fight(besieger(0), g).attacker.army.footmen.heavy;
    expect(fallen(walled(5)) - fallen(garrison())).toBeGreaterThan(3 * (fallen(walled(0)) - fallen(garrison())));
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

  // ── What the sally goes for ───────────────────────────────────────────
  const ordered = (order?: SallyOrder, mods: (a: Player) => void = () => {}, archerOrder?: ArcherOrder) => {
    const a = besieger(200);
    a.army.archers.heavy = 400;
    a.army.siegeGear.trebuchets = 4;
    a.army.archerOrder = archerOrder;
    mods(a);
    const d = garrison(true);
    d.army.sallyOrder = order;
    const out = bombard(a, d);
    expect(out.report.sortied).toBe(true);
    return {
      archers: 400 - out.attacker.army.archers.heavy,
      crews: 50 - out.attacker.army.siegeEngineers - out.attacker.army.mercenaries.engineers,
      wear: 1 - out.attacker.army.siegeGearIntegrity.trebuchets,
      aim: out.report.steps!.find((x) => x.key === "sally")!.n.aim,
      fellBack: out.report.steps!.find((x) => x.key === "sally")!.n.fellBack,
      riders: troops(d) - troops(out.defender),
    };
  };

  it("splits a breakthrough between engines, crews and archers by default", () => {
    const both = ordered();
    expect(both.archers).toBeGreaterThan(0);
    expect(both.crews).toBeGreaterThan(0);
    expect(both.wear).toBeGreaterThan(0);
    expect(ordered("both")).toEqual(both);
  });

  it("at the engines and crews, hits standing archers at half — they still shield the crews", () => {
    const both = ordered();
    const engines = ordered("engines");
    expect(Math.abs(engines.archers - both.archers * SORTIE.ARCHER_STEP)).toBeLessThanOrEqual(1);
    expect(engines.crews).toBeGreaterThan(both.crews);
    expect(engines.wear).toBeCloseTo(both.wear, 5);
    expect(engines.aim).toBe(Object.keys(SALLY_ORDERS).indexOf("engines"));
  });

  it("archers who fall back lose half as many, fight nobody, and leave the crews to it", () => {
    const stood = ordered("both");
    const fell = ordered("both", undefined, "fallback");
    expect(fell.fellBack).toBe(1);
    expect(Math.abs(fell.archers - stood.archers * SORTIE.ARCHER_STEP)).toBeLessThanOrEqual(1);
    expect(fell.crews).toBeGreaterThan(stood.crews);
    expect(fell.riders).toBeLessThan(stood.riders);
    // Even falling back from a sally at the engines and crews, some are caught.
    const clear = ordered("engines", undefined, "fallback");
    expect(clear.archers).toBeGreaterThan(0);
    expect(Math.abs(clear.archers - stood.archers * SORTIE.ARCHER_STEP ** 2)).toBeLessThanOrEqual(1);
    expect(clear.crews).toBeGreaterThan(ordered("engines").crews);
  });

  it("gives archers no escape from a sally aimed at them, or with nothing to cover them", () => {
    const hunted = ordered("archers", undefined, "fallback");
    expect(hunted).toMatchObject({ ...ordered("archers"), fellBack: 0 });
    // A castle attack with no siege train: no engine, no engineer, no cover.
    const bare = (o?: ArcherOrder) => {
      const a = besieger(200);
      a.army.archers.heavy = 400;
      a.army.siegeGear = emptySiegeGear();
      a.army.siegeEngineers = 0;
      a.army.mercenaries.engineers = 0;
      a.army.archerOrder = o;
      const out = resolveBattle(a, garrison(true), "siege", { rng: () => 0.5, battleId: "b", tick: 1 });
      const sally = out.report.steps!.find((x) => x.key === "sally")!;
      expect(sally.n.broke).toBe(1);
      return { archers: 400 - out.attacker.army.archers.heavy, fellBack: sally.n.fellBack };
    };
    expect(bare("fallback")).toEqual(bare());
    expect(bare("fallback").fellBack).toBe(0);
  });

  it("spares the engines and crews when ordered at the archers", () => {
    const archers = ordered("archers");
    expect(archers.archers).toBeGreaterThan(ordered().archers);
    expect(archers.crews).toBe(0);
    expect(archers.wear).toBe(0);
  });

  it("falls on whatever is left when the order names nothing on the field", () => {
    const noArchers = ordered("archers", (a) => { a.army.archers.heavy = 0; });
    expect(noArchers.crews).toBeGreaterThan(0);
    expect(noArchers.wear).toBeGreaterThan(0);
  });

  it("takes the three sally orders, and falls back to both", () => {
    const p = empire("p");
    expect(setSallyOrder(p, "archers").player.army.sallyOrder).toBe("archers");
    expect(setSallyOrder(p, "x").player.army.sallyOrder).toBe("both");
    expect(setArcherOrder(p, "fallback").player.army.archerOrder).toBe("fallback");
    expect(setArcherOrder(p, "x").player.army.archerOrder).toBe("stand");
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
    expect(setTrebuchetOrder(p, "wall,counter_engine,springalds,hoardings").player.army.trebuchetOrder![0]).toBe("wall");
    expect(setTrebuchetOrder(p, "sideways").player.army.trebuchetOrder).toEqual([...TREBUCHET_ORDER]);
    expect(setBombardOrder(p, "hoardings,springalds,wall,counter_engine").player.army.bombardOrder![0]).toBe("hoardings");
    expect(setBombardOrder(p, "").player.army.bombardOrder).toEqual([...BOMBARD_ORDER]);
    expect(setTownAim(p, "stores").player.army.townAim).toBe("stores");
    expect(setTownAim(p, "the keep").player.army.townAim).toBe("random");
    expect(setCatapultOrder(p, "troops").player.army.catapultOrder).toBe("troops");
    expect(setCatapultOrder(p, "").player.army.catapultOrder).toBe("duel");
    expect(setFirePotOrder(p, "rams,siege_towers").player.army.firePotOrder).toEqual(["rams", "siege_towers"]);
    expect(setFirePotOrder(p, "x").player.army.firePotOrder).toEqual([...FIRE_POT_ORDER]);
    expect(setFirePotsHeld(p, true).player.army.firePotsHeld).toBe(true);
    expect(setFirePotsHeld(p, false).player.army.firePotsHeld).toBe(false);
    expect(setParapetOrder(p, "rocks,forkpoles,fire_pots,boiling_oil").player.army.parapetOrder).toEqual(["rocks", "forkpoles", "fire_pots", "boiling_oil"]);
    expect(setParapetOrder(p, "x").player.army.parapetOrder).toEqual([...PARAPET_ORDER]);
    // Orders saved under the old three names still mean what they meant.
    const old = normalizePlayer({ ...p, army: { ...p.army, firePotOrder: "hold", parapetOrder: "ropes" } } as never);
    expect(old.army.firePotsHeld).toBe(true);
    expect(old.army.parapetOrder).toEqual(["rocks", "forkpoles", "fire_pots", "boiling_oil"]);
  });

  it("brings old records forward", () => {
    const p = empire("p");
    delete (p.army.siegeCounters as Partial<typeof p.army.siegeCounters>).springalds;
    (p.army as { siegeStance?: string }).siegeStance = "wall";
    delete (p.army.siegeCounters as Partial<typeof p.army.siegeCounters>).rocks;
    (p.army.siegeCounters as Record<string, number>).billhooks = 12;
    const n = normalizePlayer(p);
    expect(n.army.siegeCounters.rocks).toBe(0);
    expect("billhooks" in n.army.siegeCounters).toBe(false);
    expect(n.army.siegeCounters.springalds).toBe(0);
    expect(n.army.siegeCounterIntegrity.springalds).toBe(1);
    // The old "wall" stance is the wall at the head of both lists.
    expect("siegeStance" in n.army).toBe(false);
    expect(n.army.trebuchetOrder![0]).toBe("wall");
    expect(n.army.bombardOrder![0]).toBe("wall");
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

  it("scores Fork Poles and the stores by what they cost (1 point per 100 gold-equivalent)", () => {
    const p = base((x) => {
      x.army.siegeCounters = { ...emptySiegeCounters(), forkpoles: 10, fire_pots: 1000, boiling_oil: 15, rocks: 1000 };
    });
    // 10×800 + 1000×6000 + 15×2500 + 1000×200 gold-equivalent, × 0.01
    expect(part(p, "Battlements")).toBeCloseTo((10 * 800 + 1000 * 6000 + 15 * 2500 + 1000 * 200) * 0.01 * RACES[p.race].siege);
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
