// Clan politics (spec/clans.md): alliance, war, truce and the revenges a clan
// is owed. Four stances between two banners, and the rules for moving from
// one to another.
//
//   neutral   the default
//   allied    members cannot strike each other; they share reports and aid
//   at war    blows land double once the defender's Beacon grace is spent
//   truce     two clans at war lay down arms: no blow for a day, and if none
//             lands for three, the war is over

import {
  ALLIANCE,
  CLAN_REVENGES_PER_BOMBARD,
  REVENGE_WINDOW_HOURS,
  TICKS_PER_HOUR,
  TRUCE,
  TRUST,
  TURNS_PER_DAY,
  WAR,
  beaconGraceHours,
} from "../constants";
import { isHighLeadership } from "./clanOps";
import {
  EngineError,
  type Clan,
  type ClanRevenge,
  type ClanTruce,
  type ClanWar,
  type TurnYield,
  type Player,
} from "./types";
import { onRulesChange } from "../constants/rules";

const HOUR = TICKS_PER_HOUR;
/** The revenge window in ticks — personal and clan revenge both use it. */
export let REVENGE_WINDOW_TICKS = REVENGE_WINDOW_HOURS * HOUR;
onRulesChange(() => {
  REVENGE_WINDOW_TICKS = REVENGE_WINDOW_HOURS * HOUR;
});

const hoursLeft = (untilTick: number, tick: number) => Math.max(1, Math.ceil((untilTick - tick) / HOUR));

function topOnly(clan: Clan, actorId: string, what: string): void {
  if (!isHighLeadership(clan, actorId)) {
    throw new EngineError("rank", `Only the Leader or the Vice may ${what}`);
  }
}

// ── Revenges ────────────────────────────────────────────────────────────────

/** Does `holder` still have a revenge to take on `on`? */
export function holdsRevenge(holder: Player, on: Player, tick: number): boolean {
  return (
    !holder.revengeUsed.includes(on.id) &&
    holder.recentAttackers.some((a) => a.playerId === on.id && tick - a.tick <= REVENGE_WINDOW_TICKS)
  );
}

/** The live revenge this clan holds against another banner, if any. */
export function clanRevengeAgainst(clan: Clan | undefined, againstClanId: string, tick: number): ClanRevenge | undefined {
  const r = clan?.clanRevenges?.[againstClanId];
  return r && r.strikes > 0 && tick <= r.expiresAtTick ? r : undefined;
}

/** May this member deliver one of their clan's revenges against that banner? */
export function mayDeliverClanRevenge(clan: Clan | undefined, againstClanId: string, playerId: string, tick: number): boolean {
  return !!clanRevengeAgainst(clan, againstClanId, tick)?.memberSnapshot.includes(playerId);
}

/** A work was bombarded: the clan is owed its revenges, deliverable by anyone
 *  who was a member when the stones fell. Never more than the full count held. */
export function grantClanRevenge(clan: Clan, againstClanId: string, tick: number): void {
  (clan.clanRevenges ??= {})[againstClanId] = {
    memberSnapshot: [...clan.members],
    expiresAtTick: tick + REVENGE_WINDOW_TICKS,
    strikes: CLAN_REVENGES_PER_BOMBARD,
  };
}

/** One of the clan's revenges has been delivered. */
export function spendClanRevenge(clan: Clan, againstClanId: string): void {
  const r = clan.clanRevenges?.[againstClanId];
  if (!r) return;
  r.strikes -= 1;
  if (r.strikes <= 0) delete clan.clanRevenges![againstClanId];
}

/** Is any revenge still owed between the members of two clans, either way? */
export function revengesOwedBetween(
  a: Clan,
  b: Clan,
  players: Record<string, Player>,
  tick: number,
): boolean {
  if (clanRevengeAgainst(a, b.id, tick) || clanRevengeAgainst(b, a.id, tick)) return true;
  const ours = a.members.map((id) => players[id]).filter(Boolean);
  const theirs = b.members.map((id) => players[id]).filter(Boolean);
  return ours.some((p) => theirs.some((q) => holdsRevenge(p, q, tick) || holdsRevenge(q, p, tick)));
}

