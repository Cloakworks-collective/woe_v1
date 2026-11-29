import { describe, expect, it } from "vitest";
import { resolveBattle, type Player } from "./index";
import { newEmpire } from "./newEmpire";
import { seededRng } from "./rng";

/**
 * LINE_HOLD — an arm occupies only so many of the enemy, counted in men, and
 * the rest of the blow goes on down the order.
 *
 *   cavalry strike   cavalry (2 each) → footmen (1 each) → archers
 *   footmen strike   footmen (2 each) → cavalry (1 each) → archers
 */
const NO_HOLD = { cavalry: Infinity, footmen: Infinity, footmenVsCavalry: Infinity, cavalryVsFootmen: Infinity };

function army(id: string, foot: number, bow: number, horse: number): Player {
  const p = newEmpire({ id, name: id, race: "human", isBot: true });
  p.buildings = { ...p.buildings, muster_hall: 900, hearthstead: 700 };
  p.army.footmen = { light: 0, medium: 0, heavy: foot };
  p.army.archers = { light: 0, medium: 0, heavy: bow };
  p.army.cavalry = { light: 0, medium: 0, heavy: horse };
  p.army.stamina = 100;
  return p;
}

const fight = (a: Player, d: Player, mode: "raid" | "siege" | "revenge", lineHold?: typeof NO_HOLD) =>
  resolveBattle(a, d, mode, { rng: seededRng(3), battleId: "t", tick: 1, lineHold });

const lost = (before: Player, after: Player) => ({
  foot: before.army.footmen.heavy - after.army.footmen.heavy,
  bow: before.army.archers.heavy - after.army.archers.heavy,
  horse: before.army.cavalry.heavy - after.army.cavalry.heavy,
});

describe("holding the line", () => {
  it("changes nothing when neither side is outnumbered two to one", () => {
    const a = army("a", 300, 300, 300);
    const d = army("d", 250, 300, 350);
    expect(fight(a, d, "raid").defender.army).toEqual(fight(a, d, "raid", NO_HOLD).defender.army);
    expect(fight(a, d, "raid").attacker.army).toEqual(fight(a, d, "raid", NO_HOLD).attacker.army);
  });

  it("lets a charge ride round outnumbered horse into the footmen", () => {
    const a = army("a", 0, 0, 800);
    const d = army("d", 600, 0, 100); // 100 horse hold 200 of the 800
    const held = lost(d, fight(a, d, "raid").defender);
    const sponge = lost(d, fight(a, d, "raid", NO_HOLD).defender);
    expect(sponge.foot).toBe(0); // the old rule: every blow into the horse
    expect(held.foot).toBeGreaterThan(0);
    expect(held.horse).toBeLessThan(sponge.horse);
  });

  it("lets riders past the footmen too, one rider a footman, onto the archers", () => {
    const a = army("a", 0, 0, 800);
    // 100 horse hold 200, 100 footmen hold 100 — 500 riders reach the bows.
    const thin = lost(army("d", 100, 500, 100), fight(a, army("d", 100, 500, 100), "raid").defender);
    expect(thin.bow).toBeGreaterThan(0);
    // 600 footmen hold every rider the horse could not: the bows are untouched.
    const thick = lost(army("d", 600, 500, 100), fight(a, army("d", 600, 500, 100), "raid").defender);
    expect(thick.bow).toBe(0);
    expect(thick.foot).toBeGreaterThan(0);
  });

  it("sends footmen who get past the line at the cavalry, one a horseman, then the archers", () => {
    const a = army("a", 2400, 0, 0); // no archers, so only the line can reach theirs
    // 300 foot hold 600 and 1800 horse the other 1800 — the bows are untouched.
    const covered = lost(army("d", 300, 900, 1800), fight(a, army("d", 300, 900, 1800), "raid").defender);
    expect(covered.horse).toBeGreaterThan(0);
    expect(covered.bow).toBe(0);
    // 300 horse hold only 300: 1500 footmen walk on into the bows.
    const thin = lost(army("d", 300, 1500, 300), fight(a, army("d", 300, 1500, 300), "raid").defender);
    expect(thin.horse).toBeGreaterThan(0);
    expect(thin.bow).toBeGreaterThan(0);
  });

  it("applies to castle attacks and revenge as well as raids", () => {
    const a = army("a", 0, 0, 800);
    const d = army("d", 600, 0, 100);
    for (const mode of ["siege", "revenge"] as const) {
      const held = lost(d, fight(a, d, mode).defender);
      const sponge = lost(d, fight(a, d, mode, NO_HOLD).defender);
      expect(held.foot).toBeGreaterThan(sponge.foot);
      expect(held.horse).toBeLessThan(sponge.horse);
    }
  });
});
