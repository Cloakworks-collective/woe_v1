import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BattleReportPanel } from "./BattleReportPanel";
import { resolveBattle, resolveBombard, type BattleReport, type Player } from "@/lib/engine";
import { newEmpire } from "@/lib/engine/newEmpire";
import { emptySiegeCounters, emptySiegeGear } from "@/lib/engine/types";

/**
 * THE REPORT PAGE CAN SHOW EVERY KIND OF BATTLE. Each kind is fought for real
 * and rendered for all three readers — the attacker, the defender, and a
 * passer-by — and only the two commanders may see what each army has left.
 */
function empire(name: string, mods: (p: Player) => void = () => {}): Player {
  const p = newEmpire({ id: name, name, race: "human", isBot: true });
  p.buildings = { ...p.buildings, muster_hall: 9000, hearthstead: 7000, war_foundry: 10 };
  p.army.footmen = { light: 0, medium: 0, heavy: 400 };
  p.army.archers = { light: 0, medium: 0, heavy: 300 };
  p.army.cavalry = { light: 0, medium: 0, heavy: 300 };
  p.army.mercenaries.footmen = { light: 0, medium: 120, heavy: 0 };
  p.army.mercenaries.archers = { light: 0, medium: 90, heavy: 0 };
  p.army.mercenaries.cavalry = { light: 0, medium: 90, heavy: 0 };
  p.army.stamina = 100;
  p.shieldUntilTick = 0;
  mods(p);
  return p;
}
const besieger = (mods: (p: Player) => void = () => {}) => empire("Darth Dumbo", (p) => {
  p.army.siegeGear = { trebuchets: 14, ballistae: 4, siege_towers: 3, rams: 4, ladders: 10, ropes: 12 };
  p.army.siegeEngineers = 124;
  mods(p);
});
const garrison = (mods: (p: Player) => void = () => {}) => empire("Bhaal", (p) => {
  p.buildings.walls = 7;
  p.wallIntegrity = 1;
  p.army.siegeCounters = {
    ...emptySiegeCounters(), counter_engine: 6, springalds: 8, hoardings: 20, forkpoles: 14,
    fire_pots: 200, boiling_oil: 21, rocks: 1400,
  };
  p.army.siegeEngineers = 54;
  mods(p);
});
const riders = (p: Player) => {
  p.army.cavalry.heavy = 3000;
  p.army.mercenaries.cavalry = { light: 0, medium: 1200, heavy: 0 };
  p.army.sortieEnabled = true;
};
const thin = (p: Player) => {
  p.army.footmen.heavy = 50; p.army.archers.heavy = 200; p.army.cavalry.heavy = 50;
  p.army.mercenaries.footmen = { light: 0, medium: 0, heavy: 0 };
  p.army.mercenaries.archers = { light: 0, medium: 0, heavy: 0 };
  p.army.mercenaries.cavalry = { light: 0, medium: 0, heavy: 0 };
};
const OPTS = { rng: () => 0.5, battleId: "b", tick: 1 };

const KINDS: Record<string, () => BattleReport> = {
  raid: () => resolveBattle(besieger(), garrison(), "raid", OPTS).report,
  "raid, surrendered": () => resolveBattle(besieger(), garrison((p) => { p.army.stamina = 10; }), "raid", OPTS).report,
  "castle attack": () => resolveBattle(besieger(), garrison(), "siege", OPTS).report,
  "castle attack with a sally": () => resolveBattle(besieger(thin), garrison(riders), "siege", OPTS).report,
  "castle attack, surrendered": () =>
    resolveBattle(besieger((p) => { p.army.footmen.heavy = 9000; }), garrison(), "siege", OPTS).report,
  revenge: () => resolveBattle(besieger(), garrison(), "revenge", OPTS).report,
  bombardment: () => resolveBombard(besieger(), garrison(), OPTS).report,
  "bombardment into the town": () =>
    resolveBombard(besieger(), empire("Bhaal", (p) => { p.buildings.walls = 3; p.wallIntegrity = 0.2; }), OPTS).report,
  "bombardment with a sally": () => resolveBombard(besieger(thin), garrison(riders), OPTS).report,
  "bombardment with no trebuchets": () =>
    resolveBombard(empire("Darth Dumbo", (p) => { p.army.siegeGear = emptySiegeGear(); }), garrison(), OPTS).report,
};

const show = (report: BattleReport, viewer: "attacker" | "defender" | null) =>
  renderToStaticMarkup(createElement(BattleReportPanel, { report, viewer }));

describe.each(Object.keys(KINDS))("the report page shows a %s", (kind) => {
  const report = KINDS[kind]();

  it("is the kind of battle it claims to be", () => {
    if (kind.includes("surrendered")) expect(report.yielded).toBe(true);
    if (kind.includes("sally")) expect(report.sortied).toBe(true);
  });

  it.each(["attacker", "defender", null] as const)("renders for the reader: %s", (viewer) => {
    const html = show(report, viewer);
    expect(html).toContain("Darth Dumbo");
    expect(html).toContain("Bhaal");
    expect(html).toContain("The reckoning");
    expect(html).toContain("Regulars lost");
    // Nothing unfilled, and nobody is "us".
    expect(html).not.toMatch(/undefined|NaN|\[object/);
    expect(html.replace(/<[^>]+>/g, " ")).not.toMatch(/\b(our|ours|us|we|theirs)\b/i);
    // Only the two commanders see what each army has left.
    expect(html.includes("For the two commanders only")).toBe(viewer !== null);
    expect(html.includes("Who was left")).toBe(viewer !== null);
    expect(html.includes("Stamina remaining")).toBe(viewer !== null);
    expect(html).not.toMatch(/veterancy/i);
  });
});

describe("the report page shows what is left of an older report", () => {
  it("one filed before battles recorded their steps falls back to the lines of the day", () => {
    const report = { ...KINDS["castle attack"](), steps: undefined, after: undefined, script: undefined };
    const html = show(report, "attacker");
    expect(html).toContain("captains told it");
    expect(html).toContain("The reckoning");
    expect(html).not.toContain("For the two commanders only");
  });

  it("one that lost its detail in storage still shows the reckoning", () => {
    const slim = { ...KINDS["castle attack"](), log: [], forces: undefined, steps: undefined, after: undefined };
    expect(show(slim, "defender")).toContain("Regulars lost");
  });
});
