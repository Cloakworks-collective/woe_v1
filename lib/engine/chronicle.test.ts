import { describe, expect, it } from "vitest";
import { SCRIPTS, battleChronicle, scriptOf } from "./chronicle";
import { resolveBattle, resolveBombard, type Player } from "./index";
import { newEmpire } from "./newEmpire";
import { emptySiegeCounters, emptySiegeGear } from "./types";

/**
 * THE CHRONICLE — one account of a battle, by name, for both commanders and
 * anyone else. Told from the report's step numbers and nothing else.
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
const besieger = () => empire("Darth Dumbo", (p) => {
  p.army.siegeGear = { trebuchets: 4, ballistae: 4, siege_towers: 3, rams: 4, ladders: 10, ropes: 12 };
  p.army.siegeEngineers = 74;
});
const garrison = () => empire("Bhaal", (p) => {
  p.buildings.walls = 7;
  p.wallIntegrity = 1;
  p.army.siegeCounters = {
    ...emptySiegeCounters(), counter_engine: 6, springalds: 8, hoardings: 20, forkpoles: 14,
    fire_pots: 200, boiling_oil: 21, rocks: 1400,
  };
  p.army.siegeEngineers = 54;
});
const OPTS = { rng: () => 0.5, battleId: "b", tick: 1 };
const text = (c: ReturnType<typeof battleChronicle>) =>
  [c.title, c.preamble, ...c.sections.flatMap((s) => [s.heading, ...s.paragraphs])].join("\n");

describe("the chronicle of a castle attack", () => {
  const { report } = resolveBattle(besieger(), garrison(), "siege", OPTS);
  const c = battleChronicle(report);
  const all = text(c);

  it("names both rulers and never says us or them", () => {
    expect(c.title).toBe("Darth Dumbo's host assails the walls of Bhaal");
    expect(c.preamble).toMatch(/Darth Dumbo marched 1,300 soldiers and 74 engineers/);
    expect(c.preamble).toMatch(/Bhaal's Machicolated Wall \(level 7, 100% sound\)/);
    expect(all).not.toMatch(/\b(our|ours|us|we|their own|theirs)\b/i);
  });

  it("tells the order of battle in order, one heading a step", () => {
    const headings = c.sections.map((s) => s.heading);
    const order = ["The engines speak", "The climb", "The gate", "The wall", "Bolt and timber", "The archers", "The charge", "The lines"];
    expect(headings.filter((h) => order.includes(h))).toEqual(order);
    expect(headings[headings.length - 1]).toMatch(/the field$/);
  });

  it("says what every killing step cost in regulars, in bold", () => {
    for (const heading of ["The climb", "The gate", "The archers", "The charge", "The lines"]) {
      const section = c.sections.find((s) => s.heading === heading)!;
      expect(section.paragraphs.join(" "), heading).toMatch(/\*\*[^*]*regulars?[^*]*\*\*/);
    }
  });

  it("agrees with the report's own totals", () => {
    // Every death in the steps is a death in the ledgers, and no more.
    const sum = (side: "attacker" | "defender", kind: "regulars" | "hired") =>
      report.steps!.reduce((n, s) => n + s[side][kind], 0);
    const regs = (l: typeof report.attackerLosses) => l.footmen + l.archers + l.cavalry + l.engineers;
    expect(sum("attacker", "hired")).toBe(report.attackerLosses.mercenaries);
    expect(sum("defender", "hired")).toBe(report.defenderLosses.mercenaries);
    expect(sum("attacker", "regulars")).toBe(regs(report.attackerLosses));
    expect(sum("defender", "regulars")).toBe(regs(report.defenderLosses));
    expect(all).toContain(`cost Darth Dumbo's army ${report.staminaLoss.attacker} stamina and Bhaal's ${report.staminaLoss.defender}`);
    const wall = report.steps!.find((s) => s.key === "wall")!;
    expect(wall.n.byRams + wall.n.byTrebuchets).toBeCloseTo(wall.n.damage, -1);
  });

  it("records who was left on both sides, for the commanders", () => {
    const dead = (l: typeof report.attackerLosses) => l.footmen + l.archers + l.cavalry + l.mercenaries + l.mercenariesDisbanded;
    const heads = (f: NonNullable<typeof report.after>["attacker"]) =>
      [f.footmen, f.archers, f.cavalry, f.mercFootmen, f.mercArchers, f.mercCavalry]
        .reduce((n, t) => n + t.light + t.medium + t.heavy, 0);
    const recovered = report.woundedRecovered ?? 0;
    expect(heads(report.after!.attacker)).toBeGreaterThanOrEqual(1300 - dead(report.attackerLosses));
    expect(heads(report.after!.defender)).toBeGreaterThanOrEqual(1300 - dead(report.defenderLosses));
    expect(heads(report.after!.defender)).toBeLessThanOrEqual(1300 - dead(report.defenderLosses) + recovered);
    expect(report.after!.attacker.stamina).toBe(100 - report.staminaLoss.attacker);
  });
});