// ── Alliance ────────────────────────────────────────────────────────────────
//
// Stored on `Clan.friendly`, mutual by construction. Members of allied clans
// cannot strike each other at all. Ending one takes a day to stop binding, so
// "end it and attack a second later" is not a way round the promise.

export type Bond = "none" | "allied" | "ending";

export function bond(a: Clan | undefined, b: Clan | undefined, tick: number): Bond {
  if (!a || !b || a.id === b.id) return "none";
  if (!(a.friendly ?? []).includes(b.id) || !(b.friendly ?? []).includes(a.id)) return "none";
  const ends = a.allianceEndsAtTick?.[b.id] ?? b.allianceEndsAtTick?.[a.id];
  if (ends === undefined) return "allied";
  return tick < ends ? "ending" : "none";
}

/** Allied in full: they share reports and may send each other aid. */
export function areAllied(a: Clan | undefined, b: Clan | undefined, tick: number): boolean {
  return bond(a, b, tick) === "allied";
}

/** Bound not to strike each other: allied, or an alliance still running out. */
export function swornPeace(a: Clan | undefined, b: Clan | undefined, tick: number): boolean {
  return bond(a, b, tick) !== "none";
}

/** The tick an ending alliance stops binding, or undefined. */
export function allianceEndsAt(a: Clan, b: Clan): number | undefined {
  return a.allianceEndsAtTick?.[b.id] ?? b.allianceEndsAtTick?.[a.id];
}

/** Alliances that still count against the limit: sealed, or not yet run out. */
function bondsHeld(clan: Clan, tick: number): number {
  return (clan.friendly ?? []).filter((id) => (clan.allianceEndsAtTick?.[id] ?? Infinity) > tick).length;
}

/** A standing offer from `fromClanId` awaiting this clan's answer. */
export function allianceOfferFrom(clan: Clan, fromClanId: string): boolean {
  return (clan.allianceOffers ?? []).some((o) => o.fromClanId === fromClanId);
}

/** Why these two cannot ally right now, or null. `revengesOwed` comes from
 *  `revengesOwedBetween`: the engine here sees clans, not their members. */
function allianceBar(clan: Clan, target: Clan, tick: number, revengesOwed: boolean): string | null {
  if (clan.id === target.id) return "You cannot ally with yourself";
  const b = bond(clan, target, tick);
  if (b === "allied") return "You are already allied";
  if (b === "ending") return "Your old alliance with them has not yet run out";
  if (atWar(clan, target)) return "You are at war with them. Make peace first";
  const barred = Math.max(clan.noAllianceUntilTick?.[target.id] ?? 0, target.noAllianceUntilTick?.[clan.id] ?? 0);
  if (barred > tick) {
    return `You fought them too lately. No alliance for another ${hoursLeft(barred, tick)} hours`;
  }
  if (bondsHeld(clan, tick) >= ALLIANCE.MAX) return `Your clan already holds ${ALLIANCE.MAX} alliances`;
  if (bondsHeld(target, tick) >= ALLIANCE.MAX) return `${target.name} already holds ${ALLIANCE.MAX} alliances`;
  if (revengesOwed) return "Revenges are still owed between your members and theirs. Let them be spent first";
  return null;
}

export function offerAlliance(
  clanIn: Clan,
  targetIn: Clan,
  actorId: string,
  tick: number,
  revengesOwed = false,
): { clan: Clan; target: Clan } {
  topOnly(clanIn, actorId, "offer an alliance");
  const bar = allianceBar(clanIn, targetIn, tick, revengesOwed);
  if (bar) throw new EngineError("ally", bar);
  if (allianceOfferFrom(targetIn, clanIn.id)) throw new EngineError("ally", "Your offer already stands with them");
  // They offered US first: taking the offer is accepting it, not trading
  // letters forever.
  if (allianceOfferFrom(clanIn, targetIn.id)) {
    return acceptAlliance(clanIn, targetIn, actorId, tick, revengesOwed);
  }
  const clan = structuredClone(clanIn);
  const target = structuredClone(targetIn);
  (target.allianceOffers ??= []).push({ fromClanId: clan.id, byId: actorId, atTick: tick });
  return { clan, target };
}

