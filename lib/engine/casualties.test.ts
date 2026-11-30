import { describe, expect, it } from "vitest";
import { CASUALTY_SPLIT, DAMAGE_TAKEN, HEARTHSWORN } from "../constants";
import { applyToArm, buildSide, killEngineers, splitRank, type Side } from "./combat/model";
import { newEmpire } from "./newEmpire";
import type { Player } from "./types";

/**
 * THE CASUALTY RULE.
 *
 *   BY RANK      everyone in a rank dies before the next rank is touched.
 *   IN A RANK    where the hired and your own stand together, the hired take
 *                MERC_SHARE of what lands; either kind alone takes all of it.
 *   HEARTHSWORN  one of your own takes RESOLVE times the killing a sellsword
 *                of the same arm and rank does.
 */
const SHARE = CASUALTY_SPLIT.MERC_SHARE;
const RESOLVE = HEARTHSWORN.RESOLVE;

type Ranks = { light?: number; medium?: number; heavy?: number };

function footmen(regular: Ranks, hired: Ranks): { side: Side; player: Player } {
  const player = newEmpire({ id: "p", name: "p", race: "human", isBot: true });
  player.army.footmen = { light: 0, medium: 0, heavy: 0, ...regular };
  player.army.mercenaries.footmen = { light: 0, medium: 0, heavy: 0, ...hired };
  // Built AT WAR so one head costs exactly its health over the dodge: PEACE_MERCY
  // makes everyone dearer to kill, and has its own tests in matchups.test.ts.
  return { player, side: buildSide(player, { home: true, wallEdge: 0, war: true, engineersPresent: false }) };
}

const standing = (side: Side, tier: string, isMerc: boolean) =>
  side.groups.find((g) => g.arm === "footman" && g.tier === tier && g.isMerc === isMerc)?.count ?? 0;

/** Damage that kills exactly `heads` SELLSWORDS of a rank — health over the
 *  dodge. A regular of the same rank costs RESOLVE times as much. */
const toKill = (side: Side, tier: string, heads: number) => {
  const g = side.groups.find((x) => x.arm === "footman" && x.tier === tier)!;
  return (heads * g.health) / DAMAGE_TAKEN.footman;
};

describe("splitRank", () => {
  it("gives the hired their share of a shared rank and your own the rest", () => {
    // 100 heads' worth of killing: 80 on the hired, 20 on your own — and
    // twenty heads' worth kills only 20 / RESOLVE of your own.
    const { mercDead, regDead, absorbed } = splitRank(100, 1000, 1000);
    expect(mercDead).toBe(Math.round(100 * SHARE));
    expect(regDead).toBe(Math.floor((100 - Math.round(100 * SHARE)) / RESOLVE));
    expect(absorbed).toBe(100);
  });

  it("gives everything to whichever kind stands alone", () => {
    expect(splitRank(100, 1000, 0)).toEqual({ mercDead: 100, regDead: 0, absorbed: 100 });
    expect(splitRank(100, 0, 1000)).toEqual({ mercDead: 0, regDead: Math.floor(100 / RESOLVE), absorbed: 100 });
  });

  it("hands what one kind cannot absorb to the other", () => {
    // Only 10 hired stand there: your own take the other 90 heads' worth.
    expect(splitRank(100, 10, 1000)).toMatchObject({ mercDead: 10, regDead: Math.floor(90 / RESOLVE) });
    // Only 5 of your own: they absorb 5 × RESOLVE at most, the hired the rest.
    const few = splitRank(100, 1000, 5);
    expect(few.regDead).toBe(Math.min(5, Math.floor((100 - Math.round(100 * SHARE)) / RESOLVE)));
    expect(few.absorbed).toBe(100);
  });

  it("never absorbs more than the rank can hold", () => {
    const { mercDead, regDead, absorbed } = splitRank(1000, 30, 20);
    expect(mercDead).toBe(30);
    expect(regDead).toBe(20);
    expect(absorbed).toBe(30 + 20 * RESOLVE);
  });

  it("scales by what one head costs", () => {
    expect(splitRank(500, 1000, 0, 50).mercDead).toBe(10);
    expect(splitRank(500, 0, 1000, 50).regDead).toBe(Math.floor(10 / RESOLVE));
  });
});

