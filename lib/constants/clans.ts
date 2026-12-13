// Clans — leadership, buildings, wars, churn (spec/clans.md).
// All numbers live in balance.ts — THE tuning file. What is here is derived:
// the shapes the engine and the screens read those numbers through.

import {
  CLAN_BEACON,
  CLAN_BUILD_COSTS,
  CLAN_STORAGE,
  CLAN_TAX,
  HALL,
  TRUST,
  WONDER_MAX_LEVEL,
  WONDER_REQUIRES_STORAGE,
} from "./balance";

export {
  ALLIANCE,
  CLAN_BEACON,
  CLAN_BUILDING_HEALTH_MULTIPLE,
  CLAN_FOUNDING_GOLD,
  CLAN_PINS,
  CLAN_REPORTS_KEPT,
  CLAN_REVENGES_PER_BOMBARD,
  CLAN_STORAGE,
  CLAN_TAX,
  WITHDRAW_MULTIPLE,
  HALL,
  OUTSIDE_AID,
  TRUCE,
  TRUST,
  WONDER_CLOCK_MIN_HEALTH,
  WONDER_DISCOUNT_PER_LEVEL,
  WONDER_MAX_LEVEL,
  WONDER_REQUIRES_STORAGE,
  WONDER_RESEARCH_DISCOUNT_PER_LEVEL,
  CLAN_REPAIR_COST_FACTOR,
  CLAN_BUILD_COSTS,
  WAR,
  CHURN,
  CHAT,
  MESSAGE_MAX_CHARS,
  CHAT_LIMITS,
  CLAN_MUTE_DAYS,
  AID_SCORE_BAND,
  AID_LEDGER_MULTIPLE,
  AID_SEED_ALLOWANCE,
} from "./balance";
import { rebuiltOnRules } from "./rules";

export type ClanWork = "storage" | "hall" | "wonder" | "beacon";
export const CLAN_WORKS: readonly ClanWork[] = ["storage", "hall", "wonder", "beacon"];

/** The highest level each work can reach. */
export const CLAN_WORK_MAX: Record<ClanWork, number> = rebuiltOnRules(() => ({
  storage: CLAN_STORAGE.MAX_LEVEL,
  hall: HALL.length,
  wonder: WONDER_MAX_LEVEL,
  beacon: CLAN_BEACON.MAX_LEVEL,
}));

/** Which of the three art stages a clan work wears at a given level, so the
 *  banner's holdings visibly grow as the pool is poured into them. Each work
 *  has its own ladder length (storage 1–10, hall 1–4, wonder 1–3). */
export function clanArtStage(which: ClanWork, level: number): 1 | 2 | 3 {
  if (which === "storage") return level >= 8 ? 3 : level >= 4 ? 2 : 1;
  if (which === "hall") return level >= 4 ? 3 : level >= 2 ? 2 : 1;
  return level >= 3 ? 3 : level >= 2 ? 2 : 1; // wonder and beacon: 1–3
}

/** Build costs per level (gold, each = wood/stone/ore) — the shape the engine
 *  and UI consume; the underlying numbers are CLAN_BUILD_COSTS in balance.ts. */
export const BUILD_COSTS = {
  storage: (level: number) => ({
    gold: CLAN_BUILD_COSTS.storagePerLevel.gold * level,
    each: CLAN_BUILD_COSTS.storagePerLevel.each * level,
  }),
  beacon: CLAN_BUILD_COSTS.beacon,
  hall: CLAN_BUILD_COSTS.hall,
  wonder: CLAN_BUILD_COSTS.wonder,
};

/** What it costs to raise a work TO `level`; null past its zenith. */
export function clanWorkCost(which: ClanWork, level: number): { gold: number; each: number } | null {
  if (level < 1 || level > CLAN_WORK_MAX[which]) return null;
  return which === "storage" ? BUILD_COSTS.storage(level) : (BUILD_COSTS[which][level] ?? null);
}

/** What a whole Clan Storage of this level holds of one resource, or of gold. */
export function clanStorageHolds(level: number, what: string): number {
  if (level <= 0) return 0;
  const deep = level >= CLAN_STORAGE.DEEP_FROM_LEVEL ? CLAN_STORAGE.DEEP_MULTIPLE : 1;
  const gold = what === "gold" ? CLAN_STORAGE.GOLD_MULTIPLE : 1;
  return CLAN_STORAGE.PER_LEVEL * level * deep * gold;
}

/** Hours of peacetime grace this clan's members get after war is declared on
 *  them: 6h with no Beacon, +6h a level, hard-capped. What the Beacon ADDS
 *  shrinks with its health; the free six hours never do. */
export function beaconGraceHours(beaconLevel: number, health = 1): number {
  return Math.min(
    CLAN_BEACON.MAX_GRACE_HOURS,
    CLAN_BEACON.BASE_GRACE_HOURS +
      CLAN_BEACON.GRACE_HOURS_PER_LEVEL * Math.max(0, beaconLevel) * health,
  );
}

/** The tax a ruler's untrustworthy points add to what they receive. */
export function trustTax(points: number): number {
  return Math.min(TRUST.TAX_CAP, Math.max(0, points) * TRUST.TAX_PER_POINT);
}

/** The Clan Storage level a Wonder level needs before it can be raised (0 for
 *  a level with no gate). The one place the gate table is read by level. */
export const wonderStorageNeed = (level: number): number =>
  (WONDER_REQUIRES_STORAGE as Record<number, number>)[level] ?? 0;

/** A whole Wonder's rate at each level, before health is counted. */
export const giftTaxAtWonder = (level: number): number =>
  CLAN_TAX.GIFT_BY_WONDER[Math.max(0, Math.min(CLAN_TAX.GIFT_BY_WONDER.length - 1, level))];
export const withdrawTaxAtWonder = (level: number): number =>
  CLAN_TAX.WITHDRAW - CLAN_TAX.WITHDRAW_OFF_PER_WONDER * Math.max(0, level);
