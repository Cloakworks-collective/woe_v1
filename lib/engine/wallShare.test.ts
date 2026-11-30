import { describe, expect, it } from "vitest";
import { YIELD } from "../constants";
import { resolveBattle, type Player } from "./index";
import { newEmpire } from "./newEmpire";
import { seededRng } from "./rng";

/**
 * YIELD.WALL_SHARE — how much of the wall counts when a garrison weighs
 * whether to fight. The wall protects in full in any fight that happens; it
 * must not, by itself, make a beaten garrison stand and lose regulars.
 */
function army(id: string, footmen: number, walls = 0): Player {
  const p = newEmpire({ id, name: id, race: "human", isBot: true });
  p.buildings = { ...p.buildings, muster_hall: 900, hearthstead: 700, walls };
  p.wallIntegrity = 1;
  p.army.footmen = { light: 0, medium: 0, heavy: footmen };
  p.army.stamina = 100;
  return p;
}

const siege = (a: Player, d: Player, yieldWallShare?: number) =>
  resolveBattle(a, d, "siege", { rng: seededRng(4), battleId: "y", tick: 1, yieldWallShare }).report;

describe("the wall's share of a surrender", () => {
  // 1.74x the garrison: past WORTH_ADVANTAGE in the open and behind a wall
  // counted at half, short of it behind a wall counted in full.
  const a = army("a", 870);
  const d = army("d", 500, 7);

  it("is a fraction, so stone alone does not keep a beaten garrison fighting", () => {
    expect(YIELD.WALL_SHARE).toBeLessThan(1);
    expect(siege(a, d).yielded).toBe(true);
    expect(siege(a, d).defenderLosses.footmen).toBe(0);
  });

  it("counted in full, the same garrison stands and bleeds", () => {
    const report = siege(a, d, 1);
    expect(report.yielded).toBeFalsy();
    expect(report.defenderLosses.footmen).toBeGreaterThan(0);
  });

  it("leaves the wall's protection whole in a fight that does happen", () => {
    // Evenly matched, so both fight whatever the share: the dead are the same.
    const even = army("e", 500);
    expect(siege(even, d, 0).defenderLosses).toEqual(siege(even, d, 1).defenderLosses);
  });
});
