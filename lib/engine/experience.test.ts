// Experience lives in the men: the ledger, and the recruits who carry none.

import { describe, expect, it } from "vitest";
import { EXPERIENCE, TICKS_PER_HOUR } from "../constants";
import { resolveBattle } from "./combat";
import { bonusPool } from "./combat/model";
import { dischargeTroops, trainTroops } from "./commands";
import {
  addRecruits,
  buryTheFallen,
  experienceCap,
  experienceLostShare,
  graduateRecruits,
  nextGraduationTick,
  recruitsOf,
  removeRecruits,
  settleLedger,
  veteranShare,
  veteransOf,
} from "./experience";
import { newEmpire } from "./newEmpire";
import { seededRng } from "./rng";
import { processTurnTick } from "./tick";
import { veterancyBonus, type Player } from "./types";

const H = TICKS_PER_HOUR;
const DAY = EXPERIENCE.RECRUIT_HOURS * H;

function empire(name: string, mods: (p: Player) => void = () => {}): Player {
  const p = newEmpire({ id: name, name, race: "human" });
  p.army.footmen = { light: 0, medium: 0, heavy: 0 };
  p.army.archers = { light: 0, medium: 0, heavy: 0 };
  p.army.cavalry = { light: 0, medium: 0, heavy: 0 };
  p.shieldUntilTick = 0;
  mods(p);
  return p;
}

describe("the ceiling on what one battle can pay", () => {
  it("is 5% of what you hold, and never under the floor", () => {
    expect(experienceCap(0)).toBe(EXPERIENCE.CAP_FLOOR);
    expect(experienceCap(500_000)).toBe(EXPERIENCE.CAP_FLOOR);
    expect(experienceCap(EXPERIENCE.CAP_FLOOR / EXPERIENCE.CAP_SHARE)).toBe(EXPERIENCE.CAP_FLOOR);
    expect(experienceCap(2_000_000)).toBe(100_000);
    expect(experienceCap(10_000_000)).toBe(500_000);
  });
});

describe("the ledger after a battle", () => {
  it("takes the share of your points that fell with your veterans", () => {
    expect(experienceLostShare(500, 5000)).toBeCloseTo(0.1);
    expect(settleLedger(1_000_000, 0, 500, 5000)).toBe(900_000);
    expect(settleLedger(3_000_000, 0, 500, 5000)).toBe(2_700_000);
    // An army wiped out forgets everything; one with no veterans has nothing to lose.
    expect(settleLedger(1_000_000, 0, 5000, 5000)).toBe(0);
    expect(settleLedger(1_000_000, 0, 9999, 5000)).toBe(0);
    expect(settleLedger(1_000_000, 0, 0, 0)).toBe(1_000_000);
  });

  it("adds the award after the loss, so a battle never taxes what it has just paid", () => {
    // Lose a tenth of 1,000,000, then gain 40,000 whole.
    expect(settleLedger(1_000_000, 40_000, 100, 1000)).toBe(940_000);
  });

  it("caps the award and never the loss: a costly win can set a seasoned army back", () => {
    // 5,000,000 points: at most +250,000 from one battle, whatever was earned.
    expect(settleLedger(5_000_000, 900_000, 0, 1000)).toBe(5_250_000);
    expect(settleLedger(5_000_000, 900_000, 50, 1000)).toBe(5_000_000); // −5%, +5%
    expect(settleLedger(5_000_000, 900_000, 100, 1000)).toBe(4_750_000); // −10%, +5%
    // A green army's floor lets it climb through the same battle.
    expect(settleLedger(500_000, 900_000, 100, 1000)).toBe(450_000 + EXPERIENCE.CAP_FLOOR);
  });

  it("a bully's negative award is not rescued by the cap, and never goes below nothing", () => {
    expect(settleLedger(100_000, -30_000, 0, 1000)).toBe(70_000);
    expect(settleLedger(10_000, -30_000, 0, 1000)).toBe(0);
  });
});

