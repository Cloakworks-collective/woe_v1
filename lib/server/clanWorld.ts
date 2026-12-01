// Clan politics as the WORLD sees them: the parts that need every player and
// every clan at once, and that tell people what happened. The rules themselves
// are pure and live in lib/engine/clanPolitics.ts.

import {
  breakTruce,
  departClan,
  EngineError,
  holdsRevenge,
  lapseStaleWar,
  liveReparations,
  losersOf,
  noteWarResult,
  openReparation,
  payReparation,
  reparationDue,
  reparationsEndAt,
  reparationsPaidBy,
  turnYield,
  YIELD_KINDS,
  type Reparation,
  type TurnYield,
  type WarEnd,
  mayDeliverClanRevenge,
  revengesOwedBetween,
  settleAlliances,
  settleTruce,
  strikeBar,
  swornPeace,
  truceBetween,
  type Clan,
  type Player,
} from "../engine";
import { ALLIANCE, TICKS_PER_HOUR, TRUCE, TRUST, WAR } from "../constants";
import { pushChronicle, pushInbox, type World } from "./store";

/**
 * One line to every member of each clan given. `clanWar` (the default) is for
 * what stands between clans and is kept as a tiding; `clanEvent` is household
 * business, which is not.
 */
export function tellClans(
  world: World,
  clans: (Clan | undefined)[],
  detail: string,
  type: "clanWar" | "clanEvent" = "clanWar",
): void {
  const told = new Set<string>();
  for (const c of clans) {
    for (const m of c?.members ?? []) {
      if (told.has(m)) continue;
      told.add(m);
      pushInbox(world, m, { type, detail });
    }
  }
}

/** Is a revenge still owed between the members of these two clans? */
export function revengesOwed(world: World, a: Clan, b: Clan, tick: number): boolean {
  return revengesOwedBetween(a, b, world.players, tick);
}

/**
 * May `attacker` strike `defender` at all, as far as their clans go? Refuses
 * for an alliance or a truce, and says when the blow would break a truce.
 * `duel`: a revenge stands between these two rulers, which a queued truce
 * lets them go on settling.
 */
export function strikeGate(
  world: World,
  attacker: Player,
  defender: Player,
  tick: number,
): { aClan?: Clan; dClan?: Clan; refuse?: string; breaksTruce: boolean } {
  const aClan = attacker.clanId ? world.clans[attacker.clanId] : undefined;
  const dClan = defender.clanId ? world.clans[defender.clanId] : undefined;
  const duel =
    holdsRevenge(attacker, defender, tick) ||
    holdsRevenge(defender, attacker, tick) ||
    (!!dClan && mayDeliverClanRevenge(aClan, dClan.id, attacker.id, tick));
  return { aClan, dClan, ...strikeBar(aClan, dClan, tick, duel) };
}

/** How two rulers' clans stand, in the shape the consoles gate on
 *  (lib/constants/attackGating): the bar on striking, and the truce a blow
 *  would break. */
export function clanStanding(
  world: World,
  me: Player,
  them: Player,
  tick: number,
): { clanBar?: string; truceWith?: string; allied: boolean } {
  const gate = strikeGate(world, me, them, tick);
  return {
    clanBar: gate.refuse,
    truceWith: gate.breaksTruce ? gate.dClan?.name : undefined,
    allied: swornPeace(gate.aClan, gate.dClan, tick),
  };
}

/**
 * A blow landed in the open half of a truce. The war resumes; the breaker's
 * clan and the breaker are marked, and the whole world is told who did it.
 * `breaker` is mutated in place and must be the object the caller stores.
 */
export function breakTheTruce(
  world: World,
  breaker: Player,
  breakerClan: Clan,
  otherClan: Clan,
  tick: number,
  how: string,
): void {
  const r = breakTruce(breakerClan, otherClan, tick);
  world.clans[r.breaker.id] = r.breaker;
  world.clans[r.other.id] = r.other;
  breaker.trustPoints = (breaker.trustPoints ?? 0) + TRUST.MEMBER_POINTS_PER_BREAK;
  const line = `${breaker.name} of ${breakerClan.name} ${how}, and the truce with ${otherClan.name} is broken. The war resumes. ${breakerClan.name} has thrown away its Beacon grace and is marked untrustworthy.`;
  tellClans(world, [r.breaker, r.other], line);
  pushChronicle(world, "war", `🗡 TRUCE BROKEN — ${line}`);
}

/** A clan with nobody in it is struck from the world, and from every other
 *  banner's books. */
export function dissolveIfEmpty(world: World, clanId: string): boolean {
  const clan = world.clans[clanId];
  if (!clan || clan.members.length > 0) return false;
  delete world.clans[clanId];
  for (const c of Object.values(world.clans)) {
    c.wars = c.wars.filter((w) => w.clanId !== clanId);
    c.friendly = (c.friendly ?? []).filter((f) => f !== clanId);
    c.allianceOffers = (c.allianceOffers ?? []).filter((o) => o.fromClanId !== clanId);
    if (c.allianceEndsAtTick) delete c.allianceEndsAtTick[clanId];
    if (c.clanRevenges) delete c.clanRevenges[clanId];
  }
  pushChronicle(world, "clan", `The banner of ${clan.name} is furled. Its last member has gone.`);
  return true;
}

