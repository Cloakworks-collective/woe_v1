import { afterEach, describe, expect, it } from "vitest";
import oldRuleset from "./fixtures/ruleset-schema1-2026-12-05.json";
import {
  ACTION_TURNS,
  ATTACK_REFUSAL_RATIO,
  CLAN_BUILD_COSTS,
  EXPERIENCE,
  CLAN_FOUNDING_GOLD,
  GOLD_PER_CIVILIAN_AT_FULL_TAX,
  PARAPET,
  SIEGE_COUNTERS,
  VACATION_DAYS_PER_ERA,
  VACATION_TICKS_PER_ERA,
  WAR,
} from "./balance";
import { WAR_FOUNDRY_LADDER } from "./buildings";
import {
  DEFAULT_RULES,
  FIXED_RULES,
  applyRules,
  checkRules,
  currentRules,
  diffRules,
  normalizeRules,
  resetRules,
  ruleNames,
  rulesInForce,
  withRules,
} from "./rules";
import { newEmpire } from "../engine/newEmpire";
import { taxIncomePerTurn } from "../engine/tick";

afterEach(() => resetRules());

const withValue = (name: string, edit: (v: Record<string, unknown>) => void) => {
  const values = JSON.parse(JSON.stringify(DEFAULT_RULES));
  edit(values);
  return values as Record<string, unknown>;
};

describe("the ruleset", () => {
  it("names every rule an age may set, and none of the fixed shapes", () => {
    const names = ruleNames();
    expect(names).toContain("GOLD_PER_CIVILIAN_AT_FULL_TAX");
    expect(names).toContain("WAR_FOUNDRY_LADDER");
    expect(names).toContain("EXAM_PASS_MARK");
    expect(names).toContain("BOT_PLAN");
    expect(names).toContain("AGENT_RATE");
    for (const fixed of FIXED_RULES) expect(names).not.toContain(fixed);
    expect(names).not.toContain("VACATION_TICKS_PER_ERA"); // derived
  });

  it("is plain data: it survives a JSON round trip unchanged", () => {
    const rules = currentRules();
    expect(JSON.parse(JSON.stringify(rules))).toEqual(rules);
    expect(rules).toEqual(DEFAULT_RULES);
  });

  it("with nothing applied, the compiled defaults are in force", () => {
    expect(rulesInForce()).toBeNull();
    expect(diffRules(currentRules())).toEqual({});
  });
});

describe("putting a ruleset in force", () => {
  it("a single number reaches the engine", () => {
    const p = newEmpire({ id: "a", name: "A", race: "human" });
    const before = taxIncomePerTurn(p);
    applyRules(withValue("", (v) => (v.GOLD_PER_CIVILIAN_AT_FULL_TAX = 100)), "age-test");
    expect(GOLD_PER_CIVILIAN_AT_FULL_TAX).toBe(100);
    expect(taxIncomePerTurn(p)).toBe(before * 2);
    resetRules();
    expect(GOLD_PER_CIVILIAN_AT_FULL_TAX).toBe(DEFAULT_RULES.GOLD_PER_CIVILIAN_AT_FULL_TAX);
    expect(taxIncomePerTurn(p)).toBe(before);
  });

  it("a table changes in place, so every holder of it sees the change", () => {
    const held = ACTION_TURNS;
    applyRules(withValue("", (v) => ((v.ACTION_TURNS as { ATTACK_COST: number }).ATTACK_COST = 25)), "age-test");
    expect(held.ATTACK_COST).toBe(25);
    expect(ACTION_TURNS).toBe(held);
  });

  it("values derived from a rule follow it", () => {
    applyRules(withValue("", (v) => (v.VACATION_DAYS_PER_ERA = 3)), "age-test");
    expect(VACATION_DAYS_PER_ERA).toBe(3);
    expect(VACATION_TICKS_PER_ERA).toBe(3 * 144);
  });

  it("computed text and linked values follow the rules they read", () => {
    applyRules(
      withValue("", (v) => {
        (v.PARAPET as { HANDS: { forkpoles: number } }).HANDS.forkpoles = 7;
        v.CLAN_FOUNDING_GOLD = 12345;
        v.ATTACK_REFUSAL_RATIO = 2.5;
      }),
      "age-test",
    );
    expect(PARAPET.HANDS.forkpoles).toBe(7);
    expect(SIEGE_COUNTERS.forkpoles.does).toMatch(/Worked by 7 of your troops/);
    expect(CLAN_FOUNDING_GOLD).toBe(12345);
    expect(CLAN_BUILD_COSTS.hall[1]!.gold).toBe(12345);
    expect(ATTACK_REFUSAL_RATIO).toBe(2.5);
    expect(EXPERIENCE.MATCHUP[EXPERIENCE.MATCHUP.length - 1].ratio).toBe(2.5);
  });

  it("covers rule tables kept outside the balance files", () => {
    const ladder = JSON.parse(JSON.stringify(WAR_FOUNDRY_LADDER));
    ladder[0].level = 2;
    applyRules(withValue("", (v) => (v.WAR_FOUNDRY_LADDER = ladder)), "age-test");
    expect(WAR_FOUNDRY_LADDER[0].level).toBe(2);
  });

  it("the same key twice does nothing; withRules puts back what was in force", () => {
    const changed = withValue("", (v) => (v.GOLD_PER_CIVILIAN_AT_FULL_TAX = 70));
    applyRules(changed, "age-1");
    applyRules(changed, "age-1");
    expect(rulesInForce()).toBe("age-1");
    const seen = withRules(withValue("", (v) => (v.GOLD_PER_CIVILIAN_AT_FULL_TAX = 9)), () => GOLD_PER_CIVILIAN_AT_FULL_TAX);
    expect(seen).toBe(9);
    expect(GOLD_PER_CIVILIAN_AT_FULL_TAX).toBe(70);
    expect(rulesInForce()).toBe("age-1");
  });
});

