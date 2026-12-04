// Small tools every playbook file uses.

import type { Ctx, Playbook, PlaybookResult, Tier } from "../types";
import { did, NO } from "../types";
import { entry } from "./catalogue";

export { did, NO };

type Def = Omit<Playbook, "tier" | "group"> & { tier?: Tier };

/** Declare the playbooks of one group. `tier` defaults to "chosen". */
export function group(name: string, defs: Def[]): Playbook[] {
  return defs.map((d) => ({ tier: "chosen" as Tier, ...d, group: name }));
}

/**
 * Run several steps and report the ones that did something. A step returns a
 * note when it acted and nothing when it did not.
 */
export async function steps(ctx: Ctx, ...fns: ((ctx: Ctx) => Promise<string | void | null>)[]): Promise<PlaybookResult> {
  const notes: string[] = [];
  for (const f of fns) {
    if (ctx.act.spent) break;
    const note = await f(ctx);
    if (note) notes.push(note);
  }
  return notes.length ? did(notes.join("; ")) : NO;
}

/** A whole number from a brain's loose params, or the fallback. */
export function int(v: unknown, fallback = 0): number {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? n : fallback;
}
export const text = (v: unknown, fallback = ""): string => (typeof v === "string" && v ? v : fallback);

/** Clamp a "want" to 0–100. */
export const want = (n: number): number => Math.max(0, Math.min(100, Math.round(n)));

/**
 * Declare one playbook by its number. Its key, title, group, tier and summary
 * come from the catalogue, so the code, the guide and the LLM's menu cannot
 * disagree about what a playbook is called.
 */
export function play(
  id: number,
  body: { want(ctx: Ctx): number; run(ctx: Ctx, params?: Record<string, unknown>): Promise<PlaybookResult> },
): Playbook {
  return { ...entry(id), ...body };
}
