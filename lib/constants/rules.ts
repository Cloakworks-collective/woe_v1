// THE RULESET (spec/ages.md §3). Every rule an age may set, as one plain JSON
// object, and the means to put one in force.
//
// The engine keeps importing its rules by name. What changes is what the names
// hold: tables are rewritten IN PLACE (so every module holding a reference sees
// the change) and single numbers are reassigned through their file's setter
// (`export let` bindings follow the module's own). With nothing applied, the
// compiled values stand — which is why every existing test runs unchanged.
//
// What is NOT in a ruleset:
//   - the fixed shapes (FIXED below): turn length, the day and the hour, the
//     top research and building levels, the three troop tiers, the Wonder's top;
//   - values derived from rules (recomputed by each file's __derive*);
//   - computed text (`get does()`, `get desc()`): accessors are never
//     overwritten, so they always state the numbers in force.
//
// One ruleset is in force per process at a time. One age is open at a time
// (decided 2026-12-05); a second world running at once is a second deployment
// (spec/ages.md §11), with its own process.

import * as Balance from "./balance";
import { __deriveBalance, __setBalanceRule } from "./balance";
import { __deriveBattle, __setBattleRule } from "./battleBalance";
import { __deriveCovert, __setCovertRule } from "./covertBalance";
import { WAR_FOUNDRY_LADDER } from "./buildings";

/** Bumped when the SHAPE of a stored ruleset changes in a way `normalizeRules`
 *  must translate. Adding or retiring a rule does not need a bump. */
export const RULESET_SCHEMA = 1;

export type RuleValues = Record<string, unknown>;
export interface Ruleset {
  schema: number;
  values: RuleValues;
}

/** Shapes the art, the cron, the save format and the screens are built around.
 *  Changing one is a code change, never a knob. */
export const FIXED_RULES: ReadonlySet<string> = new Set([
  "TURN_MINUTES",
  "TICKS_PER_HOUR",
  "TURNS_PER_DAY",
  "MAX_FIELD_LEVEL",
  "MAX_BUILDING_LEVEL",
  "MAX_TIERED_LEVEL",
  "WONDER_MAX_LEVEL",
  "MESSAGE_MAX_CHARS",
]);

/** Computed from other rules by their own file; never stored. */
export const DERIVED_RULES: ReadonlySet<string> = new Set([
  "VACATION_TICKS_PER_ERA",
  "VACATION_REATTACK_COOLDOWN_TICKS",
  "VACATION_RETURN_SHIELD_MIN_TICKS",
  "VACATION_RETURN_SHIELD_TICKS",
  "ATTACK_HISTORY_TICKS",
]);

/** Rule tables kept outside the three balance files. */
const EXTRA_TABLES: Record<string, object> = { WAR_FOUNDRY_LADDER };

/** A rule's current value, read through the live module bindings. */
function live(name: string): unknown {
  if (name in EXTRA_TABLES) return EXTRA_TABLES[name];
  return (Balance as Record<string, unknown>)[name];
}

let names: string[] | null = null;
/** Every rule name, in a stable order. */
export function ruleNames(): string[] {
  if (names) return names;
  const out: string[] = [];
  for (const [k, v] of Object.entries(Balance)) {
    if (k.startsWith("__") || typeof v === "function") continue;
    if (FIXED_RULES.has(k) || DERIVED_RULES.has(k)) continue;
    out.push(k);
  }
  out.push(...Object.keys(EXTRA_TABLES));
  names = out.sort();
  return names;
}

/** A deep copy of plain data. Functions are kept as they are: a table rebuilt
 *  by `rebuiltOnRules` may hold them, and they are code, not rules. */
const clone = <T>(v: T): T =>
  v === undefined || typeof v === "function" ? v : (JSON.parse(JSON.stringify(v)) as T);

/** The rules in force right now, as plain data. */
export function currentRules(): RuleValues {
  const out: RuleValues = {};
  for (const n of ruleNames()) out[n] = clone(live(n));
  return out;
}

/** The compiled rules, captured once before anything is applied. The defaults
 *  the next age starts from. */
export const DEFAULT_RULES: RuleValues = Object.freeze(currentRules()) as RuleValues;

export const defaultRuleset = (): Ruleset => ({ schema: RULESET_SCHEMA, values: clone(DEFAULT_RULES) });

const isPlain = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Same kind of value: number with number, table with table, list with list. */
function sameKind(a: unknown, b: unknown): boolean {
  if (Array.isArray(a)) return Array.isArray(b);
  if (isPlain(a)) return isPlain(b);
  return typeof a === typeof b;
}

/**
 * Rewrite `target` to hold `source`, keeping its identity. Accessors are left
 * alone (they compute from other rules); keys the source lacks keep their
 * value; values of the wrong kind are ignored rather than trusted.
 */
