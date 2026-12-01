import { describe, expect, it } from "vitest";
import { COVERT_LOG_DAYS, SCOUT_OPS, SPY_OPS, SPY_TURNS, TURNS_PER_DAY } from "../constants";
import { covertHistory, recordCovert, runCovertOp } from "./espionageOps";
import { newEmpire } from "./newEmpire";
import { seededRng } from "./rng";
import type { Player } from "./types";

/** A ruler with both houses built and agents of both kinds to send. */
function ruler(): Player {
  const p = newEmpire({ id: "a", name: "Sender", race: "human" });
  p.buildings.shadow_guild = 10;
  p.buildings.rangers_lodge = 10;
  p.army.spies = 200;
  p.army.scouts = 200;
  p.spyTurnsAvailable = SPY_TURNS.CAP;
  return p;
}

const target = (): Player => newEmpire({ id: "v", name: "Victim", race: "human" });

describe("the report log", () => {
  const rec = (tick: number) => ({
    id: `r${tick}`, tick, arm: "scout" as const, opId: "survey_gold", opName: "Survey Gold",
    targetId: "v", targetName: "Victim", sent: 5, intercepted: 0, exposed: false,
    detail: "gold 1,000", turnsSpent: 1,
  });

  it("keeps reports for three days", () => {
    expect(COVERT_LOG_DAYS).toBe(3);
  });

  it("files newest first and drops anything past the window", () => {
    const p = ruler();
    const now = 10 * TURNS_PER_DAY;
    recordCovert(p, rec(now - COVERT_LOG_DAYS * TURNS_PER_DAY - 1), now); // one tick too old
    recordCovert(p, rec(now - TURNS_PER_DAY), now);
    recordCovert(p, rec(now), now);
    expect(p.covertLog!.map((r) => r.tick)).toEqual([now, now - TURNS_PER_DAY]);
  });

  it("ages out on reading too, so a log nobody writes to still expires", () => {
    const p = ruler();
    recordCovert(p, rec(100), 100);
    expect(covertHistory(p, 100)).toHaveLength(1);
    expect(covertHistory(p, 100 + COVERT_LOG_DAYS * TURNS_PER_DAY + 1)).toHaveLength(0);
  });

  it("keeps a report as it was told; the world moving on does not change it", () => {
    const p = ruler();
    recordCovert(p, { ...rec(50), detail: "Victim: 1,000 gold" }, 50);
    expect(p.covertLog![0].detail).toBe("Victim: 1,000 gold");
  });
});

describe("one door for both arms", () => {
  it("there are ten missions for each arm, one per level of its house", () => {
    expect(SCOUT_OPS.map((o) => o.level)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(SPY_OPS.map((o) => o.level)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it("the house unlocks a mission, level for level; research does not", () => {
    for (const [house, ops] of [["shadow_guild", SPY_OPS], ["rangers_lodge", SCOUT_OPS]] as const) {
      for (const op of ops) {
        const p = ruler();
        p.research.levels.tradecraft = 5;
        p.research.levels.pathfinding = 5;
        p.buildings[house] = op.level - 1;
        expect(() => runCovertOp(p, target(), op.id, 5, 1000, seededRng(4)), op.id).toThrow(new RegExp(`level ${op.level}`));
        p.buildings[house] = op.level;
        expect(() => runCovertOp(p, target(), op.id, 5, 1000, seededRng(4)), op.id).not.toThrow();
      }
    }
  });

  it("refuses an order for agents, or turns, the ruler does not have", () => {
    const p = ruler();
    expect(() => runCovertOp(p, target(), "torch_stores", 201, 1000, seededRng(1))).toThrow(/Not enough spies/);
    expect(() => runCovertOp(p, target(), "map_army", 201, 1000, seededRng(1))).toThrow(/Not enough scouts/);
    expect(() => runCovertOp(p, target(), "torch_stores", 0, 1000, seededRng(1))).toThrow(/at least one/);
    expect(() => runCovertOp(p, target(), "torch_stores", 10, 1000, seededRng(1), false, SPY_TURNS.CAP + 1)).toThrow(/spy turns/);
    expect(() => runCovertOp(p, target(), "torch_stores", 10, 1000, seededRng(1), false, NaN)).toThrow(/number/);
  });

  it("both arms spend from the one pool of spy turns", () => {
    const scouted = runCovertOp(ruler(), target(), "map_army", 10, 1000, seededRng(2), false, 20);
    const spied = runCovertOp(scouted.attacker, target(), "torch_stores", 10, 1000, seededRng(2), false, 20);
    expect(scouted.turnsSpent).toBeGreaterThan(0);
    expect(spied.attacker.spyTurnsAvailable).toBe(SPY_TURNS.CAP - scouted.turnsSpent - spied.turnsSpent);
  });

  it("leaves the players it was handed untouched", () => {
    const a = ruler();
    const d = target();
    d.resources.food = 500_000;
    const before = [structuredClone(a), structuredClone(d)];
    runCovertOp(a, d, "torch_stores", 100, 1000, seededRng(3), false, 100);
    expect([a, d]).toEqual(before);
  });
});
