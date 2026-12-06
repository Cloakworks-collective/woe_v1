import { describe, expect, it } from "vitest";
import { ruleNames } from "./rules";
import { AREA_ORDER, RULE_AREAS } from "./ruleAreas";

describe("the knob screens' map of the rules", () => {
  it("places every rule in an area — run `python3 scripts/ruleAreas.py` after adding one", () => {
    const missing = ruleNames().filter((n) => !RULE_AREAS[n]);
    expect(missing).toEqual([]);
    for (const n of ruleNames()) expect(AREA_ORDER).toContain(RULE_AREAS[n]);
  });
});