/** Accept a standing offer. Writes BOTH lists, so the pact is never half-signed. */
export function acceptAlliance(
  clanIn: Clan,
  otherIn: Clan,
  actorId: string,
  tick: number,
  revengesOwed = false,
): { clan: Clan; target: Clan } {
  topOnly(clanIn, actorId, "accept an alliance");
  if (!allianceOfferFrom(clanIn, otherIn.id)) throw new EngineError("ally", "They have made you no offer");
  const bar = allianceBar(clanIn, otherIn, tick, revengesOwed);
  if (bar) throw new EngineError("ally", bar);
  const clan = structuredClone(clanIn);
  const target = structuredClone(otherIn);
  for (const [x, y] of [[clan, target], [target, clan]] as const) {
    x.allianceOffers = (x.allianceOffers ?? []).filter((o) => o.fromClanId !== y.id);
    x.friendly = [...new Set([...(x.friendly ?? []), y.id])];
    if (x.allianceEndsAtTick) delete x.allianceEndsAtTick[y.id];
  }
  return { clan, target };
}

/** Turn an offer down. No memory kept — they may ask again. */
export function declineAlliance(clanIn: Clan, fromClanId: string, actorId: string): Clan {
  topOnly(clanIn, actorId, "answer an alliance offer");
  if (!allianceOfferFrom(clanIn, fromClanId)) throw new EngineError("ally", "No such offer");
  const clan = structuredClone(clanIn);
  clan.allianceOffers = (clan.allianceOffers ?? []).filter((o) => o.fromClanId !== fromClanId);
  return clan;
}

/**
 * End an alliance. Either side may, at any time. What is shared stops at once;
 * the bar on striking each other holds for ALLIANCE.ENDING_HOURS more.
 */
export function endAlliance(
  clanIn: Clan,
  otherIn: Clan,
  actorId: string,
  tick: number,
): { clan: Clan; target: Clan; endsAtTick: number } {
  topOnly(clanIn, actorId, "end an alliance");
  const b = bond(clanIn, otherIn, tick);
  if (b === "none") throw new EngineError("ally", "You are not allied with them");
  if (b === "ending") throw new EngineError("ally", "That alliance is already ending");
  const clan = structuredClone(clanIn);
  const target = structuredClone(otherIn);
  const endsAtTick = tick + ALLIANCE.ENDING_HOURS * HOUR;
  (clan.allianceEndsAtTick ??= {})[target.id] = endsAtTick;
  (target.allianceEndsAtTick ??= {})[clan.id] = endsAtTick;
  return { clan, target, endsAtTick };
}

/** Clear away alliances whose notice has run out. Returns the banners dropped. */
export function settleAlliances(clan: Clan, tick: number): string[] {
  const done = Object.entries(clan.allianceEndsAtTick ?? {})
    .filter(([, ends]) => ends <= tick)
    .map(([id]) => id);
  for (const id of done) {
    clan.friendly = (clan.friendly ?? []).filter((f) => f !== id);
    delete clan.allianceEndsAtTick![id];
  }
  return done;
}

// ── War ─────────────────────────────────────────────────────────────────────

export function atWar(a: Clan | undefined, b: Clan | undefined): boolean {
  if (!a || !b) return false;
  return a.wars.some((w) => w.clanId === b.id);
}

/** This clan's book on its war with another banner. */
export function warWith(clan: Clan | undefined, otherId: string): ClanWar | undefined {
  return clan?.wars.find((w) => w.clanId === otherId);
}

