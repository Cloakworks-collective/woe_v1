// AGES (spec/ages.md). The ages table: drafts, the open age, ended ones — each
// with its own frozen ruleset, its own world row and, once sealed, its page in
// the Annals.
//
// This module answers one question for every request: which age is in play,
// and what are its rules? `ageInPlay()` points the store at that age's world
// row and puts its ruleset in force before anything reads the world.
//
// Supabase when configured, a local file otherwise — like the world itself.

import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import {
  applyRules,
  changedPaths,
  currentRules,
  diffRules,
  rulesInForce,
  defaultRuleset,
  normalizeRules,
  RULESET_SCHEMA,
  type RuleValues,
  type Ruleset,
} from "../constants/rules";
import {
  getDb,
  LEGACY_WORLD_ID,
  loadWorld,
  setActiveWorld,
  type ArchivedAge,
  type World,
} from "./store";

export type AgeStatus = "draft" | "open" | "ended";

/** One change to a running age's rules, kept for the Codex. */
export interface Amendment {
  at: string; // ISO
  by: string;
  reason: string;
  changes: { path: string; from: unknown; to: unknown }[];
}

/** Choices made once, when an age opens, that are not rules. */
export interface AgeOpening {
  botPlan?: { bots?: number; botClans?: number; botClanSize?: number };
  /** Whether the Royal Charter is on sale in this age. Unset: closed for a
   *  beta, open otherwise. The admin flips it (spec/premium.md). */
  salesOpen?: boolean;
  /** Every verified player in this age holds the Charter, whatever they
   *  bought, including those who found later. The admin flips it. */
  charterForAll?: boolean;
}

export interface Age {
  id: string;
  /** 0 for a beta. A beta is never sealed into the Annals. */
  number: number;
  name: string;
  beta: boolean;
  status: AgeStatus;
  /** The world_docs row the age's world lives in; null while a draft. */
  worldId: string | null;
  rules: Ruleset;
  rulesVersion: number;
  amendments: Amendment[];
  opening: AgeOpening;
  /** The sealed page, once ended. Never for a beta. */
  annals: ArchivedAge | null;
  createdAt: string;
  openedAt: string | null;
  endedAt: string | null;
}

interface Row {
  id: string;
  number: number;
  name: string;
  beta: boolean;
  status: AgeStatus;
  world_id: string | null;
  rules: Ruleset;
  rules_version: number;
  amendments: Amendment[];
  opening: AgeOpening;
  annals: ArchivedAge | null;
  created_at: string;
  opened_at: string | null;
  ended_at: string | null;
}

const fromRow = (r: Row): Age => ({
  id: r.id,
  number: r.number,
  name: r.name,
  beta: r.beta,
  status: r.status,
  worldId: r.world_id,
  rules: r.rules,
  rulesVersion: r.rules_version,
  amendments: r.amendments ?? [],
  opening: r.opening ?? {},
  annals: r.annals ?? null,
  createdAt: r.created_at,
  openedAt: r.opened_at,
  endedAt: r.ended_at,
});

const toRow = (a: Age): Row => ({
  id: a.id,
  number: a.number,
  name: a.name,
  beta: a.beta,
  status: a.status,
  world_id: a.worldId,
  rules: a.rules,
  rules_version: a.rulesVersion,
  amendments: a.amendments,
  opening: a.opening,
  annals: a.annals,
  created_at: a.createdAt,
  opened_at: a.openedAt,
  ended_at: a.endedAt,
});

// ── The store ───────────────────────────────────────────────────────────────

const AGES_FILE = path.join(process.cwd(), "data", "ages.json");
/** Ages change rarely — on an admin's word — so a short memory is plenty. */
const CACHE_TTL_MS = 10_000;

const g = globalThis as unknown as { __woeAges?: Age[]; __woeAgesAt?: number; __woeAgesMissing?: boolean };

/** Thrown when the ages table has not been created yet (migration 0007). */
export class AgesSchemaMissing extends Error {}

export function invalidateAges(): void {
  g.__woeAges = undefined;
  g.__woeAgesAt = undefined;
}

export async function listAges(opts: { fresh?: boolean } = {}): Promise<Age[]> {
  if (!opts.fresh && g.__woeAges && Date.now() - (g.__woeAgesAt ?? 0) < CACHE_TTL_MS) return g.__woeAges;
  const sb = getDb();
  let ages: Age[];
  if (sb) {
    const { data, error } = await sb.from("ages").select("*").order("created_at", { ascending: true });
    if (error) {
      if (error.code === "PGRST205" || error.code === "42P01") throw new AgesSchemaMissing("ages: run migration 0007");
      throw new Error(`ages: ${error.message}`);
    }
    ages = (data as Row[]).map(fromRow);
  } else {
    try {
      ages = JSON.parse(fs.readFileSync(AGES_FILE, "utf8")) as Age[];
    } catch {
      ages = [];
    }
  }
  g.__woeAges = ages;
  g.__woeAgesAt = Date.now();
  return ages;
}

export async function getAge(id: string): Promise<Age | undefined> {
  return (await listAges({ fresh: true })).find((a) => a.id === id);
}