describe("recruits", () => {
  it("training makes recruits, grouped by the hour they come of age", () => {
    const p = empire("r");
    addRecruits(p.army, "footman", "light", 10, 601);
    addRecruits(p.army, "footman", "light", 5, 605); // same hour
    addRecruits(p.army, "footman", "light", 7, 607); // the next
    addRecruits(p.army, "archer", "heavy", 3, 601);
    expect(p.army.recruits).toHaveLength(3);
    expect(recruitsOf(p.army)).toBe(25);
    expect(recruitsOf(p.army, "footman")).toBe(22);
    expect(recruitsOf(p.army, "footman", "light")).toBe(22);
    expect(recruitsOf(p.army, "archer", "light")).toBe(0);
    expect(nextGraduationTick(p.army)).toBe(606 + DAY);
  });

  it("they become veterans a day later, and not before", () => {
    const p = empire("r", (x) => (x.army.footmen.light = 30));
    addRecruits(p.army, "footman", "light", 10, 600);
    expect(veteransOf(p.army)).toBe(20);
    expect(graduateRecruits(p.army, 600 + DAY - 1)).toBe(0);
    expect(veteransOf(p.army)).toBe(20);
    expect(graduateRecruits(p.army, 600 + DAY)).toBe(10);
    expect(veteransOf(p.army)).toBe(30);
    expect(recruitsOf(p.army)).toBe(0);
  });

  it("the turn itself brings them of age", () => {
    let p = empire("r", (x) => (x.army.footmen.light = 30));
    addRecruits(p.army, "footman", "light", 10, 600);
    p = processTurnTick(p, { currentTick: 600 + DAY - 1 }).player;
    expect(recruitsOf(p.army)).toBe(10);
    p = processTurnTick(p, { currentTick: 600 + DAY }).player;
    expect(recruitsOf(p.army)).toBe(0);
  });

  it("veterancy reaches only the veterans of an arm", () => {
    const p = empire("r", (x) => {
      x.army.footmen.light = 100;
      x.army.archers.light = 40;
      x.army.experiencePoints = 2_500_000; // +50%
    });
    const plain = bonusPool({ ...p, army: { ...p.army, experiencePoints: 0 } }, { kind: "attack", arm: "footman" });
    expect(bonusPool(p, { kind: "attack", arm: "footman" })).toBeCloseTo(plain + 0.5);

    addRecruits(p.army, "footman", "light", 50, 600); // half the footmen are green
    expect(veteranShare(p.army, "footman")).toBe(0.5);
    expect(veteranShare(p.army, "archer")).toBe(1);
    expect(bonusPool(p, { kind: "attack", arm: "footman" })).toBeCloseTo(plain + 0.25);
    expect(bonusPool(p, { kind: "defence", arm: "footman" })).toBeCloseTo(
      bonusPool({ ...p, army: { ...p.army, experiencePoints: 0 } }, { kind: "defence", arm: "footman" }) + 0.25,
    );
    // An arm with no regulars of its own takes the banner's bonus whole.
    expect(veteranShare(p.army, "cavalry")).toBe(1);
  });

  it("trainTroops enrols recruits; discharging sends the newest home first, for nothing", () => {
    let p = empire("t", (x) => {
      x.idlePeasants = 500;
      x.gold = 5_000_000;
      x.resources.ore = 5_000_000;
      x.buildings.muster_hall = 40;
      x.buildings.hearthstead = 100;
      x.buildings.drill_yard = 1;
      x.buildings.forge = 1;
      x.army.footmen.light = 200; // veterans
      x.army.experiencePoints = 1_000_000;
    });
    p = trainTroops(p, "footman", "light", 50, 600).player;
    expect(recruitsOf(p.army)).toBe(50);
    expect(veteransOf(p.army)).toBe(200);

    // Trained and sent home the same day: nothing is lost.
    p = dischargeTroops(p, "footman", "light", 50).player;
    expect(recruitsOf(p.army)).toBe(0);
    expect(p.army.footmen.light).toBe(200);
    expect(p.army.experiencePoints).toBe(1_000_000);

    // A tenth of the veterans sent home costs half of a tenth.
    p = dischargeTroops(p, "footman", "light", 20).player;
    expect(p.army.experiencePoints).toBe(1_000_000 * (1 - 0.1 * EXPERIENCE.DISCHARGE_FACTOR));
  });

  it("a discharge that runs past the recruits pays only for the veterans in it", () => {
    let p = empire("t", (x) => {
      x.buildings.hearthstead = 100;
      x.army.footmen.light = 110;
      x.army.experiencePoints = 1_000_000;
    });
    addRecruits(p.army, "footman", "light", 10, 600);
    p = dischargeTroops(p, "footman", "light", 30).player; // 10 recruits, 20 of 100 veterans
    expect(recruitsOf(p.army)).toBe(0);
    expect(p.army.experiencePoints).toBe(1_000_000 * (1 - 0.2 * EXPERIENCE.DISCHARGE_FACTOR));
  });

  it("removeRecruits takes the newest group first", () => {
    const p = empire("r", (x) => (x.army.footmen.light = 30));
    addRecruits(p.army, "footman", "light", 10, 600);
    addRecruits(p.army, "footman", "light", 10, 660);
    expect(removeRecruits(p.army, "footman", "light", 12)).toBe(12);
    expect(p.army.recruits).toEqual([{ type: "footman", tier: "light", count: 8, readyAtTick: 600 + DAY }]);
    // Asked for more than there are: the rest were veterans.
    expect(removeRecruits(p.army, "footman", "light", 20)).toBe(8);
  });
});