/** Write the same change to both sides' book on their war. */
function onBoth(a: Clan, b: Clan, change: (w: ClanWar) => void): void {
  const wa = warWith(a, b.id);
  const wb = warWith(b, a.id);
  if (wa) change(wa);
  if (wb) change(wb);
}

/** Hours of peacetime grace this clan's members enjoy after a declaration. */
function warGraceTicks(clan: Clan): number {
  return beaconGraceHours(clan.buildings.beaconLevel ?? 0, clan.buildings.integrity.beacon ?? 1) * HOUR;
}

/**
 * Have wartime rules — double damage, 100% loot, double sabotage, and the
 * right to bombard clan works — come into force for a blow struck against
 * `defender`?
 *
 * Formally at war is not enough. The DEFENDER's Beacon decides, measured from
 * the declaration, so a clan with taller Beacons than its enemy gets a genuine
 * one-sided window. A clan that broke a truce has thrown its grace away.
 *
 * A war carrying no `declaredAtTick` predates Beacons; treat it as long hot.
 */
export function warIsHot(attacker: Clan | undefined, defender: Clan | undefined, tick: number): boolean {
  if (!attacker || !defender) return false;
  const war = warWith(attacker, defender.id);
  if (!war) return false;
  if (war.graceForfeitClanId === defender.id) return true;
  if (war.declaredAtTick === undefined) return true;
  return tick >= war.declaredAtTick + warGraceTicks(defender);
}

/** The tick the defender's grace ends, for the screens. */
export function warHotAtTick(attacker: Clan, defender: Clan): number | undefined {
  const war = warWith(attacker, defender.id);
  if (!war || war.declaredAtTick === undefined || war.graceForfeitClanId === defender.id) return undefined;
  return war.declaredAtTick + warGraceTicks(defender);
}

/**
 * Declare war. BOTH clans get the war entry, with the SAME `declaredAtTick`:
 * the Beacon grace is measured from it and either side may be the one attacked.
 */
export function declareWar(clanIn: Clan, targetIn: Clan, tick: number): { clan: Clan; target: Clan } {
  if (clanIn.id === targetIn.id) throw new EngineError("war", "You cannot declare war on yourself");
  if (atWar(clanIn, targetIn)) throw new EngineError("war", "Already at war");
  if (swornPeace(clanIn, targetIn, tick)) {
    throw new EngineError(
      "ally",
      `${targetIn.name} is your ally. End the alliance and wait out its ${ALLIANCE.ENDING_HOURS} hours before you declare.`,
    );
  }
  const barred = Math.max(clanIn.noWarUntilTick[targetIn.id] ?? 0, targetIn.noWarUntilTick[clanIn.id] ?? 0);
  if (barred > tick) {
    throw new EngineError("peace", `Peace was made too lately. No new war for another ${hoursLeft(barred, tick)} hours.`);
  }
  const clan = structuredClone(clanIn);
  const target = structuredClone(targetIn);
  const entry = { regularKills: 0, regularLosses: 0, declaredAtTick: tick, lastBloodTick: tick };
  clan.wars.push({ clanId: target.id, ...entry });
  target.wars.push({ clanId: clan.id, ...entry });
  // An offer of friendship does not survive a declaration.
  clan.allianceOffers = (clan.allianceOffers ?? []).filter((o) => o.fromClanId !== target.id);
  target.allianceOffers = (target.allianceOffers ?? []).filter((o) => o.fromClanId !== clan.id);
  return { clan, target };
}

/** However a war ends, the same two doors shut behind it for a while. */
function closeWar(a: Clan, b: Clan, tick: number): void {
  a.wars = a.wars.filter((w) => w.clanId !== b.id);
  b.wars = b.wars.filter((w) => w.clanId !== a.id);
  const noWar = tick + WAR.NO_REDECLARE_HOURS * HOUR;
  const noAlly = tick + ALLIANCE.AFTER_WAR_DAYS * TURNS_PER_DAY;
  for (const [x, y] of [[a, b], [b, a]] as const) {
    x.noWarUntilTick[y.id] = noWar;
    (x.noAllianceUntilTick ??= {})[y.id] = noAlly;
  }
}