describe("the three scripts", () => {
  const { report } = resolveBattle(besieger(), garrison(), "siege", OPTS);
  const told = [0, 1, 2].map((i) => battleChronicle(report, i));

  it("tell the same battle in three different sets of words", () => {
    expect(SCRIPTS).toBe(3);
    const texts = told.map(text);
    expect(new Set(texts).size).toBe(3);
    // Same steps, same order, whichever script tells it.
    for (const c of told) expect(c.sections.map((s) => s.heading)).toEqual(told[0].sections.map((s) => s.heading));
  });

  it("carry the same numbers, and the same rule about regulars", () => {
    const figures = (t: string) => (t.match(/\d[\d,.]*/g) ?? []).sort().join(" ");
    for (const c of told) {
      expect(figures(text(c))).toBe(figures(text(told[0])));
      expect(text(c)).not.toMatch(/\b(our|ours|us|we|their own|theirs)\b/i);
      for (const heading of ["The climb", "The gate", "The archers", "The charge", "The lines"]) {
        expect(c.sections.find((s) => s.heading === heading)!.paragraphs.join(" ")).toMatch(/\*\*[^*]*regulars?[^*]*\*\*/);
      }
    }
  });

  it("are rolled at random when the battle is fought, and kept on the report", () => {
    const fight = (roll: number) => resolveBattle(besieger(), garrison(), "siege", { ...OPTS, rng: () => roll }).report;
    expect(fight(0.01).script).toBe(0);
    expect(fight(0.5).script).toBe(1);
    expect(fight(0.99).script).toBe(2);
    // The report reads the same every time it is opened…
    expect(text(battleChronicle(report))).toBe(text(battleChronicle(report, report.script)));
    // …and one filed before scripts were rolled falls back to its id.
    const old = { ...report, script: undefined };
    expect(text(battleChronicle(old))).toBe(text(battleChronicle(old, scriptOf(old.id))));
  });
});

