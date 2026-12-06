"use client";

import { applyRules, rulesInForce, type RuleValues } from "@/lib/constants/rules";

/**
 * Puts the age's rules in force in the browser (spec/ages.md §3), so the
 * calculators, previews and tooltips that run the engine client-side charge
 * and show the age's numbers, not the compiled defaults. Rendered first in the
 * page, so it runs before any component that reads a rule. `values` holds only
 * what differs from the defaults.
 */
export function RulesInForce({ rulesKey, values }: { rulesKey: string | null; values: RuleValues }) {
  if (typeof window !== "undefined" && rulesInForce() !== rulesKey) {
    applyRules(rulesKey ? values : null, rulesKey);
  }
  return null;
}
