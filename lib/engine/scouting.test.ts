import { describe, expect, it } from "vitest";
import { SCOUT_OPS, SCOUTING, covertOp } from "../constants";
import { runCovertOp } from "./espionageOps";
import { newEmpire } from "./newEmpire";
import { seededRng } from "./rng";
import { scoutMinimumTurns, scoutsNeeded, scoutWatch } from "./scouting";
import { totalPopulation, type Player } from "./types";

// seededRng's FIRST value barely moves between neighbouring small seeds, and
// the first value is the swing, so the loops below spread their seeds out.

/** A ruler with scouts and turns to spare, and nothing else to help. */
const ranger = (lodge = 10, pathfinding = 0): Player => {
  const p = newEmpire({ id: "r", name: "Ranger", race: "human" });
  p.buildings.rangers_lodge = lodge;
  p.research.levels.pathfinding = pathfinding;
  p.army.scouts = 500;
  p.spyTurnsAvailable = 200;
  return p;
};

/** A target of exactly `people`, unwatched: no scouts, no Lodge, no research. */
const realm = (people: number): Player => {
  const p = newEmpire({ id: "t", name: "Target", race: "human" });
  p.buildings.rangers_lodge = 0;
  p.army.scouts = 0;
  p.research.levels.pathfinding = 0;
  p.idlePeasants = 0;
  p.idlePeasants = people - totalPopulation(p);
  p.army.siegeGear.trebuchets = 10;
  return p;
};

/** A scout with no Lodge relief, so the published table can be checked. Good
 *  for the arithmetic only: without a Lodge no mission can be ordered. */
const plain = () => ranger(0);
const op = (id: string) => covertOp(id)!;

describe("scouts needed: the size of the realm, flattening as it grows", () => {
  it("matches the published table for an unwatched realm", () => {
    const table: [number, number][] = [[100, 2], [500, 7], [1500, 13], [3000, 17], [5000, 20], [10000, 22]];
    for (const [people, scouts] of table) {
      expect(scoutsNeeded(realm(people), plain()), `${people} people`).toBe(scouts);
    }
  });

  it("never passes the ceiling, however large the realm", () => {
    expect(scoutsNeeded(realm(5_000_000), plain())).toBe(SCOUTING.SCOUTS_AT_MOST);
  });

  it("the first thousand people cost more scouts than the next nine thousand", () => {
    const at = (n: number) => scoutsNeeded(realm(n), plain());
    expect(at(1000) - at(100)).toBeGreaterThan(0);
    expect(at(1100) - at(100)).toBeGreaterThanOrEqual(at(10_000) - at(3000));
  });

  it("your own Lodge cuts the need, level by level to the tenth", () => {
    const t = realm(3000);
    expect(scoutsNeeded(t, ranger(5))).toBe(14); // 16.67 × 0.8
    expect(scoutsNeeded(t, ranger(10))).toBe(10); // 16.67 × 0.6
  });
});

describe("their watch: scouts, Lodge and Pathfinding, from 1 to 2", () => {
  it("is 1 for a realm that keeps none of them", () => {
    expect(scoutWatch(realm(3000))).toBe(1);
  });

  it("adds a quarter for fifty scouts, for Lodge 10, and for Pathfinding 5", () => {
    const scouts = realm(3000); scouts.army.scouts = 50;
    const lodge = realm(3000); lodge.buildings.rangers_lodge = 10;
    const books = realm(3000); books.research.levels.pathfinding = 5;
    for (const t of [scouts, lodge, books]) expect(scoutWatch(t)).toBeCloseTo(1.25, 6);
  });

  it("hired scouts watch as well as raised ones", () => {
    const t = realm(3000); t.army.mercenaries.scouts = 50;
    expect(scoutWatch(t)).toBeCloseTo(1.25, 6);
  });

  it("approaches 2 and never reaches it", () => {
    const t = realm(3000);
    t.army.scouts = 100_000; t.buildings.rangers_lodge = 10; t.research.levels.pathfinding = 5;
    expect(scoutWatch(t)).toBeGreaterThan(1.99);
    expect(scoutWatch(t)).toBeLessThan(2);
  });

  it("a watched realm takes more scouts to read", () => {
    // Hired scouts, so the head-count of the realm itself stays at 3,000.
    const t = realm(3000); t.army.mercenaries.scouts = 50; t.buildings.rangers_lodge = 10;
    expect(scoutsNeeded(t, plain())).toBe(25); // 16.67 × 1.5
  });
});

