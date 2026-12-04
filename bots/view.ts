// Readings off a briefing that more than one playbook needs. Pure functions:
// they decide nothing, they only measure.
//
// The briefing carries the ruler's own record whole (`b.self`), so these call
// the game's own rule functions where one exists, instead of repeating a
// formula here that would drift from the game's.

import { TURNS_PER_DAY } from "../lib/constants";
import {
  civilians,
  engineerCap,
  foodUpkeepPerTurn,
  guardStrength,
  level,
  military,
  popPerDay,
  productionRates,
  purseGold,
  purseRes,
  regularTroops,
  taxIncomePerTurn,
  vacantHousing,
  type Player,
  type Resource,
} from "../lib/engine";
import type { BuildingId } from "../lib/constants";
import type { Briefing, Ctx } from "./types";

export const RESOURCES: Resource[] = ["food", "wood", "stone", "ore"];
export const ARMS = ["footman", "archer", "cavalry"] as const;
export const TIERS = ["light", "medium", "heavy"] as const;
export const DAY = TURNS_PER_DAY;

/** The ruler's own record, as the game's rule functions take it. */
export const me = (b: Briefing): Player => b.self as unknown as Player;

export const tick = (b: Briefing): number => b.meta.tick;
export const gold = (b: Briefing): number => purseGold(me(b));
export const stock = (b: Briefing, r: Resource): number => purseRes(me(b), r);
export const lvl = (b: Briefing, id: BuildingId): number => level(me(b), id);

/** Food made less food eaten, per turn. Negative means the stock is shrinking. */
export function foodNet(b: Briefing): number {
  return (productionRates(me(b)).food ?? 0) - foodUpkeepPerTurn(me(b));
}

/** Turns of food left at the present rate; Infinity when it is growing. */
export function foodRunway(b: Briefing): number {
  const net = foodNet(b);
  return net >= 0 ? Infinity : stock(b, "food") / -net;
}

/** Food that must stay in the granary: half a day of eating. */
export function foodReserve(b: Briefing): number {
  return Math.ceil(foodUpkeepPerTurn(me(b)) * (DAY / 2));
}

/** Gold kept back from giving and gambling: an hour of taxes. */
export function goldReserve(b: Briefing): number {
  return Math.ceil(taxIncomePerTurn(me(b)) * 6);
}

export const freeBeds = (b: Briefing): number => vacantHousing(me(b));
export const settlersPerDay = (b: Briefing): number => popPerDay(me(b));
export const troops = (b: Briefing): number => military(me(b));
export const regulars = (b: Briefing): number => regularTroops(me(b));
export const guard = (b: Briefing): number => guardStrength(me(b));
export const people = (b: Briefing): number => civilians(me(b));
export const engineers = (b: Briefing): number => me(b).army.siegeEngineers;
export const engineerRoom = (b: Briefing): number => engineerCap(me(b)) - engineers(b);
export const stamina = (b: Briefing): number => me(b).army.stamina;

/** Revenges other rulers hold against this bot right now. */
export const revengesAgainst = (b: Briefing): number => b.revenges.against.length;
/** Those held by members of a clan the bot's clan is at war with. */
export const warRevengesAgainst = (b: Briefing): number => b.revenges.against.filter((r) => r.atWarWithUs).length;

export const inClan = (b: Briefing): boolean => b.clan !== null;
export const atWar = (b: Briefing): boolean => (b.clan?.wars.length ?? 0) > 0;
export const isLeader = (b: Briefing): boolean => b.clan?.leaderId === b.empire.id;
export const leadsBotClan = (b: Briefing): boolean => isLeader(b) && Boolean(b.clan?.isBotClan);
export const clockRunning = (b: Briefing): boolean => b.clock.clan.mine || b.clock.overlord.mine;
export const inPeace = (b: Briefing): boolean => tick(b) < b.time.peaceUntilTick;
export const shielded = (b: Briefing): boolean => b.empire.shieldedUntilTick !== null;

/** Enemy members: rulers in a clan this bot's clan is at war with. */
export function enemies(b: Briefing): { id: string; name: string; score: number; clanId: string }[] {
  return (b.clan?.wars ?? []).flatMap((w) => w.members.map((m) => ({ id: m.id, name: m.name, score: m.score, clanId: w.clanId })));
}

export const isEnemy = (b: Briefing, playerId: string): boolean => enemies(b).some((e) => e.id === playerId);
export const isClanmate = (b: Briefing, playerId: string): boolean => Boolean(b.clan?.members.some((m) => m.id === playerId));

/** A ruler in an allied clan. */
export function isAlly(b: Briefing, playerId: string): boolean {
  const row = b.ladder.find((r) => r.id === playerId);
  return Boolean(row?.clanId && b.clan?.allies.some((a) => a.clanId === row.clanId));
}

/** A ruler whose clan has a truce of any stage with ours. Bots do not break a truce. */
export function underTruce(b: Briefing, playerId: string): boolean {
  const row = b.ladder.find((r) => r.id === playerId);
  return Boolean(row?.clanId && b.clan?.wars.some((w) => w.clanId === row.clanId && w.truce !== "none"));
}

export const ladderRow = (b: Briefing, playerId: string) => b.ladder.find((r) => r.id === playerId);

/** The game day a tick falls in, for the daily caps. */
export const dayOf = (t: number): number => Math.floor(t / DAY);

/** Pick one of `items` with the session's own random numbers. */
export function pick<T>(ctx: Ctx, items: readonly T[]): T | undefined {
  return items.length ? items[Math.floor(ctx.rng() * items.length)] : undefined;
}

/**
 * Sworn to the same bot clan as this bot. They are friends from the first
 * tick, before either has joined: bots meant for one banner never raid each
 * other.
 */
export function swornTogether(b: Briefing, playerId: string): boolean {
  const mine = b.you.spokenFor;
  return Boolean(mine && ladderRow(b, playerId)?.spokenFor === mine);
}