async function writeAge(age: Age): Promise<void> {
  const sb = getDb();
  if (sb) {
    const { error } = await sb.from("ages").upsert(toRow(age));
    if (error) throw new Error(`ages: ${error.message}`);
  } else {
    const ages = (await listAges({ fresh: true })).filter((a) => a.id !== age.id);
    ages.push(age);
    fs.mkdirSync(path.dirname(AGES_FILE), { recursive: true });
    fs.writeFileSync(AGES_FILE, JSON.stringify(ages, null, 1));
  }
  invalidateAges();
}

async function removeAge(id: string): Promise<void> {
  const sb = getDb();
  if (sb) {
    const { error } = await sb.from("ages").delete().eq("id", id);
    if (error) throw new Error(`ages: ${error.message}`);
  } else {
    const ages = (await listAges({ fresh: true })).filter((a) => a.id !== id);
    fs.mkdirSync(path.dirname(AGES_FILE), { recursive: true });
    fs.writeFileSync(AGES_FILE, JSON.stringify(ages, null, 1));
  }
  invalidateAges();
}

// ── Which age is in play ────────────────────────────────────────────────────

/** The open age; failing that the most recently ended one, whose world stays
 *  up — frozen, its final ladder browsable — until the next opens. */
export function ageInPlayOf(ages: Age[]): Age | undefined {
  const open = ages.find((a) => a.status === "open");
  if (open) return open;
  return ages
    .filter((a) => a.status === "ended" && a.worldId)
    .sort((a, b) => (b.endedAt ?? "").localeCompare(a.endedAt ?? ""))[0];
}

const rulesKey = (a: Age) => `${a.id}:v${a.rulesVersion}`;

/** Put an age's rules in force (a no-op when they already are). */
export function putAgeInForce(age: Age): void {
  applyRules(normalizeRules(age.rules), rulesKey(age));
}

/**
 * Point this process at the age in play: its world row and its rules. Called
 * before every world read. Returns the age, or undefined between ages (none
 * open, none to show) — the caller then serves an empty, closed world.
 *
 * The age that ran before the ages table existed is adopted on first sight:
 * an open age is written for the `main` world under the compiled rules, and
 * the pages of its Annals become ended ages of their own.
 */
export async function ageInPlay(legacyWorld: () => Promise<World | null>): Promise<Age | "legacy" | undefined> {
  let ages: Age[];
  try {
    ages = await listAges();
  } catch (e) {
    // Before migration 0007 the game runs as it always did: the `main` world,
    // the compiled rules.
    if (e instanceof AgesSchemaMissing) {
      if (!g.__woeAgesMissing) console.warn("[ages] the ages table is missing — run migration 0007");
      g.__woeAgesMissing = true;
      setActiveWorld(LEGACY_WORLD_ID);
      applyRules(null, null);
      return "legacy";
    }
    throw e;
  }
  if (ages.length === 0) ages = await adoptLegacy(legacyWorld);
  // Local play (no Supabase), first run: open an age at once so the game is
  // playable without the admin console. Never with Supabase, and never once
  // the ages file exists — deleting the last age must leave none open.
  if (ages.length === 0 && !getDb() && !fs.existsSync(AGES_FILE)) {
    const first = await createDraft({ name: "The First Dawn", beta: false });
    ages = [await markOpen(first, `world-${first.id}`)];
  }
  const age = ageInPlayOf(ages);
  if (!age) return undefined;
  setActiveWorld(age.worldId!);
  putAgeInForce(age);
  return age;
}

async function adoptLegacy(legacyWorld: () => Promise<World | null>): Promise<Age[]> {
  setActiveWorld(LEGACY_WORLD_ID);
  const world = await legacyWorld();
  if (!world) return [];
  const now = new Date().toISOString();
  for (const page of world.chronicleArchive ?? []) {
    await writeAge({
      ...blankAge(page.eraName, page.eraNumber),
      status: "ended",
      annals: page,
      createdAt: page.sealedAt,
      openedAt: page.sealedAt,
      endedAt: page.sealedAt,
    });
  }
  await writeAge({
    ...blankAge(world.meta.eraName, world.meta.eraNumber),
    status: "open",
    worldId: LEGACY_WORLD_ID,
    opening: world.meta.botPlan ? { botPlan: world.meta.botPlan } : {},
    createdAt: now,
    openedAt: now,
  });
  return listAges({ fresh: true });
}

function blankAge(name: string, number: number): Age {
  return {
    id: `age-${randomUUID().slice(0, 8)}`,
    number,
    name,
    beta: false,
    status: "draft",
    worldId: null,
    rules: defaultRuleset(),
    rulesVersion: 1,
    amendments: [],
    opening: {},
    annals: null,
    createdAt: new Date().toISOString(),
    openedAt: null,
    endedAt: null,
  };
}

// ── Drafts, opening, amending, ending, deleting ─────────────────────────────

/** The number the next sealed age takes: one past the highest non-beta age. */
/** Is the Royal Charter on sale in this age? */
export const salesOpen = (age: Age): boolean => age.opening.salesOpen ?? !age.beta;