describe("turns: difficulty sets the price of each scout", () => {
  it("is a quarter turn per scout per step of difficulty", () => {
    const turns = SCOUT_OPS.map((o) => scoutMinimumTurns(o, 17, plain()));
    //                    1  2  3   4   5   6   7   8   9   10
    expect(turns).toEqual([5, 9, 13, 17, 22, 26, 30, 34, 39, 43]);
  });

  it("your Pathfinding cuts the turns, not the scouts", () => {
    const learned = ranger(0, 5);
    expect(scoutMinimumTurns(op("map_orders"), 20, learned)).toBe(30); // 20 × 2.5 × 0.6
    expect(scoutsNeeded(realm(3000), learned)).toBe(scoutsNeeded(realm(3000), plain()));
  });

  it("the ten missions climb the Lodge one level at a time", () => {
    expect(SCOUT_OPS.map((o) => o.level)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    for (const o of SCOUT_OPS) expect(o.level, o.id).toBe(o.level);
    expect(SCOUT_OPS[0].id).toBe("survey_resources");
    expect(SCOUT_OPS[9].id).toBe("map_orders");
    // The town is easier to read than the army.
    const at = (id: string) => op(id).level;
    expect(at("map_buildings")).toBeLessThan(at("map_army"));
    expect(at("map_population")).toBeLessThan(at("map_army"));
  });

  it("a mission above your Lodge cannot be ordered", () => {
    expect(() => runCovertOp(ranger(9), realm(3000), "map_orders", 20, 1000, seededRng(1), false, 60)).toThrow(/level 10/);
  });
});

describe("the scouts refuse to ride for too few turns", () => {
  const send = (turns: number, scouts = 20) =>
    runCovertOp(ranger(), realm(3000), "survey_gold", scouts, 1000, seededRng(3), false, turns);

  it("names the least they will ride for, and files no report", () => {
    const r = send(4); // 20 scouts at difficulty 2 want 10
    expect(r.outcome).toBe("refused");
    expect(r.facts).toBeUndefined();
    expect(r.story).toMatch(/\b10 turns\b/);
    expect(r.story).toMatch(/least/);
  });

  it("costs five turns or half the offer, whichever is more", () => {
    expect(send(4).turnsSpent).toBe(5);
    expect(runCovertOp(ranger(), realm(3000), "map_orders", 40, 1000, seededRng(3), false, 60).turnsSpent).toBe(30);
  });

  it("never takes more than is held", () => {
    const poor = ranger(); poor.spyTurnsAvailable = 3;
    const r = runCovertOp(poor, realm(3000), "survey_gold", 20, 1000, seededRng(3), false, 3);
    expect(r.turnsSpent).toBe(3);
    expect(r.attacker.spyTurnsAvailable).toBe(0);
  });

  it("turns you do not hold are an error, and cost nothing", () => {
    const poor = ranger(); poor.spyTurnsAvailable = 8;
    expect(() => runCovertOp(poor, realm(3000), "survey_gold", 20, 1000, seededRng(3), false, 10)).toThrow(/spy turns/);
  });
});

describe("reliability: the share of the need you sent", () => {
  const target = () => realm(3000); // 17 scouts, or 10 for a Lodge of ten
  const run = (scouts: number, turns: number, seed = 1) =>
    runCovertOp(ranger(), target(), "survey_gold", scouts, 1000, seededRng(seed * 7919 + 13), false, turns);

  it("enough scouts to cover the swing are always fully reliable", () => {
    for (let seed = 1; seed <= 40; seed++) expect(run(11, 6, seed).reliability, `seed ${seed}`).toBe(1);
  });

  it("is never above 100%, and moves no more than the swing", () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 40; seed++) {
      const r = run(8, 4, seed); // 8 ÷ 10
      expect(r.reliability!).toBeGreaterThanOrEqual(0.8 - SCOUTING.SWING - 1e-9);
      expect(r.reliability!).toBeLessThanOrEqual(0.8 + SCOUTING.SWING + 1e-9);
      seen.add(r.reliability!);
    }
    expect(seen.size).toBeGreaterThan(10);
  });

  it("below 60% the mission fails, at the price of a refusal", () => {
    const r = run(3, 2); // 3 ÷ 10
    expect(r.outcome).toBe("failed");
    expect(r.facts).toBeUndefined();
    expect(r.reliability).toBeUndefined();
    expect(r.turnsSpent).toBe(5);
    expect(r.story).toMatch(/Target/);
    // On the line itself the swing decides.
    const outcomes = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) outcomes.add(run(6, 3, seed).outcome!);
    expect([...outcomes].sort()).toEqual(["failed", "report"]);
  });

  it("a report costs every turn given, up to double the minimum", () => {
    expect(run(11, 6).turnsSpent).toBe(6);
    expect(run(11, 9).turnsSpent).toBe(9);
    expect(run(11, 100).turnsSpent).toBe(12); // turns past double are not taken
  });

  it("double turns stand in for two fifths of the scouts", () => {
    const t = target();
    expect(scoutsNeeded(t, plain(), 1)).toBe(10); // 16.67 × 0.6
    expect(scoutsNeeded(t, plain(), 0.5)).toBe(14); // 16.67 × 0.8
    expect(scoutsNeeded(t, plain(), 5)).toBe(scoutsNeeded(t, plain(), 1));
    // Seven scouts of the ten: a poor report on the minimum, certain on double.
    for (let seed = 1; seed <= 20; seed++) {
      expect(run(7, 4, seed).reliability!).toBeLessThan(0.76);
      expect(run(7, 8, seed).reliability).toBe(1);
    }
  });

  it("nobody is caught and the target is not touched", () => {
    const t = target(); t.army.scouts = 400;
    const r = runCovertOp(ranger(), t, "map_army", 60, 1000, seededRng(2), false, 120);
    expect(r.intercepted).toBe(0);
    expect(r.exposed).toBe(false);
    expect(r.suffered).toBeUndefined();
    expect(r.defender).toEqual(t);
  });
});