describe("the chronicle of other battles", () => {
  it("a raid has no wall, engines or climb in it", () => {
    const { report } = resolveBattle(empire("Ragnar"), empire("Mira"), "raid", OPTS);
    const c = battleChronicle(report);
    expect(c.title).toBe("Ragnar's raiders fall upon Mira");
    expect(c.sections.map((s) => s.heading)).not.toEqual(expect.arrayContaining(["The climb", "The wall", "The engines speak"]));
    expect(c.sections.map((s) => s.heading)).toEqual(expect.arrayContaining(["The archers", "The charge", "The lines"]));
  });

  it("a surrender is told as one: nobody falls", () => {
    const strong = empire("Ragnar", (p) => { p.army.footmen.heavy = 9000; });
    const { report } = resolveBattle(strong, empire("Mira"), "raid", OPTS);
    expect(report.yielded).toBe(true);
    const c = battleChronicle(report);
    expect(c.sections[0].heading).toBe("No battle is joined");
    expect(c.sections[0].paragraphs[0]).toMatch(/\*\*No regulars were lost on either side\*\*/);
    expect(report.steps).toEqual([]);
  });

  const names = /\b(our|ours|us|we|their own|theirs)\b/i;
  const gunLine = (mods: (p: Player) => void = () => {}) => empire("Ragnar", (p) => {
    p.army.siegeGear = { ...emptySiegeGear(), trebuchets: 30 };
    p.army.siegeEngineers = 150;
    mods(p);
  });

  it("a revenge is told as a siege that takes blood, not plunder", () => {
    const { report } = resolveBattle(besieger(), garrison(), "revenge", OPTS);
    const c = battleChronicle(report);
    expect(c.title).toBe("Darth Dumbo takes vengeance upon Bhaal");
    expect(c.preamble).toMatch(/^A revenge\./);
    expect(c.sections.map((s) => s.heading)).toEqual(expect.arrayContaining(["The climb", "The wall", "The archers"]));
    if (report.victor === "attacker") expect(text(c)).toMatch(/came for blood, not plunder/);
    expect(text(c)).not.toMatch(names);
  });

  it("a surrender says why: outweighed, or spent", () => {
    const strong = empire("Ragnar", (p) => { p.army.footmen.heavy = 9000; });
    const outmatched = resolveBattle(strong, garrison(), "siege", OPTS).report;
    expect(outmatched.yieldReason).toBe("outmatched");
    const tired = resolveBattle(besieger(), empire("Mira", (p) => { p.army.stamina = 10; }), "raid", OPTS).report;
    expect(tired.yieldReason).toBe("spent");
    for (const script of [0, 1, 2]) {
      expect(battleChronicle(outmatched, script).sections[0].paragraphs[0]).toMatch(/stronger|captains|numbers/);
      expect(battleChronicle(tired, script).sections[0].paragraphs[0]).toMatch(/spent|nothing left|Worn out/);
    }
    // A revenge is never surrendered to.
    expect(resolveBattle(strong, garrison(), "revenge", OPTS).report.yielded).toBe(false);
  });

  it("a bombardment is told step by step: the engines, the wall, the crews", () => {
    const { report } = resolveBombard(gunLine(), garrison(), OPTS);
    const c = battleChronicle(report);
    expect(c.title).toBe("Ragnar's engines bombard Bhaal");
    expect(report.steps!.map((s) => s.key)).toEqual(expect.arrayContaining(["duel", "wall"]));
    expect(c.sections.map((s) => s.heading)).toEqual(expect.arrayContaining(["The engines speak", "The wall", "The barrage ends"]));
    expect(c.sections.map((s) => s.heading)).not.toContain("The sally");
    for (const script of [0, 1, 2]) expect(text(battleChronicle(report, script))).not.toMatch(names);
  });

  it("a bombardment that breaches the wall tells of the town", () => {
    const open = empire("Bhaal", (p) => { p.buildings.walls = 3; p.wallIntegrity = 0.2; });
    const { report } = resolveBombard(gunLine(), open, OPTS);
    const c = battleChronicle(report);
    expect(c.sections.map((s) => s.heading)).toContain("The town");
    expect(c.sections.find((s) => s.heading === "The town")!.paragraphs[0]).toMatch(/% damaged/);
  });

  it("a sally is told in a castle attack and in a bombardment alike", () => {
    const riders = (p: Player) => {
      p.army.cavalry.heavy = 3000;
      p.army.mercenaries.cavalry = { light: 0, medium: 1200, heavy: 0 };
      p.army.sortieEnabled = true;
    };
    const keep = () => { const g = garrison(); riders(g); return g; };
    const thin = (p: Player) => {
      p.army.footmen.heavy = 50; p.army.archers.heavy = 200; p.army.cavalry.heavy = 50;
      p.army.mercenaries.footmen = { light: 0, medium: 0, heavy: 0 };
      p.army.mercenaries.archers = { light: 0, medium: 0, heavy: 0 };
      p.army.mercenaries.cavalry = { light: 0, medium: 0, heavy: 0 };
    };
    const bombard = resolveBombard(gunLine(thin), keep(), OPTS).report;
    expect(bombard.sortied).toBe(true);
    const told = battleChronicle(bombard);
    expect(told.sections.map((s) => s.heading)).toContain("The sally");
    expect(told.sections.find((s) => s.heading === "The sally")!.paragraphs[0]).toMatch(/\*\*[^*]*regulars?[^*]*\*\*/);
    // The steps still add up to the report's own ledgers.
    const hired = bombard.steps!.reduce((n, s) => n + s.attacker.hired, 0);
    expect(hired).toBe(bombard.attackerLosses.mercenaries);
    for (const script of [0, 1, 2]) expect(text(battleChronicle(bombard, script))).not.toMatch(names);
  });
});