function assignInPlace(target: Record<string, unknown> | unknown[], source: unknown): void {
  if (Array.isArray(target)) {
    if (!Array.isArray(source)) return;
    // Element by element, so an entry's accessors (and identity) survive.
    for (let i = 0; i < source.length; i++) {
      const tv = target[i];
      const sv = source[i];
      if (i < target.length && ((Array.isArray(tv) && Array.isArray(sv)) || (isPlain(tv) && isPlain(sv)))) {
        assignInPlace(tv as Record<string, unknown>, sv);
      } else target[i] = clone(sv);
    }
    target.length = source.length;
    return;
  }
  if (!isPlain(source)) return;
  for (const [key, sv] of Object.entries(source)) {
    const desc = Object.getOwnPropertyDescriptor(target, key);
    if (desc && (desc.get || desc.set)) continue;
    const tv = target[key];
    if (Array.isArray(tv) && Array.isArray(sv)) assignInPlace(tv, sv);
    else if (isPlain(tv) && isPlain(sv)) assignInPlace(tv, sv);
    else if (tv === undefined || sameKind(tv, sv) || tv === null || sv === null) target[key] = clone(sv);
  }
}

function setScalar(name: string, value: unknown): void {
  if (typeof value !== "number" || !Number.isFinite(value)) return;
  if (__setBalanceRule(name, value) || __setBattleRule(name, value) || __setCovertRule(name, value)) return;
}

type Hook = () => void;
const hooks: Hook[] = [];

/**
 * Run `fn` whenever the rules in force change. For values a module computes
 * from rules when it loads (text, lookup tables, limits): recompute them here,
 * in place. Not run at registration — the module computed them at load, from
 * the rules then in force.
 */
export function onRulesChange(fn: Hook): void {
  hooks.push(fn);
}

/** Keep `target` equal to `build()` under whatever rules are in force: built
 *  now, and rebuilt in place whenever they change. Returns `target`. */
export function rebuiltOnRules<T extends object>(build: () => T): T {
  const target = build();
  onRulesChange(() => assignInPlace(target as Record<string, unknown>, build()));
  return target;
}

let appliedKey: string | null = null;

/** Which ruleset is in force: the key it was applied under, or null for the
 *  compiled defaults. */
export const rulesInForce = (): string | null => appliedKey;

/**
 * Put a ruleset in force. `values` null (or a key of null) means the compiled
 * defaults. A rule the ruleset lacks falls back to its default, so a ruleset
 * written by older code still loads (see normalizeRules). Applying the same
 * key twice does nothing.
 */
export function applyRules(values: RuleValues | null, key: string | null = null): void {
  if (key !== null && key === appliedKey) return;
  if (key === null && values === null && appliedKey === null) return;
  const src = values ?? DEFAULT_RULES;
  for (const n of ruleNames()) {
    const want = n in src ? src[n] : DEFAULT_RULES[n];
    const cur = live(n);
    if (Array.isArray(cur) || isPlain(cur)) assignInPlace(cur as Record<string, unknown>, want);
    else setScalar(n, want);
  }
  __deriveBalance();
  __deriveBattle();
  __deriveCovert();
  appliedKey = values === null ? null : key;
  for (const h of hooks) h();
}

/** Back to the compiled rules. */
export const resetRules = (): void => applyRules(null, null);

/** Run `fn` under a ruleset, then put back what was in force. For tests and
 *  for previews; never across an await. */
export function withRules<T>(values: RuleValues, fn: () => T): T {
  const before = appliedKey === null ? null : currentRules();
  const beforeKey = appliedKey;
  applyRules(values, `with:${Math.random()}`);
  try {
    return fn();
  } finally {
    applyRules(before, beforeKey);
  }
}

/** JSON with object keys in a fixed order. Postgres stores JSON with its keys
 *  reordered, so a plain stringify would see a stored ruleset as changed
 *  everywhere. Arrays keep their order — that is part of the rule. */
export function stableJson(v: unknown): string {
  return JSON.stringify(v, (_k, x) =>
    x && typeof x === "object" && !Array.isArray(x)
      ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, (x as Record<string, unknown>)[k]]))
      : x,
  );
}
const json = stableJson;

/** The rules where `a` differs from `b` (by default, from the compiled
 *  defaults), as `a`'s values. Accessor-computed text never counts. */
export function diffRules(a: RuleValues, b: RuleValues = DEFAULT_RULES): RuleValues {
  const out: RuleValues = {};
  for (const n of ruleNames()) {
    if (!(n in a)) continue;
    if (json(stripComputed(n, a[n])) !== json(stripComputed(n, b[n]))) out[n] = a[n];
  }
  return out;
}