/** A war with a winner: the record, and the loser's victory clocks frozen. */
function awardWar(winner: Clan, loser: Clan, tick: number): void {
  closeWar(winner, loser, tick);
  winner.warRecord.wins += 1;
  loser.warRecord.losses += 1;
  loser.clockFrozenUntilTick = tick + WAR.NO_REDECLARE_HOURS * HOUR;
}

/**
 * A war nobody is fighting should not sit on the books forever. If no blow has
 * landed between the two clans for WAR.STALE_HOURS it ends in peace: no winner,
 * no loser, nothing on either record. A truce, agreed or running, is not quiet
 * of that kind and stops this clock.
 *
 * Not every war needs a victor. The only way to win one is to be
 * WAR.NET_REGULAR_KILLS_TO_WIN ahead.
 */
export function lapseStaleWar(aIn: Clan, bIn: Clan, tick: number): { a: Clan; b: Clan; lapsed: boolean } {
  const a = structuredClone(aIn);
  const b = structuredClone(bIn);
  const wa = warWith(a, b.id);
  if (!wa) return { a, b, lapsed: false };
  const stage = wa.truce?.state;
  if (stage === "queued" || stage === "on") return { a, b, lapsed: false };

  // Either side's record of the last blow keeps the war alive.
  const lastBlood = Math.max(wa.lastBloodTick ?? 0, warWith(b, a.id)?.lastBloodTick ?? 0);
  if (tick - lastBlood < WAR.STALE_HOURS * HOUR) return { a, b, lapsed: false };
  closeWar(a, b, tick);
  return { a, b, lapsed: true };
}

/** How a war stood at the moment it was won. */
export interface WarEnd {
  /** Regulars the winner killed in its attacks, and the loser in its own. */
  kills: number;
  losses: number;
  /** What each loser's realm made a turn when the war began, where known. */
  loserRates: Record<string, TurnYield>;
}

/**
 * An attack by a member of `ours` on a member of `theirs` killed this many of
 * their regulars. Only ATTACKING kills are scored: what a defender kills at
 * his own wall is on nobody's tally, so a clan cannot win a war by being
 * charged at. Returns `won` when the attacker's clan is far enough ahead.
 */
export function recordWarKills(
  oursIn: Clan,
  theirsIn: Clan,
  kills: number,
  tick: number,
): { ours: Clan; theirs: Clan; won?: WarEnd } {
  const ours = structuredClone(oursIn);
  const theirs = structuredClone(theirsIn);
  const w1 = warWith(ours, theirs.id);
  if (!w1) throw new EngineError("war", "Not at war");
  // A war from an old save may be on one side's book only. Wars are mutual:
  // write the missing half rather than refuse the blow.
  if (!warWith(theirs, ours.id)) {
    theirs.wars.push({ clanId: ours.id, regularKills: 0, regularLosses: 0, declaredAtTick: w1.declaredAtTick });
  }
  const w2 = warWith(theirs, ours.id)!;
  w1.regularKills += kills;
  w2.regularLosses += kills;
  // Blood keeps the war alive — the stale clock restarts from here.
  w1.lastBloodTick = tick;
  w2.lastBloodTick = tick;

  if (w1.regularKills - w1.regularLosses < WAR.NET_REGULAR_KILLS_TO_WIN) return { ours, theirs };
  const won: WarEnd = { kills: w1.regularKills, losses: w1.regularLosses, loserRates: w2.ratesAtStart ?? {} };
  awardWar(ours, theirs, tick);
  return { ours, theirs, won };
}

// ── Truce ───────────────────────────────────────────────────────────────────
//
// Only two clans at war can make one. One side offers, the other accepts. It
// cannot begin while a revenge is owed between their members, so it waits in a
// queue: no new fight may start, and only those with a revenge between them
// may go on striking each other. Once the last revenge is spent it begins.
//
//   hours 0–24    no blow can land
//   hours 24–72   a blow can land, and the first one ends the truce
//   hour 72       the war is over: no winner, nothing on either record