describe("the casualty rule", () => {
  it("empties a rank completely before the next one is touched", () => {
    const { side } = footmen({ light: 50, heavy: 100 }, { medium: 50, heavy: 20 });
    // Enough to kill 40 of the 50 light regulars — nobody above them is hurt.
    applyToArm(side, "footman", toKill(side, "light", 40) * RESOLVE);
    expect(standing(side, "light", false)).toBe(10);
    expect(standing(side, "medium", true)).toBe(50);
    expect(standing(side, "heavy", true)).toBe(20);
    expect(standing(side, "heavy", false)).toBe(100);
  });

  it("makes a hired rank a complete shield for the regulars behind it", () => {
    const { side } = footmen({ heavy: 100 }, { medium: 50, heavy: 20 });
    applyToArm(side, "footman", toKill(side, "medium", 30));
    expect(standing(side, "medium", true)).toBe(20);
    expect(standing(side, "heavy", true)).toBe(20);
    expect(standing(side, "heavy", false)).toBe(100);
  });

  it("splits a shared rank between the hired and your own", () => {
    const { side } = footmen({ heavy: 100 }, { heavy: 100 });
    applyToArm(side, "footman", toKill(side, "heavy", 50));
    const hiredDead = Math.round(50 * SHARE);
    expect(100 - standing(side, "heavy", true)).toBe(hiredDead);
    expect(100 - standing(side, "heavy", false)).toBe(Math.floor((50 - hiredDead) / RESOLVE));
  });

  it("kills the rest of a rank before moving up, whoever is left in it", () => {
    // 10 hired and 100 regulars at medium, 100 regulars at heavy. The hired
    // can only take 10 heads' worth of a 60-head blow, so the medium regulars
    // take the other 50 — and the heavy rank is not reached.
    const { side } = footmen({ medium: 100, heavy: 100 }, { medium: 10 });
    applyToArm(side, "footman", toKill(side, "medium", 60));
    expect(standing(side, "medium", true)).toBe(0);
    expect(standing(side, "medium", false)).toBe(100 - Math.floor(50 / RESOLVE));
    expect(standing(side, "heavy", false)).toBe(100);
  });

  it("carries on up the ranks once one is dead, and reports what it absorbed", () => {
    const { side } = footmen({ heavy: 100 }, { medium: 10 });
    const blow = toKill(side, "medium", 10) + toKill(side, "heavy", 5) * RESOLVE;
    expect(applyToArm(side, "footman", blow)).toBeCloseTo(blow);
    expect(standing(side, "medium", true)).toBe(0);
    expect(standing(side, "heavy", false)).toBe(95);
  });
});

describe("hearthsworn — your own are harder to kill than the hired", () => {
  it("takes RESOLVE times the damage to kill a regular", () => {
    expect(RESOLVE).toBeGreaterThan(1);
    const blow = (side: Side) => toKill(side, "heavy", 40);
    const hired = footmen({}, { heavy: 100 });
    applyToArm(hired.side, "footman", blow(hired.side));
    const raised = footmen({ heavy: 100 }, {});
    applyToArm(raised.side, "footman", blow(raised.side));
    expect(100 - standing(hired.side, "heavy", true)).toBe(40);
    expect(100 - standing(raised.side, "heavy", false)).toBe(Math.floor(40 / RESOLVE));
  });

  it("leaves a sellsword's stats exactly a regular's — it is not health", () => {
    const { side } = footmen({ heavy: 5 }, { heavy: 5 });
    const of = (isMerc: boolean) => side.groups.find((g) => g.tier === "heavy" && g.isMerc === isMerc)!;
    expect(of(true).health).toBe(of(false).health);
    expect(of(true).power).toBe(of(false).power);
  });
});

describe("hired and raised are one army", () => {
  it.each(["human", "elf", "orc", "troll", "dwarf", "gnoll"] as const)(
    "a %s's sellswords have their regulars' health and power, arm for arm and rank for rank",
    (race) => {
      const player = newEmpire({ id: "h", name: "h", race, isBot: true });
      player.army.experiencePoints = 2_000_000; // veterancy reaches them too
      for (const arm of ["footmen", "archers", "cavalry"] as const) {
        player.army[arm] = { light: 5, medium: 5, heavy: 5 };
        player.army.mercenaries[arm] = { light: 5, medium: 5, heavy: 5 };
      }
      const side = buildSide(player, { home: true, wallEdge: 0.5, war: true, engineersPresent: false });
      for (const reg of side.groups.filter((g) => !g.isMerc)) {
        const hired = side.groups.find((g) => g.isMerc && g.arm === reg.arm && g.tier === reg.tier)!;
        expect(hired.health).toBe(reg.health);
        expect(hired.power).toBe(reg.power);
      }
    },
  );
});

describe("engineers are one rank", () => {
  it("lose crews by the head on the same rule", () => {
    const player = newEmpire({ id: "e", name: "e", race: "human", isBot: true });
    player.army.siegeEngineers = 100;
    player.army.mercenaries.engineers = 100;
    const side = buildSide(player, { home: false, wallEdge: 0, war: true, engineersPresent: true });
    killEngineers(side, 50);
    const hiredDead = Math.round(50 * SHARE);
    expect(100 - side.mercEngineers).toBe(hiredDead);
    expect(100 - side.engineers).toBe(Math.floor((50 - hiredDead) / RESOLVE));
  });
});
