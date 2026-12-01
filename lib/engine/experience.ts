// Experience lives in the men (see EXPERIENCE in battleBalance.ts).
//
// Two things are kept here, and both are pure:
//
//   THE LEDGER. What a battle pays is capped against what the army already
//   knows; what it costs is the share of the veterans who did not come home.
//
//   RECRUITS. A regular is green for his first day. He is counted in the army
//   like any other, but he gets no veterancy, carries no experience, and is
//   worth no more to his killer than a sellsword.

import { EXPERIENCE, TICKS_PER_HOUR } from "../constants";
import type { Player, Tier, TroopType } from "./types";

type Army = Player["army"];

const KEY = { footman: "footmen", archer: "archers", cavalry: "cavalry" } as const;
const TYPES = ["footman", "archer", "cavalry"] as const;
const TIERS = ["light", "medium", "heavy"] as const;

// ── The ledger ──────────────────────────────────────────────────────────────

/** The most one battle can pay an army that already holds `points`. */
export function experienceCap(points: number): number {
  return Math.max(EXPERIENCE.CAP_FLOOR, EXPERIENCE.CAP_SHARE * Math.max(0, points));
}

/** The share of an army's experience that dies with `lost` of its `owned`
 *  veterans. Nothing, if it had no veterans to lose. */
export function experienceLostShare(lost: number, owned: number): number {
  return owned > 0 ? Math.min(1, Math.max(0, lost) / owned) : 0;
}

/**
 * A ledger after one battle. The dead are paid for out of what the army held
 * going in; only then is the battle's award added, so it is never taxed by the
 * battle that earned it. `gained` may be negative (a bully's matchup).
 */
export function settleLedger(points: number, gained: number, lost: number, owned: number): number {
  const kept = points * (1 - experienceLostShare(lost, owned));
  return Math.max(0, Math.round(kept + Math.min(experienceCap(points), gained)));
}

// ── Recruits ────────────────────────────────────────────────────────────────

/** How many of the army's regulars are still green, in all or of one kind. */
export function recruitsOf(army: Army, type?: TroopType, tier?: Tier): number {
  let n = 0;
  for (const g of army.recruits ?? []) {
    if ((!type || g.type === type) && (!tier || g.tier === tier)) n += g.count;
  }
  return n;
}

const lineOf = (army: Army, type?: TroopType): number => {
  let n = 0;
  for (const t of type ? [type] : TYPES) for (const tier of TIERS) n += army[KEY[t]][tier];
  return n;
};

/** Regulars of the battle line who have served their first day. */
export function veteransOf(army: Army): number {
  return Math.max(0, lineOf(army) - recruitsOf(army));
}

/**
 * The share of an arm (or of the whole line) that is veteran, 0–1. Veterancy
 * reaches only this much of it. An arm with no regulars of its own reads as 1:
 * its sellswords follow the army's banner, not a drill yard.
 */
export function veteranShare(army: Army, type?: TroopType): number {
  const known: TroopType | undefined = type && type in KEY ? type : undefined;
  const all = lineOf(army, known);
  if (all <= 0) return 1;
  return Math.max(0, all - recruitsOf(army, known)) / all;
}

/** Newly trained regulars join the group that comes of age on the same hour. */
export function addRecruits(army: Army, type: TroopType, tier: Tier, count: number, tick: number): void {
  if (count <= 0) return;
  const hour = Math.ceil(tick / TICKS_PER_HOUR) * TICKS_PER_HOUR;
  const readyAtTick = hour + EXPERIENCE.RECRUIT_HOURS * TICKS_PER_HOUR;
  const groups = (army.recruits ??= []);
  const same = groups.find((g) => g.type === type && g.tier === tier && g.readyAtTick === readyAtTick);
  if (same) same.count += count;
  else groups.push({ type, tier, count, readyAtTick });
}

/** Recruits whose day is done become veterans. Returns how many came of age. */
export function graduateRecruits(army: Army, tick: number): number {
  if (!army.recruits?.length) return 0;
  let grown = 0;
  army.recruits = army.recruits.filter((g) => {
    if (g.readyAtTick > tick) return true;
    grown += g.count;
    return false;
  });
  return grown;
}

/** Strike up to `count` recruits of one kind from the rolls, newest first.
 *  Returns how many were recruits; the rest of the count were veterans. */
export function removeRecruits(army: Army, type: TroopType, tier: Tier, count: number): number {
  let left = Math.max(0, Math.floor(count));
  const mine = (army.recruits ?? [])
    .filter((g) => g.type === type && g.tier === tier)
    .sort((a, b) => b.readyAtTick - a.readyAtTick);
  for (const g of mine) {
    const take = Math.min(g.count, left);
    g.count -= take;
    left -= take;
    if (left === 0) break;
  }
  army.recruits = (army.recruits ?? []).filter((g) => g.count > 0);
  return Math.floor(count) - left;
}

/**
 * Bury the dead. `before` is an army as it marched, `after` the same army with
 * its losses already taken off the counts. Within each arm and rank the fallen
 * are split between recruits and veterans as they stood in the ranks; the
 * recruits among them come off `after`'s rolls. Returns who fell.
 */
export function buryTheFallen(before: Army, after: Army): { veterans: number; recruits: number } {
  let veterans = 0;
  let recruits = 0;
  after.recruits = structuredClone(before.recruits ?? []);
  for (const type of TYPES) {
    for (const tier of TIERS) {
      const was = before[KEY[type]][tier];
      const now = after[KEY[type]][tier];
      const green = Math.min(was, recruitsOf(before, type, tier));
      const fell = Math.max(0, was - now);
      const greenFell = was > 0 ? Math.min(green, Math.round((fell * green) / was)) : 0;
      removeRecruits(after, type, tier, greenFell);
      // Nobody can be greener than the men left standing.
      const over = recruitsOf(after, type, tier) - now;
      if (over > 0) removeRecruits(after, type, tier, over);
      recruits += greenFell;
      veterans += fell - greenFell;
    }
  }
  if (after.recruits.length === 0) delete after.recruits;
  return { veterans, recruits };
}

/** Keep the rolls honest after anything else that thins the ranks. */
export function trimRecruits(army: Army): void {
  if (!army.recruits?.length) return;
  for (const type of TYPES) {
    for (const tier of TIERS) {
      const over = recruitsOf(army, type, tier) - army[KEY[type]][tier];
      if (over > 0) removeRecruits(army, type, tier, over);
    }
  }
}

/** For the screens: the next tick at which any recruit comes of age. */
export function nextGraduationTick(army: Army): number | undefined {
  const ticks = (army.recruits ?? []).map((g) => g.readyAtTick);
  return ticks.length ? Math.min(...ticks) : undefined;
}