describe("comparing and checking", () => {
  it("diffRules lists only what differs from the defaults", () => {
    const changed = withValue("", (v) => (v.GOLD_PER_CIVILIAN_AT_FULL_TAX = 70));
    expect(Object.keys(diffRules(changed))).toEqual(["GOLD_PER_CIVILIAN_AT_FULL_TAX"]);
  });

  it("checkRules refuses a value of the wrong kind or an unknown rule", () => {
    expect(checkRules({ GOLD_PER_CIVILIAN_AT_FULL_TAX: "lots" })).toHaveLength(1);
    expect(checkRules({ NO_SUCH_RULE: 1 })).toHaveLength(1);
    expect(checkRules({ WAR: { ...WAR, DAMAGE_BONUS: Number.NaN } })).toHaveLength(1);
    expect(checkRules(withValue("", () => {}))).toEqual([]);
  });
});

describe("rules outlive the code that wrote them", () => {
  it("a ruleset stored by older code still loads: renamed rules carried, unknown ones dropped", () => {
    const values = normalizeRules(oldRuleset);
    expect((values.WAR as { TRIBUTE_HOURS: number }).TRIBUTE_HOURS).toBe(24);
    expect("TRIBUTE_TURNS" in (values.WAR as object)).toBe(false);
    expect("RETIRED_RULE" in values).toBe(false);
    applyRules(values, "old-age");
    expect(WAR.TRIBUTE_HOURS).toBe(24);
  });

  it("a rule the stored ruleset lacks takes its default; a value of the wrong kind too", () => {
    const values = normalizeRules({ schema: 1, values: { GOLD_PER_CIVILIAN_AT_FULL_TAX: "x", WAR: { DAMAGE_BONUS: 3 } } });
    expect(values.GOLD_PER_CIVILIAN_AT_FULL_TAX).toBe(DEFAULT_RULES.GOLD_PER_CIVILIAN_AT_FULL_TAX);
    expect((values.WAR as { DAMAGE_BONUS: number; TRIBUTE_RATE: number }).DAMAGE_BONUS).toBe(3);
    expect((values.WAR as { TRIBUTE_RATE: number }).TRIBUTE_RATE).toBe(WAR.TRIBUTE_RATE);
    expect(Object.keys(values).sort()).toEqual(ruleNames());
  });
});

describe("text computed from the rules follows them", () => {
  it("descriptions, the command catalog and derived windows are rebuilt in place", async () => {
    const { ATTACK_MODE_INFO } = await import("./descriptions");
    const { CATALOG } = await import("../server/catalog");
    const before = ATTACK_MODE_INFO.revenge.tip;
    const held = ATTACK_MODE_INFO.revenge;
    applyRules(
      withValue("", (v) => {
        v.REVENGE_WINDOW_HOURS = 31;
        (v.CLAN_ORDERS as { OPEN_ASKS_EACH: number }).OPEN_ASKS_EACH = 9;
      }),
      "age-text",
    );
    expect(ATTACK_MODE_INFO.revenge).toBe(held); // same object, new words
    expect(ATTACK_MODE_INFO.revenge.tip).toMatch(/31 hours/);
    expect(ATTACK_MODE_INFO.revenge.tip).not.toBe(before);
    expect(JSON.stringify(CATALOG)).toMatch(/9 open requests at most/);
    const { REVENGE_WINDOW_TICKS: after } = await import("../engine/clanPolitics");
    expect(after).toBe(31 * 6);
    resetRules();
    expect(ATTACK_MODE_INFO.revenge.tip).toBe(before);
  });
});

describe("stored rulesets", () => {
  it("a ruleset whose tables come back with their keys reordered (as Postgres does) differs in nothing", () => {
    const shuffle = (v: unknown): unknown =>
      Array.isArray(v)
        ? v.map(shuffle)
        : v && typeof v === "object"
          ? Object.fromEntries(Object.entries(v as object).reverse().map(([k, x]) => [k, shuffle(x)]))
          : v;
    const stored = shuffle(JSON.parse(JSON.stringify(DEFAULT_RULES))) as Record<string, unknown>;
    expect(diffRules(normalizeRules({ schema: 1, values: stored }))).toEqual({});
  });
});
