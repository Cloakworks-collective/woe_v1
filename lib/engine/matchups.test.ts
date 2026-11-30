import { describe, expect, it } from "vitest";
import { DAMAGE_TAKEN, HEARTHSWORN, MATCHUP, PEACE_MERCY } from "../constants";
import { aimDamage, applyToArm, buildSide, deathCost, spreadDamage, type Lethality, type Side } from "./combat/model";
import { resolveBattle, type Player } from "./index";
import { newEmpire } from "./newEmpire";

/**
 * MATCHUP — what one arm's blow is worth against another — and PEACE_MERCY,
 * which makes everyone dearer to kill outside a declared war.
 *
 * The battles here are fought AT WAR (no mercy factor) and with the luck pinned
 * to its middle, so that two battles differ by the matchup and nothing else:
 * a seeded roll is drawn differently in a raid and a castle attack.
 */
function army(id: string, foot: number, bow: number, horse: number, walls = 0): Player {
  const p = newEmpire({ id, name: id, race: "human", isBot: true });
  p.buildings = { ...p.buildings, muster_hall: 90000, hearthstead: 70000, walls };
  p.wallIntegrity = 1;
  p.army.footmen = { light: 0, medium: 0, heavy: foot };
  p.army.archers = { light: 0, medium: 0, heavy: bow };
  p.army.cavalry = { light: 0, medium: 0, heavy: horse };
  p.army.stamina = 100;
  return p;
}

const lost = (before: Player, after: Player) => ({
  foot: before.army.footmen.heavy - after.army.footmen.heavy,
  bow: before.army.archers.heavy - after.army.archers.heavy,
  horse: before.army.cavalry.heavy - after.army.cavalry.heavy,
});

const fight = (a: Player, d: Player, mode: "raid" | "siege" | "revenge", warBonus = true) =>
  resolveBattle(a, d, mode, { rng: () => 0.5, battleId: "m", tick: 1, warBonus });

/** Within a couple of men of `ratio` — deaths are counted in whole heads. */
const expectRatio = (more: number, fewer: number, ratio: number) => {
  expect(fewer).toBeGreaterThan(20);
  expect(more / fewer).toBeGreaterThan(ratio - 0.06);
  expect(more / fewer).toBeLessThan(ratio + 0.06);
};

describe("the helpers that carry a matchup", () => {
  const side = (): Side =>
    buildSide(army("s", 1000, 1000, 1000), { home: true, wallEdge: 0, war: true, engineersPresent: false });
  const dead = (s: Side, arm: string) => 1000 - s.groups.find((g) => g.arm === arm)!.count;
  const twiceVsFoot: Lethality = (t) => (t === "footman" ? 2 : 1);

  it("multiplies only the part of a volley that lands on that arm", () => {
    const plain = side();
    const keen = side();
    spreadDamage(plain, 60_000);
    spreadDamage(keen, 60_000, twiceVsFoot);
    // Whole men: twice the damage is twice the dead, give or take one.
    expect(Math.abs(dead(keen, "footman") - dead(plain, "footman") * 2)).toBeLessThanOrEqual(1);
    expect(dead(keen, "archer")).toBe(dead(plain, "archer"));
    expect(dead(keen, "cavalry")).toBe(dead(plain, "cavalry"));
  });

  it("charges an aimed blow at par for what a keener edge killed", () => {
    // A blow that would kill 100 footmen kills 200 at ×2 — and is then spent:
    // nothing is left to carry on to the next arm.
    const s = side();
    const g = s.groups.find((x) => x.arm === "footman")!;
    const hundred = ((100 * g.health) / DAMAGE_TAKEN.footman) * HEARTHSWORN.RESOLVE;
    expect(aimDamage(s, hundred, ["footman", "cavalry"], twiceVsFoot)).toBeCloseTo(0);
    expect(dead(s, "footman")).toBe(200);
    expect(dead(s, "cavalry")).toBe(0);
  });
});