/** Does everyone in this age hold the Charter? */
export const charterForAll = (age: Age | undefined): boolean => Boolean(age?.opening.charterForAll);

/** Turn "Charter for all" on or off for an age. */
export async function setCharterForAll(id: string, on: boolean): Promise<Age> {
  const age = await getAge(id);
  if (!age) throw new Error("No such age.");
  const next = { ...age, opening: { ...age.opening, charterForAll: on } };
  await writeAge(next);
  invalidateAges();
  return next;
}

/** The age that is open now, if any. */
export async function currentOpenAge(): Promise<Age | undefined> {
  return (await listAges()).find((a) => a.status === "open");
}

/** Open or close Charter sales in an age. */
export async function setSalesOpen(id: string, open: boolean): Promise<Age> {
  const age = await getAge(id);
  if (!age) throw new Error("No such age.");
  const next = { ...age, opening: { ...age.opening, salesOpen: open } };
  await writeAge(next);
  invalidateAges();
  return next;
}

export function nextAgeNumber(ages: Age[]): number {
  return Math.max(0, ...ages.filter((a) => !a.beta).map((a) => a.number)) + 1;
}

/** Start a draft from the defaults, or from another age's rules. */
export async function createDraft(opts: { name: string; beta: boolean; from?: Age }): Promise<Age> {
  const ages = await listAges({ fresh: true });
  const age: Age = {
    ...blankAge(opts.name, opts.beta ? 0 : nextAgeNumber(ages)),
    beta: opts.beta,
    rules: opts.from ? { schema: RULESET_SCHEMA, values: normalizeRules(opts.from.rules) } : defaultRuleset(),
    opening: opts.from ? structuredClone(opts.from.opening) : {},
  };
  await writeAge(age);
  return age;
}

export async function saveDraft(age: Age): Promise<void> {
  if (age.status !== "draft") throw new Error("Only a draft can be edited this way.");
  await writeAge(age);
}

/**
 * Change a running age's rules. Logged as an amendment (who, when, why, every
 * path that moved), the version bumped so every server picks it up on its next
 * read, and put in force here at once.
 */
export async function amendAge(id: string, values: RuleValues, reason: string, by = "admin"): Promise<Amendment> {
  const age = await getAge(id);
  if (!age || age.status !== "open") throw new Error("Only the open age can be amended.");
  if (!reason.trim()) throw new Error("Say why the rules are changing — players will read it in the Codex.");
  const before = normalizeRules(age.rules);
  const after = normalizeRules({ values: { ...before, ...values } });
  const changes = Object.keys(after).flatMap((n) =>
    changedPaths(n, after[n], before[n]).map((p) => ({ path: p, from: pick(before, p), to: pick(after, p) })),
  );
  if (changes.length === 0) throw new Error("Nothing changed.");
  const amendment: Amendment = { at: new Date().toISOString(), by, reason: reason.trim(), changes };
  age.rules = { schema: RULESET_SCHEMA, values: after };
  age.rulesVersion += 1;
  age.amendments = [...age.amendments, amendment];
  await writeAge(age);
  putAgeInForce(age);
  return amendment;
}

function pick(values: RuleValues, p: string): unknown {
  return p.split(".").reduce<unknown>((v, k) => (v && typeof v === "object" ? (v as Record<string, unknown>)[k] : undefined), values);
}

/** Mark a draft open, on its new world row. The caller writes the world. */
export async function markOpen(age: Age, worldId: string): Promise<Age> {
  const open = (await listAges({ fresh: true })).find((a) => a.status === "open");
  if (open) throw new Error(`${open.name} is still open. End it first.`);
  age.status = "open";
  age.worldId = worldId;
  age.openedAt = new Date().toISOString();
  age.rules = { schema: RULESET_SCHEMA, values: normalizeRules(age.rules) };
  await writeAge(age);
  return age;
}

/** Mark the open age ended, with its sealed page (none for a beta). */
export async function markEnded(age: Age, annals: ArchivedAge | null): Promise<void> {
  age.status = "ended";
  age.endedAt = new Date().toISOString();
  age.annals = age.beta ? null : annals;
  await writeAge(age);
}

export { removeAge };

/** Sealed ages, oldest first: the Annals. */
export async function sealedAnnals(): Promise<ArchivedAge[]> {
  try {
    return (await listAges())
      .filter((a) => a.status === "ended" && a.annals && !a.beta)
      .sort((a, b) => a.number - b.number)
      .map((a) => a.annals!);
  } catch (e) {
    if (e instanceof AgesSchemaMissing) return [];
    throw e;
  }
}

/**
 * The rules in play, for anything that runs the engine outside this process's
 * requests: the browser (calculators, previews, tooltips) and the bot server.
 * Only what differs from the compiled defaults travels — they have those.
 */
export async function rulesInPlay(): Promise<{ key: string | null; values: RuleValues }> {
  await ageInPlay(() => loadWorld({ forceReload: true }));
  const key = rulesInForce();
  return { key, values: key ? diffRules(currentRules()) : {} };
}
