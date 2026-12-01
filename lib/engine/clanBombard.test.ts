import { describe, expect, it } from "vitest";
import { BUILDING_HP_CURVE, CLAN_BUILDING_HEALTH_MULTIPLE, SIEGE_GEAR } from "../constants";
import { evalCurve } from "../constants/curves";
import { clanWorkHealth, resolveClanBombard, validateAttack, type AttackContext } from "./combat";
import { newClan } from "./clanOps";
import { newEmpire } from "./newEmpire";
import { seededRng } from "./rng";
import type { Clan, Player } from "./types";

function gunner(id: string): Player {
  // A regent with crewed trebuchets ready to fire.
  const p = newEmpire({ id, name: id, race: "human" });
  p.army.siegeGear.trebuchets = 10;
  p.army.siegeEngineers = 100; // plenty of crew
  return p;
}

function enemyClan(): Clan {
  const c = newClan("enemy", "Rival Banner", newEmpire({ id: "e-lead", name: "e-lead", race: "human" }));
  c.members = ["e-lead", "e2"];
  c.buildings.storageLevel = 5;
  c.buildings.hallLevel = 3;
  c.buildings.wonderLevel = 2;
  return c;
}

const OPTS = { battleId: "b1", tick: 1000, rng: seededRng(3) };

describe("clan-building bombardment", () => {
  it("a clan work has twenty times the health of a ruler's building of its level", () => {
    expect(CLAN_BUILDING_HEALTH_MULTIPLE).toBe(20);
    expect(clanWorkHealth(3)).toBe(evalCurve(BUILDING_HP_CURVE, 3) * 20);
    expect(clanWorkHealth(3)).toBe(540_000);
    expect(clanWorkHealth(10)).toBe(6_000_000);
  });

  it("ten trebuchets barely scratch a Wonder: it takes a clan to break one", () => {
    const out = resolveClanBombard(gunner("A"), enemyClan(), "wonder", OPTS);
    // Ten engines against 240,000 health: a few points at most, where the
    // same barrage used to take a Wonder straight to its floor.
    expect(out.integrityLost).toBeGreaterThan(0.01);
    expect(out.integrityLost).toBeLessThan(0.1);
    expect(clanWorkHealth(2)).toBeGreaterThan(10 * SIEGE_GEAR.trebuchets.power * 20);
  });

  it("reads the Beacon's health from the Beacon's own level", () => {
    // It used to read the Wonder's level, so a Beacon beside a tall Wonder was
    // far harder to crack than one beside none.
    const low = enemyClan();
    low.buildings.beaconLevel = 1;
    low.buildings.wonderLevel = 3;
    const high = enemyClan();
    high.buildings.beaconLevel = 1;
    high.buildings.wonderLevel = 0;
    const a = resolveClanBombard(gunner("A"), low, "beacon", { ...OPTS, rng: seededRng(3) });
    const b = resolveClanBombard(gunner("A"), high, "beacon", { ...OPTS, rng: seededRng(3) });
    expect(a.integrityLost).toBeCloseTo(b.integrityLost);
    expect(a.integrityLost).toBeGreaterThan(0);
  });

  it("grinds the chosen structure's integrity toward the 50% floor", () => {
    const out = resolveClanBombard(gunner("A"), enemyClan(), "wonder", OPTS);
    expect(out.integrityLost).toBeGreaterThan(0);
    expect(out.clan.buildings.integrity.wonder).toBeGreaterThanOrEqual(0.5);
    expect(out.clan.buildings.integrity.wonder).toBeLessThan(1);
    // Untargeted structures are untouched.
    expect(out.clan.buildings.integrity.storage).toBe(1);
    expect(out.clan.buildings.integrity.hall).toBe(1);
  });

  it("never breaks a structure below the 50% floor, however long the barrage", () => {
    const heavy = gunner("A");
    heavy.army.siegeGear.trebuchets = 100_000;
    heavy.army.siegeEngineers = 10_000_000;
    const out = resolveClanBombard(heavy, enemyClan(), "storage", OPTS);
    expect(out.clan.buildings.integrity.storage).toBeGreaterThanOrEqual(0.5);
  });

  it("does nothing without crewed trebuchets", () => {
    const unarmed = newEmpire({ id: "A", name: "A", race: "human" });
    const out = resolveClanBombard(unarmed, enemyClan(), "hall", OPTS);
    expect(out.integrityLost).toBe(0);
    expect(out.clan.buildings.integrity.hall).toBe(1);
  });
});

describe("clan-bombardment revenge authorization", () => {
  const base: AttackContext = {
    currentTick: 1000,
    eraStartedAtTick: 0,
    eraPeaceTicks: 720,
    revengeWindowTicks: 108,
    clanWar: true,
  };

  it("authorizes a revenge with no personal window when the clan window is open", () => {
    // A far-stronger defender would normally be untouchable — clan revenge
    // overrides the refusal band and the yield like any revenge. (Vacation is
    // no longer among them: nobody may depart while owing revenge, so the
    // queue is the guard rather than a special case in combat.)
    const attacker = newEmpire({ id: "A", name: "A", race: "human" });
    const defender = newEmpire({ id: "D", name: "D", race: "human" });
    
    defender.buildings.walls = 10;
    defender.army.footmen.heavy = 100000; // dwarfs the attacker's score

    const blocked = validateAttack(attacker, defender, "revenge", base);
    expect(blocked).toMatch(/no revenge window/i);

    const allowed = validateAttack(attacker, defender, "revenge", {
      ...base,
      clanRevengeAuthorized: true,
    });
    expect(allowed).toBeNull();
  });
});