describe("burying the fallen", () => {
  it("splits the dead between recruits and veterans as they stood in the ranks", () => {
    const before = empire("b", (x) => {
      x.army.footmen.light = 100;
      x.army.archers.medium = 50;
    });
    addRecruits(before.army, "footman", "light", 40, 600); // 40% of the footmen
    const after = structuredClone(before);
    after.army.footmen.light = 50; // 50 fell
    after.army.archers.medium = 40; // 10 fell, all veterans
    expect(buryTheFallen(before.army, after.army)).toEqual({ veterans: 30 + 10, recruits: 20 });
    expect(recruitsOf(after.army, "footman", "light")).toBe(20);
  });

  it("nobody is left greener than the men still standing", () => {
    const before = empire("b", (x) => (x.army.footmen.light = 10));
    addRecruits(before.army, "footman", "light", 10, 600);
    const after = structuredClone(before);
    after.army.footmen.light = 0;
    expect(buryTheFallen(before.army, after.army)).toEqual({ veterans: 0, recruits: 10 });
    expect(after.army.recruits).toBeUndefined();
  });
});

describe("what a battle pays and costs", () => {
  // 3,000 heavy footmen meet a host near their own weight in the open, at war
  // rates: a won attack, in range, with real dead on both sides. A veteran
  // attacker is stronger, so the defender is given more men to stand at all.
  function fight(defenderGreen: boolean, attackerXp = 0) {
    const men = attackerXp ? 4600 : 2800;
    const attacker = empire("A", (p) => {
      p.army.footmen.heavy = 3000;
      p.army.stamina = 100;
      p.army.experiencePoints = attackerXp;
    });
    const defender = empire("D", (p) => {
      p.army.footmen.heavy = men;
      p.army.stamina = 100;
      if (defenderGreen) addRecruits(p.army, "footman", "heavy", men, 990);
    });
    const out = resolveBattle(attacker, defender, "raid", { battleId: "x", tick: 1000, rng: seededRng(11), warBonus: true });
    return { attacker, defender, out };
  }

  it("an attacker is paid six times as much for a veteran as for a recruit", () => {
    const vets = fight(false);
    const green = fight(true);
    const killed = vets.out.report.defenderLosses.footmen;
    expect(killed).toBeGreaterThan(20);
    expect(green.out.report.defenderLosses.footmen).toBe(killed);
    const paid = vets.out.attacker.army.experiencePoints;
    const paidGreen = green.out.attacker.army.experiencePoints;
    expect(paidGreen).toBeGreaterThan(0);
    // Same battle, same luck: only the rate per head differs.
    expect(paid / paidGreen).toBeCloseTo(
      (EXPERIENCE.PER_CASUALTY + EXPERIENCE.ATTACKER_PER_VETERAN) / EXPERIENCE.PER_CASUALTY,
      1,
    );
  });

  it("the defender is paid the plain rate for regulars, the same as for sellswords", () => {
    const { out } = fight(false);
    const killed = out.report.attackerLosses.footmen;
    expect(killed).toBeGreaterThan(0);
    const perHead = out.defender.army.experiencePoints / killed;
    // ×0.5 for losing the field, ±10% luck, and a matchup of ×1 or better.
    expect(perHead).toBeLessThan(EXPERIENCE.PER_CASUALTY * 3.5);
    expect(perHead).toBeLessThan(EXPERIENCE.PER_CASUALTY + EXPERIENCE.ATTACKER_PER_VETERAN);
  });

  it("the attacker loses the share of his experience that fell with his veterans, and gains at most the cap", () => {
    const xp = 4_000_000;
    const { out } = fight(false, xp);
    const lost = out.report.attackerLosses.footmen;
    expect(lost).toBeGreaterThan(0);
    const kept = xp * (1 - lost / 3000);
    const after = out.attacker.army.experiencePoints;
    expect(after).toBeGreaterThan(kept);
    expect(after).toBeLessThanOrEqual(Math.round(kept + experienceCap(xp)));
  });

  it("a defender who was all recruits loses no experience with them", () => {
    const attacker = empire("A", (p) => {
      p.army.footmen.heavy = 3000;
      p.army.stamina = 100;
    });
    const defender = empire("D", (p) => {
      p.army.footmen.heavy = 2800;
      p.army.stamina = 100;
      p.army.experiencePoints = 1_000_000;
      addRecruits(p.army, "footman", "heavy", 2800, 990);
    });
    const out = resolveBattle(attacker, defender, "raid", { battleId: "x", tick: 1000, rng: seededRng(11), warBonus: true });
    expect(out.report.defenderLosses.footmen).toBeGreaterThan(0);
    expect(out.defender.army.experiencePoints).toBeGreaterThanOrEqual(1_000_000);
    expect(recruitsOf(out.defender.army)).toBe(2800 - out.report.defenderLosses.footmen);
    // And their bonus never reached the field.
    expect(veterancyBonus(1_000_000) * veteranShare(defender.army, "footman")).toBe(0);
  });
});
