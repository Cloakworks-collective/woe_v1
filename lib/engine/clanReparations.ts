// What a beaten clan owes (spec/clans.md, "Winning a war").
//
// For a day after a war is won, every loser hands the winner a share of what
// their realm makes each turn. The share is measured against what the realm
// made when the war BEGAN as well as what it makes now, and whichever is more
// is what counts: standing the yards idle saves nobody anything.
//
// Pure. Who the payers are, and telling the world, is lib/server/clanWorld.ts.

import { TICKS_PER_HOUR, WAR } from "../constants";
import { productionRates } from "./reports";
import { foodUpkeepPerTurn, taxIncomePerTurn } from "./tick";
import {
  purseGold,
  purseRes,
  spendGold,
  spendRes,
  type Clan,
  type ClanResource,
  type Player,
  type Reparation,
  type Resource,
  type TurnYield,
  type WarResult,
} from "./types";

export const YIELD_KINDS: readonly ClanResource[] = ["gold", "food", "wood", "stone", "ore"];

const nothing = (): TurnYield => ({ gold: 0, food: 0, wood: 0, stone: 0, ore: 0 });

/** What a realm makes in one turn as it stands: its tax, and each harvest
 *  (food net of what its people eat, and never below nothing). */
export function turnYield(p: Player): TurnYield {
  const made = productionRates(p);
  return {
    gold: taxIncomePerTurn(p),
    food: Math.max(0, made.food - foodUpkeepPerTurn(p)),
    wood: made.wood,
    stone: made.stone,
    ore: made.ore,
  };
}

/** Write down what each of these members makes, on every war their clan is in.
 *  A member already on a war's book keeps the figure taken at its start. */
export function noteWarYields(clan: Clan, members: Player[], onlyWarWith?: string): void {
  for (const war of clan.wars) {
    if (onlyWarWith && war.clanId !== onlyWarWith) continue;
    const book = (war.ratesAtStart ??= {});
    for (const m of members) book[m.id] ??= turnYield(m);
  }
}

/** Reparations still running in the winner's books. */
export function liveReparations(winner: Clan, tick: number): Reparation[] {
  return (winner.reparations ?? []).filter((r) => r.endsAtTick > tick);
}

/** Open a day of reparations in the winner's books. Mutates `winner`. */
export function openReparation(
  winner: Clan,
  loser: Clan,
  payers: Record<string, TurnYield>,
  tick: number,
): Reparation {
  const r: Reparation = {
    fromClanId: loser.id,
    fromClanName: loser.name,
    endsAtTick: tick + WAR.TRIBUTE_HOURS * TICKS_PER_HOUR,
    payers,
    collected: nothing(),
  };
  winner.reparations = [...liveReparations(winner, tick), r];
  return r;
}

/** One turn's due: the share of what was made this turn, or of what the realm
 *  was held to when the war began, whichever is more. */
export function reparationDue(madeThisTurn: TurnYield, heldTo: TurnYield): TurnYield {
  const due = nothing();
  for (const k of YIELD_KINDS) {
    due[k] = Math.max(0, Math.floor(WAR.TRIBUTE_RATE * Math.max(madeThisTurn[k], heldTo[k] ?? 0)));
  }
  return due;
}

/**
 * Take one turn's due from a payer: loose goods first, then the vault, and no
 * more than there is. It goes into the winner's Storage even when that is
 * full. Mutates all three; returns what was actually paid.
 */
export function payReparation(payer: Player, winner: Clan, r: Reparation, due: TurnYield): TurnYield {
  const paid = nothing();
  for (const k of YIELD_KINDS) {
    const has = k === "gold" ? purseGold(payer) : purseRes(payer, k as Resource);
    const amount = Math.min(due[k], Math.max(0, Math.floor(has)));
    if (amount <= 0) continue;
    if (k === "gold") spendGold(payer, amount);
    else spendRes(payer, k as Resource, amount);
    winner.storage[k] += amount;
    r.collected[k] += amount;
    paid[k] = amount;
  }
  return paid;
}

/** Every reparation this ruler is paying, with the clan it is paid to. */
export function reparationsPaidBy(
  clans: Record<string, Clan>,
  playerId: string,
  tick: number,
): { to: Clan; reparation: Reparation }[] {
  const out: { to: Clan; reparation: Reparation }[] = [];
  for (const to of Object.values(clans)) {
    for (const reparation of liveReparations(to, tick)) {
      if (reparation.payers[playerId]) out.push({ to, reparation });
    }
  }
  return out;
}

/** Every reparation this clan owes, with the clan it is paid to. */
export function reparationsOwedBy(
  clans: Record<string, Clan>,
  clanId: string,
  tick: number,
): { to: Clan; reparation: Reparation }[] {
  const out: { to: Clan; reparation: Reparation }[] = [];
  for (const to of Object.values(clans)) {
    for (const reparation of liveReparations(to, tick)) {
      if (reparation.fromClanId === clanId) out.push({ to, reparation });
    }
  }
  return out;
}

/** The tick this clan's last reparation ends, or undefined if it owes none.
 *  Until then nobody joins it, leaves it or is removed from it, and none of
 *  those paying may go on vacation. */
export function reparationsEndAt(clans: Record<string, Clan>, clanId: string, tick: number): number | undefined {
  const ends = reparationsOwedBy(clans, clanId, tick).map((x) => x.reparation.endsAtTick);
  return ends.length ? Math.max(...ends) : undefined;
}

/** Put a finished war on a clan's roll, newest first. Mutates `clan`. */
export function noteWarResult(clan: Clan, result: WarResult): void {
  clan.warHistory = [result, ...(clan.warHistory ?? [])].slice(0, WAR.HISTORY_KEPT);
}

/** Who must answer for a defeat: the members now, and whoever left within
 *  WAR.LOSER_LOOKBACK_HOURS of it. */
export function losersOf(loser: Clan, tick: number): string[] {
  const since = tick - WAR.LOSER_LOOKBACK_HOURS * TICKS_PER_HOUR;
  const gone = (loser.departed ?? []).filter((d) => d.atTick >= since).map((d) => d.id);
  return [...new Set([...loser.members, ...gone])];
}