/**
 * The hourly turn of clan politics: alliances whose notice has run out,
 * reparations that are paid, truces that begin, lapse or become peace, and
 * wars nobody is fighting.
 */
export function settleClanPolitics(world: World, tick: number): void {
  for (const clan of Object.values(world.clans)) {
    for (const otherId of settleAlliances(clan, tick)) {
      const other = world.clans[otherId];
      // Each pair is announced once, by whichever side is swept first.
      if (other && settleAlliances(other, tick).includes(clan.id)) {
        tellClans(
          world,
          [clan, other],
          `The alliance between ${clan.name} and ${other.name} has run out its ${ALLIANCE.ENDING_HOURS} hours. Nothing binds you now.`,
        );
      }
    }
  }

  settleReparations(world, tick);

  const seen = new Set<string>();
  for (const first of Object.values(world.clans)) {
    for (const w of [...first.wars]) {
      const second = world.clans[w.clanId];
      if (!second) continue;
      const pair = [first.id, second.id].sort().join(":");
      if (seen.has(pair)) continue;
      seen.add(pair);
      if (truceBetween(first, second)) settleOneTruce(world, first, second, tick);
      else lapseIfQuiet(world, first, second, tick);
    }
  }
}

function settleOneTruce(world: World, a: Clan, b: Clan, tick: number): void {
  const r = settleTruce(a, b, tick, revengesOwed(world, a, b, tick));
  if (!r.turn) return;
  world.clans[a.id] = r.a;
  world.clans[b.id] = r.b;
  const line =
    r.turn === "started"
      ? `The last revenge is spent. The truce between ${a.name} and ${b.name} begins: no blow can land for ${TRUCE.HARD_HOURS} hours, and if none lands for ${TRUCE.TOTAL_HOURS} the war is over.`
      : r.turn === "lapsed"
        ? `The truce between ${a.name} and ${b.name} waited ${TRUCE.QUEUE_HOURS} hours on revenges that were never laid down. It lapses, and the war goes on.`
        : `The truce between ${a.name} and ${b.name} held for ${TRUCE.TOTAL_HOURS} hours. The war is over, with no victor.`;
  tellClans(world, [r.a, r.b], line);
  if (r.turn === "peace") pushChronicle(world, "clan", `🕊 ${line}`);
}

/** End a war that has gone quiet: peace, with no winner and no loser. */
function lapseIfQuiet(world: World, a: Clan, b: Clan, tick: number): void {
  const r = lapseStaleWar(a, b, tick);
  if (!r.lapsed) return;
  world.clans[a.id] = r.a;
  world.clans[b.id] = r.b;
  const line = `No blow has landed between ${a.name} and ${b.name} for ${WAR.STALE_HOURS} hours. The war is over, with no victor and nothing on either record.`;
  pushChronicle(world, "clan", `🕊 ${line}`);
  tellClans(world, [r.a, r.b], line);
}

// ── Winning a war ───────────────────────────────────────────────────────────

const whole = (n: number) => Math.round(n).toLocaleString("en-US");

/** "1,200 gold, 300 food" for the kinds that are not nothing. */
export function yieldLine(y: TurnYield): string {
  const parts = YIELD_KINDS.filter((k) => y[k] > 0).map((k) => `${whole(y[k])} ${k}`);
  return parts.length ? parts.join(", ") : "nothing";
}

/**
 * A war has been won. `winner` and `loser` are the clans as recordWarKills
 * left them, already written to the world.
 *
 * Everyone who answers for the defeat — the losing clan's members, and whoever
 * left it in the day before — gives up a share of their experience, which is
 * pooled and split equally among the winners, and pays reparations for a day.
 */