export type TruceStage = "none" | "offered" | "queued" | "hard" | "soft";

export function truceBetween(a: Clan | undefined, b: Clan | undefined): ClanTruce | undefined {
  return b ? warWith(a, b.id)?.truce : undefined;
}

export function truceStage(a: Clan | undefined, b: Clan | undefined, tick: number): TruceStage {
  const t = truceBetween(a, b);
  if (!t) return "none";
  if (t.state !== "on") return t.state;
  return tick - t.atTick < TRUCE.HARD_HOURS * HOUR ? "hard" : "soft";
}

/** The tick at which the current stage of a truce ends, for the screens. */
export function truceStageEndsAt(a: Clan, b: Clan, tick: number): number | undefined {
  const t = truceBetween(a, b);
  if (!t) return undefined;
  if (t.state === "queued") return t.atTick + TRUCE.QUEUE_HOURS * HOUR;
  if (t.state !== "on") return undefined;
  const hard = t.atTick + TRUCE.HARD_HOURS * HOUR;
  return tick < hard ? hard : t.atTick + TRUCE.TOTAL_HOURS * HOUR;
}

/** Offer a truce, or accept theirs if they have offered one already. */
export function offerTruce(
  clanIn: Clan,
  otherIn: Clan,
  actorId: string,
  tick: number,
  revengesOwed: boolean,
): { clan: Clan; other: Clan; state: ClanTruce["state"] } {
  topOnly(clanIn, actorId, "offer a truce");
  const war = warWith(clanIn, otherIn.id);
  if (!war) throw new EngineError("war", "A truce is made between clans at war, and you are not at war with them");
  if ((war.truceBarredUntilTick ?? 0) > tick) {
    throw new EngineError(
      "truce",
      `A truce was broken in this war. No new one for another ${hoursLeft(war.truceBarredUntilTick!, tick)} hours.`,
    );
  }
  if (war.truce) {
    if (war.truce.state === "offered" && war.truce.byClanId === otherIn.id) {
      return acceptTruce(clanIn, otherIn, actorId, tick, revengesOwed);
    }
    throw new EngineError("truce", war.truce.state === "offered" ? "Your offer already stands with them" : "A truce is already agreed");
  }
  const clan = structuredClone(clanIn);
  const other = structuredClone(otherIn);
  onBoth(clan, other, (w) => (w.truce = { state: "offered", byClanId: clan.id, atTick: tick }));
  return { clan, other, state: "offered" };
}

/** Accept their offer. It begins at once, or waits on the last revenges. */
export function acceptTruce(
  clanIn: Clan,
  otherIn: Clan,
  actorId: string,
  tick: number,
  revengesOwed: boolean,
): { clan: Clan; other: Clan; state: ClanTruce["state"] } {
  topOnly(clanIn, actorId, "accept a truce");
  const t = truceBetween(clanIn, otherIn);
  if (!t || t.state !== "offered" || t.byClanId !== otherIn.id) {
    throw new EngineError("truce", "They have offered you no truce");
  }
  const clan = structuredClone(clanIn);
  const other = structuredClone(otherIn);
  const state = revengesOwed ? "queued" : "on";
  onBoth(clan, other, (w) => (w.truce = { state, byClanId: t.byClanId, atTick: tick }));
  return { clan, other, state };
}

/** Refuse their offer, or take back your own. Only an offer can be dropped:
 *  an agreed truce is ended by breaking it. */
export function dropTruceOffer(clanIn: Clan, otherIn: Clan, actorId: string): { clan: Clan; other: Clan } {
  topOnly(clanIn, actorId, "answer a truce");
  if (truceBetween(clanIn, otherIn)?.state !== "offered") throw new EngineError("truce", "No truce is on offer");
  const clan = structuredClone(clanIn);
  const other = structuredClone(otherIn);
  onBoth(clan, other, (w) => delete w.truce);
  return { clan, other };
}

