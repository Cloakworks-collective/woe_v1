import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_RULES, applyRules, resetRules } from "../constants/rules";
import { SCATTERING } from "../constants";
import { daysLate, grantLateStart, newEmpire } from "./newEmpire";
import { build } from "./commands";
import { blackMarketSell } from "./marketOps";
import { purseGold, purseRes, worksGold } from "./types";

afterEach(() => resetRules());

const withShare = (share: number) => {
  const v = JSON.parse(JSON.stringify(DEFAULT_RULES));
  v.LATE_START.SHARE = share;
  applyRules(v, `late-${share}`);
};

describe("the late joiner's head start", () => {
  it("is nothing at all while SHARE is 0 — the rule before it existed", () => {
    const p = grantLateStart(newEmpire({ id: "a", name: "A", race: "human" }), 10);
    expect(p.endowment).toBeUndefined();
    expect(p.idlePeasants + p.army.footmen.light).toBe(100);
  });

  it("counts whole days late, capped where it stops growing", () => {
    expect(daysLate(0, 0, 144)).toBe(0);
    expect(daysLate(143, 0, 144)).toBe(0);
    expect(daysLate(144 * 3 + 5, 0, 144)).toBe(3);
    expect(daysLate(144 * 1000, 0, 144)).toBe(DEFAULT_RULES.LATE_START ? (DEFAULT_RULES.LATE_START as { MAX_DAYS: number }).MAX_DAYS : 0);
  });

  it("brings people, housed and guarded above the scatter line, and an endowment of goods", () => {
    withShare(0.5);
    const p = grantLateStart(newEmpire({ id: "a", name: "A", race: "human" }), 10);
    const L = DEFAULT_RULES.LATE_START as { PEOPLE_PER_DAY: number; GOLD_PER_DAY: number; RESOURCES_PER_DAY: number };
    expect(p.idlePeasants + p.army.footmen.light).toBe(100 + Math.round(0.5 * 10 * L.PEOPLE_PER_DAY));
    expect(p.army.footmen.light / p.idlePeasants).toBeGreaterThanOrEqual(SCATTERING.TROOP_RATIO);
    expect((p.buildings.hearthstead ?? 0) * 10).toBeGreaterThanOrEqual(p.idlePeasants);
    expect((p.buildings.muster_hall ?? 0) * 10).toBeGreaterThanOrEqual(p.army.footmen.light);
    expect(p.endowment?.gold).toBe(Math.round(0.5 * 10 * L.GOLD_PER_DAY));
    expect(p.endowment?.resources.stone).toBe(Math.round(0.5 * 10 * L.RESOURCES_PER_DAY));
    // The purse is a day-one purse; the gift sits apart from it.
    expect(purseGold(p)).toBe(newEmpire({ id: "b", name: "B", race: "human" }).gold);
  });

  it("is spent first on the realm's own works", () => {
    withShare(0.5);
    const p = grantLateStart(newEmpire({ id: "a", name: "A", race: "human" }), 10);
    const purse = purseGold(p);
    const gift = p.endowment!.gold;
    const after = build(p, "grange").player;
    expect(purseGold(after)).toBe(purse);
    expect(after.endowment!.gold).toBeLessThan(gift);
    expect(worksGold(after)).toBeLessThan(worksGold(p));
  });

  it("cannot be sold: the fence reads the purse alone", () => {
    withShare(0.5);
    const p = grantLateStart(newEmpire({ id: "a", name: "A", race: "human" }), 10);
    p.resources.ore = 0;
    p.bankedResources = { food: 0, wood: 0, stone: 0, ore: 0 };
    expect(purseRes(p, "ore")).toBe(0);
    expect(() => blackMarketSell(p, "ore", 1000)).toThrow();
  });
});