describe("matchups in a battle", () => {
  it("archers are deadlier to footmen than to cavalry, and to cavalry than to archers", () => {
    // 20,000 bows loose at 10,000 of each arm: the volley is spread evenly by
    // heads, so the dead differ only by health, dodge — and the matchup.
    const a = army("a", 0, 20_000, 0);
    const d = army("d", 10_000, 10_000, 10_000);
    const side = (p: Player) => buildSide(p, { home: true, wallEdge: 0, war: true, engineersPresent: false });
    const cost = (arm: "footman" | "archer" | "cavalry") => {
      const g = side(d).groups.find((x) => x.arm === arm)!;
      return g.health / DAMAGE_TAKEN[arm];
    };
    const l = lost(d, fight(a, d, "raid").defender);
    // deaths × cost-per-head = damage landed; compare against the bows' share.
    expectRatio(l.foot * cost("footman"), l.bow * cost("archer"), 1 + MATCHUP.ARCHERS_VS_FOOTMEN);
    expectRatio(l.horse * cost("cavalry"), l.bow * cost("archer"), 1 + MATCHUP.ARCHERS_VS_CAVALRY);
  });

  it("a garrison's archers shoot harder from a standing wall, and not from rubble", () => {
    const a = army("a", 30_000, 0, 0);
    const stone = army("d", 0, 20_000, 0, 5);
    const rubble = army("d", 0, 20_000, 0, 5);
    rubble.wallIntegrity = 0;
    // Only the garrison's volley can touch the attacker's footmen here.
    const atStone = lost(a, fight(a, stone, "siege").attacker).foot;
    const atRubble = lost(a, fight(a, rubble, "siege").attacker).foot;
    expectRatio(
      atStone,
      atRubble,
      (1 + MATCHUP.ARCHERS_ON_WALL + MATCHUP.ARCHERS_VS_FOOTMEN) / (1 + MATCHUP.ARCHERS_VS_FOOTMEN),
    );
  });

  it("cavalry ride down footmen harder in a raid than at a castle", () => {
    const a = army("a", 0, 0, 20_000);
    const d = army("d", 30_000, 0, 0); // no wall: only the mode differs
    const inOpen = lost(d, fight(a, d, "raid").defender).foot;
    const atCastle = lost(d, fight(a, d, "siege").defender).foot;
    expectRatio(inOpen, atCastle, 1 + MATCHUP.CAVALRY_VS_FOOTMEN_IN_OPEN);
  });

  it("footmen bring down cavalry harder at a castle, and in a revenge, than in a raid", () => {
    const a = army("a", 30_000, 0, 0);
    const d = army("d", 0, 0, 20_000);
    const inOpen = lost(d, fight(a, d, "raid").defender).horse;
    expectRatio(lost(d, fight(a, d, "siege").defender).horse, inOpen, 1 + MATCHUP.FOOTMEN_VS_CAVALRY_AT_WALLS);
    // Revenge adds bloodlust to the avenger's blow as well, so only the floor.
    expect(lost(d, fight(a, d, "revenge").defender).horse).toBeGreaterThan(inOpen);
  });

  it("whoever reaches the archers kills more of them", () => {
    // Nothing stands in front of the bows, so the whole blow lands on them.
    const d = army("d", 0, 30_000, 0);
    const side = (p: Player) => buildSide(p, { home: false, wallEdge: 0, war: true, engineersPresent: false });
    const perMan = (p: Player, arm: "footman" | "cavalry") => side(p).groups.find((g) => g.arm === arm)!.power;
    const foot = army("a", 15_000, 0, 0);
    const horse = army("a", 0, 0, 15_000);
    const byFoot = lost(d, fight(foot, d, "raid").defender).bow;
    const byHorse = lost(d, fight(horse, d, "raid").defender).bow;
    // Equal heads, so the dead differ by each arm's power — and by what it is
    // worth once among the bows: 1.3 for horse, 1.2 for foot.
    expectRatio(
      byHorse,
      byFoot,
      (perMan(horse, "cavalry") * (1 + MATCHUP.CAVALRY_VS_ARCHERS)) /
        (perMan(foot, "footman") * (1 + MATCHUP.FOOTMEN_VS_ARCHERS)),
    );
  });
});

describe("mercy in peace", () => {
  it("makes everyone dearer to kill outside a declared war, and no dearer in one", () => {
    expect(deathCost(true)).toBe(1);
    expect(deathCost(false)).toBeCloseTo(1 / (1 - PEACE_MERCY.FEWER_DEATHS));
  });

  it("kills fewer of the same blow", () => {
    const blow = 100_000;
    const dead = (war: boolean) => {
      const s = buildSide(army("p", 2000, 0, 0), { home: true, wallEdge: 0, war, engineersPresent: false });
      applyToArm(s, "footman", blow);
      return 2000 - s.groups[0]!.count;
    };
    expectRatio(dead(false), dead(true), 1 - PEACE_MERCY.FEWER_DEATHS);
  });

  it("so a war kills well over twice what peace does", () => {
    const a = army("a", 10_000, 10_000, 10_000);
    const d = army("d", 10_000, 10_000, 10_000);
    const dead = (war: boolean) => {
      const l = lost(d, fight(a, d, "raid", war).defender);
      return l.foot + l.bow + l.horse;
    };
    // ×2 damage in war, and 20% fewer dead of it in peace: about ×2.5.
    expect(dead(true) / dead(false)).toBeGreaterThan(2.2);
  });
});