/** The paths that differ between two values of one rule, for display:
 *  `["WAR.TRIBUTE_HOURS"]`, `["SCORE"]` for a scalar. */
export function changedPaths(name: string, a: unknown, b: unknown, prefix = name): string[] {
  if (isPlain(a) && isPlain(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    return [...keys].flatMap((k) => changedPaths(name, a[k], b[k], `${prefix}.${k}`));
  }
  return json(a) === json(b) ? [] : [prefix];
}

/** A rule's value with the parts an accessor computes left out — what an
 *  editor should show, since those parts cannot be set. */
export function editableValue(name: string, v: unknown): unknown {
  return stripComputed(name, v);
}

/** The rules a running age keeps as they opened: they only mean anything at
 *  the start (spec/ages.md §12). Shown on the amend screens, not editable. */
export const OPENING_RULES: ReadonlySet<string> = new Set(["START", "LATE_START", "BOT_PLAN", "ONBOARDING"]);

/** Drop the values a ruleset carries only because an accessor printed them. */
function stripComputed(name: string, v: unknown): unknown {
  const cur = live(name);
  return strip(cur, v);
}
function strip(cur: unknown, v: unknown): unknown {
  if (Array.isArray(cur) && Array.isArray(v)) return v.map((x, i) => strip(cur[i], x));
  if (isPlain(cur) && isPlain(v)) {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) {
      const d = Object.getOwnPropertyDescriptor(cur, k);
      if (d && d.get) continue;
      out[k] = strip(cur[k], x);
    }
    return out;
  }
  return v;
}

/**
 * Rules OUTLIVE the code that wrote them. A stored ruleset may name a rule
 * since renamed or retired, or lack one added since. This turns whatever was
 * stored into values the current code can apply: renamed rules carried
 * across, unknown ones dropped, a value of the wrong kind replaced by the
 * default, missing ones filled from the defaults. A new rule's default must
 * reproduce the behaviour from before it existed.
 */
export function normalizeRules(stored: unknown): RuleValues {
  const raw = isPlain(stored) && isPlain(stored.values) ? (stored.values as RuleValues) : isPlain(stored) ? (stored as RuleValues) : {};
  const values: RuleValues = clone(raw);
  for (const rename of RENAMES) rename(values);
  const out: RuleValues = {};
  for (const n of ruleNames()) {
    const d = DEFAULT_RULES[n];
    const v = values[n];
    out[n] = v !== undefined && sameKind(d, v) ? mergeShape(d, v) : clone(d);
  }
  return out;
}

/** Keep a stored table's values, but in the default's shape: keys added to
 *  the code since come from the default. */
function mergeShape(d: unknown, v: unknown): unknown {
  if (isPlain(d) && isPlain(v)) {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(d)) out[k] = k in v && sameKind(d[k], v[k]) ? mergeShape(d[k], v[k]) : clone(d[k]);
    return out;
  }
  return clone(v);
}

/** Renames since rulesets were first stored. Each moves an old value to its
 *  new name in place. */
const RENAMES: ((v: RuleValues) => void)[] = [
  // 2026-12-05: reparations counted in hours, not turns.
  (v) => {
    const war = v.WAR;
    if (isPlain(war) && typeof war.TRIBUTE_TURNS === "number" && war.TRIBUTE_HOURS === undefined) {
      war.TRIBUTE_HOURS = war.TRIBUTE_TURNS / Balance.TICKS_PER_HOUR;
      delete war.TRIBUTE_TURNS;
    }
  },
];

/** A ruleset's values must be checked before they are stored: the same kind
 *  as each default, numbers finite. Returns the problems, empty when sound. */
export function checkRules(values: RuleValues): string[] {
  const problems: string[] = [];
  const walk = (path: string, d: unknown, v: unknown) => {
    if (v === undefined) return;
    if (!sameKind(d, v) && d !== null && v !== null) {
      problems.push(`${path}: expected ${Array.isArray(d) ? "a list" : isPlain(d) ? "a table" : typeof d}`);
      return;
    }
    if (typeof v === "number" && !Number.isFinite(v)) problems.push(`${path}: not a number`);
    if (isPlain(d) && isPlain(v)) for (const k of Object.keys(v)) walk(`${path}.${k}`, d[k], v[k]);
  };
  for (const n of Object.keys(values)) {
    if (!ruleNames().includes(n)) problems.push(`${n}: no such rule`);
    else walk(n, DEFAULT_RULES[n], values[n]);
  }
  const pass = values.EXAM_PASS_MARK;
  if (typeof pass === "number" && (pass < 0 || !Number.isInteger(pass))) problems.push("EXAM_PASS_MARK: a whole number of answers");
  return problems;
}