export type TruceTurn = "started" | "lapsed" | "peace";

/**
 * Move a truce on with the clock. A queued one begins when the last revenge is
 * spent, or lapses if it has waited too long; a running one, unbroken to the
 * end, closes the war.
 */
export function settleTruce(
  aIn: Clan,
  bIn: Clan,
  tick: number,
  revengesOwed: boolean,
): { a: Clan; b: Clan; turn?: TruceTurn } {
  const t = truceBetween(aIn, bIn);
  if (!t || t.state === "offered") return { a: aIn, b: bIn };
  const a = structuredClone(aIn);
  const b = structuredClone(bIn);
  if (t.state === "queued") {
    if (!revengesOwed) {
      onBoth(a, b, (w) => (w.truce = { ...t, state: "on", atTick: tick }));
      return { a, b, turn: "started" };
    }
    if (tick - t.atTick < TRUCE.QUEUE_HOURS * HOUR) return { a: aIn, b: bIn };
    onBoth(a, b, (w) => {
      delete w.truce;
      w.lastBloodTick = tick;
    });
    return { a, b, turn: "lapsed" };
  }
  if (tick - t.atTick < TRUCE.TOTAL_HOURS * HOUR) return { a: aIn, b: bIn };
  closeWar(a, b, tick);
  return { a, b, turn: "peace" };
}

/**
 * A blow landed in the open half of a truce. The truce is over and the war
 * resumes from this moment: the breaker's clan is marked, has thrown away its
 * Beacon grace, and may make no new truce in this war for a week. The other
 * side's grace starts afresh.
 */
export function breakTruce(breakerIn: Clan, otherIn: Clan, tick: number): { breaker: Clan; other: Clan } {
  const breaker = structuredClone(breakerIn);
  const other = structuredClone(otherIn);
  onBoth(breaker, other, (w) => {
    delete w.truce;
    w.declaredAtTick = tick;
    w.lastBloodTick = tick;
    w.graceForfeitClanId = breaker.id;
    w.truceBarredUntilTick = tick + TRUCE.AFTER_BREAK_DAYS * TURNS_PER_DAY;
  });
  breaker.trustPoints = (breaker.trustPoints ?? 0) + TRUST.CLAN_POINTS_PER_BREAK;
  return { breaker, other };
}

// ── May this blow land? ─────────────────────────────────────────────────────

/**
 * What stands between a member of one clan and a blow against a member of
 * another: an alliance, or a truce. `duel` is true when a revenge is owed
 * between these two rulers, either way.
 *
 *   refuse        the blow cannot be struck, and why
 *   breaksTruce   it can, and it ends the truce
 */
export function strikeBar(
  attacker: Clan | undefined,
  defender: Clan | undefined,
  tick: number,
  duel: boolean,
): { refuse?: string; breaksTruce: boolean } {
  const free = { breaksTruce: false };
  if (!attacker || !defender || attacker.id === defender.id) return free;
  const b = bond(attacker, defender, tick);
  if (b === "allied") {
    return { ...free, refuse: `${defender.name} is your ally. Allied clans cannot strike each other.` };
  }
  if (b === "ending") {
    return {
      ...free,
      refuse: `Your alliance with ${defender.name} is ending. It binds you for another ${hoursLeft(allianceEndsAt(attacker, defender)!, tick)} hours.`,
    };
  }
  const stage = truceStage(attacker, defender, tick);
  if (stage === "hard") {
    return {
      ...free,
      refuse: `A truce holds between your clan and ${defender.name}. No blow can land for another ${hoursLeft(truceStageEndsAt(attacker, defender, tick)!, tick)} hours.`,
    };
  }
  if (stage === "queued" && !duel) {
    return {
      ...free,
      refuse: `A truce with ${defender.name} is agreed and waits on the last revenges. Only rulers with a revenge between them may still fight.`,
    };
  }
  return { breaksTruce: stage === "soft" };
}