describe("every line of a report carries its own margin", () => {
  /** Always on double turns with a Lodge of ten: a realm of 3,000 needs 6
   *  scouts and a vast one 9. */
  const read = (id: string, scouts: number, seed: number, shape?: (t: Player) => void, people = 3000) => {
    const t = realm(people);
    shape?.(t);
    return runCovertOp(ranger(), t, id, scouts, 1000, seededRng(seed * 7919 + 13), false, 200);
  };
  const number = (text: string) => Number(text.replace(/[^\d.]/g, ""));

  it("a fully reliable report is exact and prints no margin", () => {
    const r = read("map_siege", 40, 4);
    expect(r.reliability).toBe(1);
    const trebs = r.facts!.find((f) => f.label === "Trebuchets")!;
    expect(trebs.value).toBe("10");
    expect(r.facts!.every((f) => f.margin === undefined)).toBe(true);
  });

  it("a number is off by no more than the margin printed beside it", () => {
    let moved = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const r = read("survey_gold", 5, seed, (t) => { t.gold = 1_000_000; t.bankedGold = 0; });
      if (r.outcome !== "report") continue;
      const off = 1 - r.reliability!;
      const held = r.facts!.find((f) => f.label === "Gold held")!;
      expect(held.margin).toBe(`±${Math.round(off * 100)}%`);
      expect(Math.abs(number(held.value) - 1_000_000)).toBeLessThanOrEqual(1_000_000 * off + 1);
      if (number(held.value) !== 1_000_000) moved++;
    }
    expect(moved).toBeGreaterThan(20);
  });

  it("ten trebuchets at about 90% read as nine, ten or eleven", () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 200; seed++) {
      const r = read("map_siege", 8, seed, undefined, 1_000_000); // 8 of the 9 a vast realm needs
      if (r.outcome !== "report" || Math.abs(r.reliability! - 0.9) > 0.03) continue;
      seen.add(r.facts!.find((f) => f.label === "Trebuchets")!.value);
    }
    expect([...seen].sort()).toEqual(["10", "11", "9"]);
  });

  it("a level is right about as often as the report is reliable, and wrong by one", () => {
    let right = 0, total = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const r = read("map_research", 5, seed, (t) => { t.research.levels.siegecraft = 3; });
      if (r.outcome !== "report") continue;
      const f = r.facts!.find((x) => x.label === "Siegecraft")!;
      expect(f.margin).toBe(`${Math.round(r.reliability! * 100)}% sure`);
      expect(["Level 2", "Level 3", "Level 4"]).toContain(f.value);
      total++;
      if (f.value === "Level 3") right++;
    }
    expect(total).toBeGreaterThan(100);
    expect(right / total).toBeGreaterThan(0.7); // reliability runs 78% to 88%
    expect(right / total).toBeLessThan(0.95);
  });

  it("a wrong order is another real order; a wrong list has two neighbours swapped", () => {
    const aims = new Set<string>(), lists = new Set<string>();
    for (let seed = 1; seed <= 300; seed++) {
      const r = read("map_orders", 5, seed);
      if (r.outcome !== "report") continue;
      aims.add(r.facts!.find((f) => f.label === "Tower Catapults")!.value);
      lists.add(r.facts!.find((f) => f.label === "Trebuchets, castle attack")!.value);
    }
    expect([...aims].sort()).toEqual(["Duel", "Hold the wall", "Protect the troops"]);
    const truth = "Tower Catapults → Springalds → Hoardings → The wall";
    expect(lists.has(truth)).toBe(true);
    expect(lists.size).toBe(4); // the truth and its three neighbour swaps
    for (const l of lists) expect(l.split(" → ").sort()).toEqual(truth.split(" → ").sort());
  });

  it("Map Army reports the line by tier, and its stamina", () => {
    const r = read("map_army", 40, 3, (t) => { t.army.footmen = { light: 30, medium: 20, heavy: 10 }; t.army.stamina = 64; });
    const fact = (label: string) => r.facts!.find((f) => f.label === label)!;
    expect(fact("Footmen").value).toBe("60");
    expect(fact("Footmen").note).toBe("30 light · 20 medium · 10 heavy");
    expect(fact("Stamina").value).toBe("64 / 100");
  });

  it("Map Standing Orders reports all eleven, four for attack and seven for defence", () => {
    const r = read("map_orders", 40, 2, (t) => { t.army.sortieEnabled = true; t.army.townAim = "stores"; t.army.firePotsHeld = true; });
    const of = (g: string) => r.facts!.filter((f) => f.group === g);
    expect(of("When they attack")).toHaveLength(4);
    expect(of("When they are attacked")).toHaveLength(7);
    expect(r.facts!.find((f) => f.label === "Scouts' watch")!.value).toBe("Balanced");
    const value = (label: string) => r.facts!.find((f) => f.label === label)!.value;
    expect(value("Sally")).toBe("They ride out");
    expect(value("Aim in the town")).toBe("Storehouses");
    expect(value("Fire Pots")).toBe("Held back");
  });

  it("every mission files a telling, one of three, naming the target", () => {
    for (const o of SCOUT_OPS) {
      const tellings = new Set<string>();
      for (let seed = 1; seed <= 40; seed++) {
        const r = read(o.id, 40, seed);
        expect(r.outcome, o.id).toBe("report");
        expect(r.facts!.length, o.id).toBeGreaterThan(0);
        expect(r.story, o.id).toMatch(/Target|we|We/);
        tellings.add(r.story!);
      }
      expect(tellings.size, o.id).toBe(3);
    }
  });
});
