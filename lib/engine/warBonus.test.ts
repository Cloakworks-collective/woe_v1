import { describe, expect, it } from "vitest";
import { resolveBattle, type Player } from "./index";
import { newEmpire } from "./newEmpire";
import { seededRng } from "./rng";

/**
 * A clan war makes everyone HIT harder. It must not make anyone harder to
 * kill: when the bonus sat in the defence pool as well, damage and health
 * doubled together and a war killed no more than peace did.
 */
function army(id: string): Player {
  const p = newEmpire({ id, name: id, race: "human", isBot: true });
  p.buildings = { ...p.buildings, muster_hall: 900, hearthstead: 700 };
  p.army.footmen = { light: 0, medium: 0, heavy: 300 };
  p.army.archers = { light: 0, medium: 0, heavy: 300 };
  p.army.cavalry = { light: 0, medium: 0, heavy: 300 };
  p.army.stamina = 100;
  return p;
}

const dead = (before: Player, after: Player) =>
  (["footmen", "archers", "cavalry"] as const).reduce(
    (n, k) => n + before.army[k].heavy - after.army[k].heavy,
    0,
  );

describe("the clan war damage bonus", () => {
  it.each(["raid", "siege", "revenge"] as const)("kills more on both sides in a %s", (mode) => {
    const a = army("a");
    const d = army("d");
    const fight = (warBonus: boolean) =>
      resolveBattle(a, d, mode, { rng: seededRng(5), battleId: "w", tick: 1, warBonus });
    const peace = fight(false);
    const war = fight(true);
    // +100% damage against unchanged health: about twice the dead.
    expect(dead(d, war.defender)).toBeGreaterThan(dead(d, peace.defender) * 1.5);
    expect(dead(a, war.attacker)).toBeGreaterThan(dead(a, peace.attacker) * 1.5);
  });
});