export function settleVictory(world: World, winner: Clan, loser: Clan, end: WarEnd, tick: number): void {
  const losers = losersOf(loser, tick)
    .map((id) => world.players[id])
    .filter((p): p is Player => !!p);
  const winners = winner.members.map((id) => world.players[id]).filter((p): p is Player => !!p);

  let taken = 0;
  for (const p of losers) {
    const cut = Math.floor(p.army.experiencePoints * WAR.XP_TRANSFER);
    p.army.experiencePoints -= cut;
    taken += cut;
  }
  const each = winners.length ? Math.floor(taken / winners.length) : 0;
  for (const p of winners) p.army.experiencePoints += each;

  const payers: Record<string, TurnYield> = {};
  for (const p of losers) payers[p.id] = end.loserRates[p.id] ?? turnYield(p);
  openReparation(winner, loser, payers, tick);

  const result = { atTick: tick, experienceTaken: taken, experienceEach: each };
  noteWarResult(winner, { ...result, clanId: loser.id, clanName: loser.name, won: true, kills: end.kills, losses: end.losses });
  noteWarResult(loser, { ...result, clanId: winner.id, clanName: winner.name, won: false, kills: end.losses, losses: end.kills });

  const hours = WAR.TRIBUTE_TURNS / TICKS_PER_HOUR;
  const share = Math.round(WAR.TRIBUTE_RATE * 100);
  const tally = `${whole(end.kills)} regulars killed to ${whole(end.losses)}`;
  tellClans(
    world,
    [winner],
    `Victory! ${winner.name} has won the war against ${loser.name}, ${tally}. Each of you gains ${whole(each)} experience, and ${share}% of what their realms make flows into your Clan Storage for ${hours} hours.`,
  );
  const defeat = `Defeat. ${winner.name} has won the war against ${loser.name}, ${tally}. You give up ${Math.round(WAR.XP_TRANSFER * 100)}% of your experience and pay ${share}% of what your realm makes for ${hours} hours. Until it is paid nobody may join or leave ${loser.name}, and you may not go on vacation. Your victory clocks are frozen for ${WAR.NO_REDECLARE_HOURS} hours.`;
  for (const p of losers) pushInbox(world, p.id, { type: "clanWar", detail: defeat });
  pushChronicle(
    world,
    "war",
    `🏆 ${winner.name} WINS THE WAR against ${loser.name}, ${tally}. The beaten give up ${whole(taken)} experience and pay reparations for ${hours} hours.`,
  );
}

/** Who pays reparations this turn, and to whom. Built once per tick. */
export function reparationRoll(world: World, tick: number): Map<string, { to: Clan; reparation: Reparation }[]> {
  const roll = new Map<string, { to: Clan; reparation: Reparation }[]>();
  for (const to of Object.values(world.clans)) {
    for (const reparation of liveReparations(to, tick)) {
      for (const id of Object.keys(reparation.payers)) {
        const list = roll.get(id) ?? [];
        list.push({ to, reparation });
        roll.set(id, list);
      }
    }
  }
  return roll;
}

/** One payer's turn: every reparation they owe takes its share of what the
 *  realm made this turn. `payer` is mutated in place. */
export function collectReparations(
  payer: Player,
  owed: { to: Clan; reparation: Reparation }[],
  madeThisTurn: TurnYield,
): void {
  for (const { to, reparation } of owed) {
    payReparation(payer, to, reparation, reparationDue(madeThisTurn, reparation.payers[payer.id]));
  }
}

/** Is this ruler held at home by reparations they are still paying? */
export function heldByReparations(world: World, playerId: string, tick: number): boolean {
  return reparationsPaidBy(world.clans, playerId, tick).length > 0;
}

/** Hours until a clan's reparations are paid, or 0 if it owes none. */
export function reparationHoursLeft(world: World, clanId: string, tick: number): number {
  const ends = reparationsEndAt(world.clans, clanId, tick);
  return ends ? Math.max(1, Math.ceil((ends - tick) / TICKS_PER_HOUR)) : 0;
}

/** Reparations that have run their day are closed and reported; then anyone
 *  who was waiting to leave a clan that has now paid goes. */
function settleReparations(world: World, tick: number): void {
  for (const winner of Object.values(world.clans)) {
    const done = (winner.reparations ?? []).filter((r) => r.endsAtTick <= tick);
    if (done.length === 0) continue;
    winner.reparations = liveReparations(winner, tick);
    for (const r of done) {
      const line = `The reparations of ${r.fromClanName} to ${winner.name} are paid: ${yieldLine(r.collected)}.`;
      tellClans(world, [winner, world.clans[r.fromClanId]], line);
    }
  }
  for (const clan of Object.values(world.clans)) {
    if (!clan.pendingExits?.length || reparationsEndAt(world.clans, clan.id, tick)) continue;
    const waiting = clan.pendingExits;
    clan.pendingExits = [];
    for (const exit of waiting) leaveNow(world, exit.id, clan.id, tick, exit.byId);
    dissolveIfEmpty(world, clan.id);
  }
}

/** A member goes, or is put out. Returns the refusal if they cannot. */
export function leaveNow(world: World, playerId: string, clanId: string, tick: number, kickedBy?: string): string | undefined {
  const player = world.players[playerId];
  const clan = world.clans[clanId];
  if (!player || !clan || player.clanId !== clan.id) return undefined;
  try {
    const r = departClan(player, clan, tick);
    world.players[player.id] = r.player;
    world.clans[clan.id] = r.clan;
  } catch (e) {
    if (!(e instanceof EngineError)) throw e;
    pushInbox(world, player.id, { type: "clanWar", detail: `You could not leave ${clan.name}: ${e.message}.` });
    return e.message;
  }
  // Kept as a tiding: being put out of a clan is not household business.
  if (kickedBy) pushInbox(world, player.id, { type: "clanWar", detail: `You have been removed from ${clan.name}.` });
  else tellClans(world, [world.clans[clan.id]], `${player.name} has left ${clan.name}.`, "clanEvent");
  return undefined;
}
