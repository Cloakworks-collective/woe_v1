// Clan operations (spec/clans.md): the roster and the gate, the four works,
// the shared storage and aid between rulers. War, truce and alliance live in
// clanPolitics.ts; shared reports and pinned notices in clanReports.ts.

import {
  AID_LEDGER_MULTIPLE,
  AID_SCORE_BAND,
  AID_SEED_ALLOWANCE,
  CHURN,
  CLAN_BEACON,
  CLAN_REPAIR_COST_FACTOR,
  CLAN_TAX,
  CLAN_WORK_MAX,
  HALL,
  OUTSIDE_AID,
  TICKS_PER_HOUR,
  TURNS_PER_DAY,
  WAR,
  WITHDRAW_MULTIPLE,
  WONDER_CLOCK_MIN_HEALTH,
  WONDER_DISCOUNT_PER_LEVEL,
  WONDER_MAX_LEVEL,
  WONDER_REQUIRES_STORAGE,
  WONDER_RESEARCH_DISCOUNT_PER_LEVEL,
  clanStorageHolds,
  clanWorkCost,
  giftTaxAtWonder,
  wonderStorageNeed,
  trustTax,
  type ClanWork,
} from "../constants";
import {
  EngineError,
  purseGold,
  purseRes,
  spendGold,
  spendRes,
  type Clan,
  type ClanResource,
  type Player,
} from "./types";
import { rankingScore } from "./score";

const ZERO: Record<ClanResource, number> = { gold: 0, food: 0, wood: 0, stone: 0, ore: 0 };

export function newClan(id: string, name: string, leader: Player): Clan {
  return {
    id,
    name,
    leaderId: leader.id,
    officerIds: [],
    members: [leader.id],
    buildings: {
      storageLevel: 0,
      hallLevel: 1,
      wonderLevel: 0,
      beaconLevel: 0,
      integrity: { storage: 1, hall: 1, wonder: 1, beacon: 1 },
    },
    storage: { ...ZERO },
    memberLedger: {},
    wars: [],
    warRecord: { wins: 0, losses: 0 },
    noWarUntilTick: {},
    friendly: [],
  };
}

/**
 * Bring a clan loaded from an older save into the current shape. Idempotent, so
 * it is safe on every load — mirrors normalizePlayer.
 */
export function normalizeClan(clan: Clan): void {
  clan.buildings.beaconLevel ??= 0;
  clan.buildings.integrity ??= { storage: 1, hall: 1, wonder: 1, beacon: 1 };
  clan.buildings.integrity.beacon ??= 1;
  clan.friendly ??= [];
  clan.allianceOffers ??= [];

  const old = clan as unknown as {
    truceWithUntilTick?: Record<string, number>;
    pendingRevenge?: { againstClanId: string; memberSnapshot: string[]; expiresAtTick: number };
  };
  // "Truce" used to mean only the bar on re-declaring after a war.
  clan.noWarUntilTick ??= old.truceWithUntilTick ?? {};
  delete old.truceWithUntilTick;
  // One revenge, against one banner, became a book of them.
  if (old.pendingRevenge) {
    const { againstClanId, memberSnapshot, expiresAtTick } = old.pendingRevenge;
    (clan.clanRevenges ??= {})[againstClanId] ??= { memberSnapshot, expiresAtTick, strikes: 1 };
    delete old.pendingRevenge;
  }
}

// ── The works, and what they give ───────────────────────────────────────────

export function worksLevel(clan: Clan, which: ClanWork): number {
  const b = clan.buildings;
  return which === "storage"
    ? b.storageLevel
    : which === "hall"
      ? b.hallLevel
      : which === "beacon"
        ? (b.beaconLevel ?? 0)
        : b.wonderLevel;
}

const health = (clan: Clan, which: ClanWork): number => clan.buildings.integrity[which] ?? 1;

/** A work's level as its benefits feel it: a cracked work gives less. */
const felt = (clan: Clan, which: ClanWork): number => worksLevel(clan, which) * health(clan, which);

const hall = (clan: Clan) => HALL[clan.buildings.hallLevel - 1] ?? HALL[0];

export function memberCap(clan: Clan): number {
  return hall(clan).memberCap;
}

/** Officer seats the Hall allows. Officers named under a bigger allowance keep
 *  their seats; no new one is named until there is room. */
export function officerSeats(clan: Clan): number {
  return hall(clan).officers;
}

/** Tax-penalty factor felt by members (1.0 → 0.5 at Hall 4), health-scaled. */
export function hallPenaltyFactor(clan: Clan | undefined): number {
  if (!clan) return 1;
  // A wrecked hall shelters no one: blend toward 1.0 as health drops.
  return 1 - (1 - hall(clan).taxPenaltyFelt) * health(clan, "hall");
}

/** What Clan Storage holds of one resource right now. A cracked Storage holds
 *  less; what is already inside stays, but nothing more goes in. */
export function storageCap(clan: Clan, what: ClanResource): number {
  return Math.floor(clanStorageHolds(clan.buildings.storageLevel, what) * health(clan, "storage"));
}

/** Cost discount from the Clan Wonder (mercs, troops, siege gear). */
export function wonderDiscount(clan: Clan | undefined): number {
  return clan ? WONDER_DISCOUNT_PER_LEVEL * felt(clan, "wonder") : 0;
}

/** What the Wonder takes off every member's research costs. */
export function researchDiscount(clan: Clan | undefined): number {
  return clan ? WONDER_RESEARCH_DISCOUNT_PER_LEVEL * felt(clan, "wonder") : 0;
}

/** Does this Wonder hold the clan victory clock? Complete, and not too cracked. */
export function wonderHoldsClock(clan: Clan): boolean {
  return clan.buildings.wonderLevel >= WONDER_MAX_LEVEL && health(clan, "wonder") >= WONDER_CLOCK_MIN_HEALTH;
}

/** What the Beacon adds to every member's watch against scouts and spies. */
export function beaconWatch(clan: Clan | undefined): number {
  return clan ? CLAN_BEACON.WATCH_PER_LEVEL * felt(clan, "beacon") : 0;
}

/** The share burned from a gift between two members of this clan, before the
 *  receiver's own marks. The Wonder lowers it; a cracked Wonder lowers it less. */
export function giftTax(clan: Clan): number {
  const none = giftTaxAtWonder(0);
  return none - (none - giftTaxAtWonder(clan.buildings.wonderLevel)) * health(clan, "wonder");
}

/** The share burned from a withdrawal, before the member's own marks. */
export function withdrawTax(clan: Clan): number {
  return CLAN_TAX.WITHDRAW - CLAN_TAX.WITHDRAW_OFF_PER_WONDER * felt(clan, "wonder");
}

/** Split `amount` into what is burned and what arrives. Rounded so the burn is
 *  never rounded in the receiver's favour. */
function levy(amount: number, rate: number): { taxed: number; lands: number } {
  const taxed = Math.min(amount, Math.ceil(amount * rate - 1e-9));
  return { taxed, lands: amount - taxed };
}

// ── Leadership ──────────────────────────────────────────────────────────────

export function isLeadership(clan: Clan, playerId: string): boolean {
  return (
    clan.leaderId === playerId ||
    clan.viceLeaderId === playerId ||
    clan.officerIds.includes(playerId)
  );
}

/**
 * The TOP of the banner only — Leader or Vice, never an officer. For what binds
 * the whole clan: admitting members, war, truce, alliance, a pinned notice.
 */
export function isHighLeadership(clan: Clan, playerId: string): boolean {
  return clan.leaderId === playerId || clan.viceLeaderId === playerId;
}

export type ClanRole = "leader" | "vice" | "officer" | "member";

/** Rank as a number for outranks comparisons: leader 3 > vice 2 > officer 1 > member 0. */
export function clanRank(clan: Clan, playerId: string): number {
  if (clan.leaderId === playerId) return 3;
  if (clan.viceLeaderId === playerId) return 2;
  if (clan.officerIds.includes(playerId)) return 1;
  return 0;
}

export function clanRoleOf(clan: Clan, playerId: string): ClanRole {
  return (["member", "officer", "vice", "leader"] as const)[clanRank(clan, playerId)];
}

/**
 * Appoint a member to a role (or demote to plain member). Leader only. One
 * Vice; as many Officers as the Hall seats. The leader's own seat is moved only
 * via transferLeadership.
 */
export function setMemberRole(
  clanIn: Clan,
  actorId: string,
  targetId: string,
  role: "vice" | "officer" | "member",
): Clan {
  const clan = structuredClone(clanIn);
  if (clan.leaderId !== actorId) throw new EngineError("rank", "Only the Leader may appoint roles");
  if (targetId === clan.leaderId) throw new EngineError("rank", "Pass the mantle to change the Leader");
  if (!clan.members.includes(targetId)) throw new EngineError("member", "Not a member of this clan");
  // Strip any current seat first, then seat as requested.
  clan.officerIds = clan.officerIds.filter((o) => o !== targetId);
  if (clan.viceLeaderId === targetId) clan.viceLeaderId = undefined;
  if (role === "vice") {
    if (clan.viceLeaderId) throw new EngineError("cap", "There is already a Vice — demote them first");
    clan.viceLeaderId = targetId;
  } else if (role === "officer") {
    const seats = officerSeats(clan);
    if (clan.officerIds.length >= seats) {
      throw new EngineError(
        "cap",
        seats === 0
          ? "This Hall seats no Officers. Raise it to name one."
          : `This Hall seats ${seats} Officer${seats === 1 ? "" : "s"}. Raise it to name more.`,
      );
    }
    clan.officerIds.push(targetId);
  }
  return clan;
}

/** Hand the leadership to another member; the former leader steps down to a
 *  plain member (the new leader may re-appoint them). Leader only. */
export function transferLeadership(clanIn: Clan, actorId: string, targetId: string): Clan {
  const clan = structuredClone(clanIn);
  if (clan.leaderId !== actorId) throw new EngineError("rank", "Only the Leader may pass the mantle");
  if (targetId === actorId) throw new EngineError("target", "You already hold the mantle");
  if (!clan.members.includes(targetId)) throw new EngineError("member", "Not a member of this clan");
  clan.officerIds = clan.officerIds.filter((o) => o !== targetId);
  if (clan.viceLeaderId === targetId) clan.viceLeaderId = undefined;
  clan.leaderId = targetId;
  return clan;
}

// ── The gate ────────────────────────────────────────────────────────────────

export function canJoin(player: Player, clan: Clan, currentTick: number): string | null {
  if (player.clanId) return "Leave your current clan first.";
  if (player.clanDepartures >= CHURN.MAX_DEPARTURES_PER_ERA) {
    return `Departed ${CHURN.MAX_DEPARTURES_PER_ERA} times — no clan will have you until the era turns.`;
  }
  if ((player.clanJoinableAtTick ?? 0) > currentTick) {
    return `The ${CHURN.REJOIN_COOLDOWN_HOURS}-hour cooldown after your departure still holds.`;
  }
  if (clan.members.length >= memberCap(clan)) return "That clan's Hall is full.";
  return null;
}

export function joinClan(playerIn: Player, clanIn: Clan, currentTick: number): { player: Player; clan: Clan } {
  const err = canJoin(playerIn, clanIn, currentTick);
  if (err) throw new EngineError("join", err);
  const player = structuredClone(playerIn);
  const clan = structuredClone(clanIn);
  player.clanId = clan.id;
  player.everJoinedClan = true; // permanent for the age — see ARMY_FLOORS
  clan.members.push(player.id);
  // Rejoining starts the lifetime-deposit counter at zero (forfeiture is final).
  clan.memberLedger[player.id] = { deposited: { ...ZERO }, withdrawn: { ...ZERO } };
  // Walking through the gate settles every question at it.
  clan.joinRequests = (clan.joinRequests ?? []).filter((r) => r.playerId !== player.id);
  clan.invites = (clan.invites ?? []).filter((i) => i.playerId !== player.id);
  clan.refused = (clan.refused ?? []).filter((id) => id !== player.id);
  return { player, clan };
}

// A banner is not walked into: a player petitions, and the Leader or Vice
// answers. Officers may kick, but they may not admit. A refused petitioner is
// turned away for good — though leadership may still invite them later, which
// is the deliberate escape hatch for a change of heart.

/** Only the Leader and Vice may admit, refuse, or invite. */
export const canAdmit = isHighLeadership;

export function hasRequested(clan: Clan, playerId: string): boolean {
  return (clan.joinRequests ?? []).some((r) => r.playerId === playerId);
}

export function isRefused(clan: Clan, playerId: string): boolean {
  return (clan.refused ?? []).includes(playerId);
}

export function invitedTo(clan: Clan, playerId: string): boolean {
  return (clan.invites ?? []).some((i) => i.playerId === playerId);
}

/** Why this player can't petition this banner right now, or null if they may. */
export function canRequestJoin(player: Player, clan: Clan, currentTick: number): string | null {
  if (isRefused(clan, player.id)) return "This banner has turned you away — you cannot petition it again.";
  if (hasRequested(clan, player.id)) return "Your petition already awaits their answer.";
  return canJoin(player, clan, currentTick);
}

export function requestToJoin(playerIn: Player, clanIn: Clan, currentTick: number): Clan {
  const err = canRequestJoin(playerIn, clanIn, currentTick);
  if (err) throw new EngineError("request", err);
  const clan = structuredClone(clanIn);
  (clan.joinRequests ??= []).push({ playerId: playerIn.id, atTick: currentTick });
  return clan;
}

/** Withdraw your own petition — not a refusal, so you may petition again. */
export function withdrawJoinRequest(clanIn: Clan, playerId: string): Clan {
  const clan = structuredClone(clanIn);
  if (!hasRequested(clan, playerId)) throw new EngineError("request", "You have no petition before this banner");
  clan.joinRequests = (clan.joinRequests ?? []).filter((r) => r.playerId !== playerId);
  return clan;
}

/** Leader or Vice admits a petitioner. */
export function acceptJoinRequest(
  playerIn: Player,
  clanIn: Clan,
  actorId: string,
  currentTick: number,
): { player: Player; clan: Clan } {
  if (!canAdmit(clanIn, actorId)) throw new EngineError("rank", "Only the Leader or Vice-Leader may admit members");
  if (!hasRequested(clanIn, playerIn.id)) throw new EngineError("request", "No such petition");
  return joinClan(playerIn, clanIn, currentTick);
}

/** Leader or Vice refuses a petitioner — for good. */
export function denyJoinRequest(clanIn: Clan, actorId: string, targetId: string): Clan {
  if (!canAdmit(clanIn, actorId)) throw new EngineError("rank", "Only the Leader or Vice-Leader may refuse petitions");
  if (!hasRequested(clanIn, targetId)) throw new EngineError("request", "No such petition");
  const clan = structuredClone(clanIn);
  clan.joinRequests = (clan.joinRequests ?? []).filter((r) => r.playerId !== targetId);
  (clan.refused ??= []).push(targetId);
  return clan;
}

/** Leader or Vice invites a player to walk in. Works even on the refused. */
export function invitePlayer(clanIn: Clan, actorId: string, target: Player, currentTick: number): Clan {
  if (!canAdmit(clanIn, actorId)) throw new EngineError("rank", "Only the Leader or Vice-Leader may invite");
  if (target.clanId) throw new EngineError("target", "They already march under a banner");
  if (invitedTo(clanIn, target.id)) throw new EngineError("invite", "They already hold your invitation");
  if (clanIn.members.length >= memberCap(clanIn)) throw new EngineError("cap", "Your Hall is full");
  // Invitations still out count against the Hall too: otherwise a full Hall's
  // worth of invitations could all be accepted, past the cap.
  const outstanding = (clanIn.invites ?? []).length;
  if (clanIn.members.length + outstanding >= memberCap(clanIn)) {
    throw new EngineError("cap", "Your Hall has room only for the invitations already out");
  }
  const clan = structuredClone(clanIn);
  // An invitation is leadership changing its mind — it lifts an earlier refusal
  // and answers any petition of theirs still standing.
  clan.refused = (clan.refused ?? []).filter((id) => id !== target.id);
  clan.joinRequests = (clan.joinRequests ?? []).filter((r) => r.playerId !== target.id);
  (clan.invites ??= []).push({ playerId: target.id, byId: actorId, atTick: currentTick });
  return clan;
}

export function acceptInvite(playerIn: Player, clanIn: Clan, currentTick: number): { player: Player; clan: Clan } {
  if (!invitedTo(clanIn, playerIn.id)) throw new EngineError("invite", "You hold no invitation from this banner");
  return joinClan(playerIn, clanIn, currentTick);
}

export function declineInvite(clanIn: Clan, playerId: string): Clan {
  const clan = structuredClone(clanIn);
  clan.invites = (clan.invites ?? []).filter((i) => i.playerId !== playerId);
  return clan;
}

/** Leave or be kicked: deposits forfeited, 48h cooldown, counts toward 2/era.
 *  What the member had put before the clan goes with them. */
export function departClan(
  playerIn: Player,
  clanIn: Clan,
  currentTick: number,
): { player: Player; clan: Clan } {
  const player = structuredClone(playerIn);
  const clan = structuredClone(clanIn);
  if (player.clanId !== clan.id) throw new EngineError("clan", "Not a member");
  if (clan.leaderId === player.id && clan.members.length > 1) {
    throw new EngineError("leader", "The leader must pass the mantle before leaving");
  }
  clan.members = clan.members.filter((m) => m !== player.id);
  clan.officerIds = clan.officerIds.filter((m) => m !== player.id);
  if (clan.viceLeaderId === player.id) clan.viceLeaderId = undefined;
  delete clan.memberLedger[player.id]; // forfeited — resources stay in storage
  if (clan.chatMutedUntilTick) delete clan.chatMutedUntilTick[player.id];
  clan.sharedReports = (clan.sharedReports ?? []).filter((r) => r.byId !== player.id);
  clan.pendingExits = (clan.pendingExits ?? []).filter((x) => x.id !== player.id);
  // Leaving does not outrun a defeat: the clan remembers who went, for as
  // long as a lost war can still reach them.
  const since = currentTick - WAR.LOSER_LOOKBACK_HOURS * TICKS_PER_HOUR;
  clan.departed = [...(clan.departed ?? []).filter((d) => d.atTick >= since && d.id !== player.id), { id: player.id, atTick: currentTick }];
  player.clanId = undefined;
  player.clanDepartures += 1;
  player.clanJoinableAtTick = currentTick + CHURN.REJOIN_COOLDOWN_HOURS * TICKS_PER_HOUR;
  return { player, clan };
}

// ── Storage ─────────────────────────────────────────────────────────────────

function ledger(clan: Clan, playerId: string) {
  if (!clan.memberLedger[playerId]) {
    clan.memberLedger[playerId] = { deposited: { ...ZERO }, withdrawn: { ...ZERO } };
  }
  return clan.memberLedger[playerId];
}

const loose = (p: Player, what: ClanResource): number => (what === "gold" ? p.gold : p.resources[what]);

function moveLoose(p: Player, what: ClanResource, by: number): void {
  if (what === "gold") p.gold += by;
  else p.resources[what] += by;
}

const whole = (amount: number): void => {
  if (!Number.isInteger(amount) || amount <= 0) throw new EngineError("amount", "Invalid amount");
};

export function depositToClan(
  playerIn: Player,
  clanIn: Clan,
  what: ClanResource,
  amount: number,
): { player: Player; clan: Clan } {
  whole(amount);
  const player = structuredClone(playerIn);
  const clan = structuredClone(clanIn);
  if (player.clanId !== clan.id) throw new EngineError("clan", "Not a member");
  if (clan.buildings.storageLevel === 0) throw new EngineError("storage", "The clan has no Storage yet");
  if (clan.storage[what] + amount > storageCap(clan, what)) throw new EngineError("cap", "Clan Storage is full");
  if (loose(player, what) < amount) throw new EngineError(what, `Not enough loose ${what}`);
  moveLoose(player, what, -amount);
  clan.storage[what] += amount;
  ledger(clan, player.id).deposited[what] += amount;
  return { player, clan };
}

/** How much of one resource this member may still TAKE from Storage: three
 *  times what they have given, less what they have taken. */
export function withdrawableNow(clan: Clan, playerId: string, what: ClanResource): number {
  const l = clan.memberLedger[playerId];
  if (!l) return 0;
  return Math.max(0, WITHDRAW_MULTIPLE * l.deposited[what] - l.withdrawn[what]);
}

/**
 * Draw from Storage. What leaves the pool counts against the 3× rule in full;
 * a share of it is burned on the way (the Wonder's rate, plus the member's own
 * untrustworthy marks) and the rest arrives.
 */
export function withdrawFromClan(
  playerIn: Player,
  clanIn: Clan,
  what: ClanResource,
  amount: number,
): { player: Player; clan: Clan; received: number; taxed: number } {
  whole(amount);
  const player = structuredClone(playerIn);
  const clan = structuredClone(clanIn);
  if (player.clanId !== clan.id) throw new EngineError("clan", "Not a member");
  if (clan.storage[what] < amount) throw new EngineError("storage", "The pool runs dry");
  if (withdrawableNow(clan, player.id, what) < amount) {
    throw new EngineError("ledger", `The ${WITHDRAW_MULTIPLE}× rule: you may withdraw only ${WITHDRAW_MULTIPLE}× what you have given`);
  }
  const { taxed, lands } = levy(amount, withdrawTax(clan) + trustTax(player.trustPoints ?? 0));
  clan.storage[what] -= amount;
  ledger(clan, player.id).withdrawn[what] += amount;
  moveLoose(player, what, lands);
  return { player, clan, received: lands, taxed };
}

// ── Raising and mending the works ───────────────────────────────────────────
//
// Leadership only. The pool pays as far as it reaches and the one who gives the
// order makes up the rest from their own purse, loose goods before vaulted.
// What they pay is written to the ledger as a gift to the clan, exactly as a
// deposit would be.

/** The four resources a clan work is paid in — no food. */
const WORK_COSTS = ["gold", "wood", "stone", "ore"] as const;
type WorkResource = (typeof WORK_COSTS)[number];
type WorkCost = { gold: number; each: number };

const purse = (p: Player, r: WorkResource): number => (r === "gold" ? purseGold(p) : purseRes(p, r));

export interface ClanFunding {
  pool: Record<WorkResource, number>;
  own: Record<WorkResource, number>;
  short: Record<WorkResource, number>;
  affordable: boolean;
}

/** How a work would be paid for. Exported so the screens can quote the exact
 *  split before the button is pressed; `short` names what neither can cover. */
export function clanBuildFunding(clan: Clan, builder: Player, cost: WorkCost): ClanFunding {
  const pool = {} as Record<WorkResource, number>;
  const own = {} as Record<WorkResource, number>;
  const short = {} as Record<WorkResource, number>;
  for (const r of WORK_COSTS) {
    const need = r === "gold" ? cost.gold : cost.each;
    pool[r] = Math.min(clan.storage[r], need);
    const rest = need - pool[r];
    own[r] = Math.min(purse(builder, r), rest);
    short[r] = rest - own[r];
  }
  return { pool, own, short, affordable: WORK_COSTS.every((r) => short[r] <= 0) };
}

/** Pay for a work. Priced in full BEFORE anything is taken, so a shortfall in
 *  the last resource cannot leave the first ones already spent. */
function payForWork(clan: Clan, builder: Player, cost: WorkCost): void {
  const funding = clanBuildFunding(clan, builder, cost);
  if (!funding.affordable) {
    const r = WORK_COSTS.find((k) => funding.short[k] > 0)!;
    throw new EngineError(r, `The pool and your own ${r} together fall short`);
  }
  for (const r of WORK_COSTS) {
    clan.storage[r] -= funding.pool[r];
    if (funding.own[r] <= 0) continue;
    if (r === "gold") spendGold(builder, funding.own[r]);
    else spendRes(builder, r, funding.own[r]);
    ledger(clan, builder.id).deposited[r] += funding.own[r];
  }
}

/** What the next level of a work costs, or why it cannot be raised. */
export function nextWorkCost(clan: Clan, which: ClanWork): WorkCost {
  const next = worksLevel(clan, which) + 1;
  if (next > CLAN_WORK_MAX[which]) throw new EngineError("max", "That work is at its zenith");
  if (which === "wonder") {
    const need = wonderStorageNeed(next);
    if (clan.buildings.storageLevel < need) {
      throw new EngineError("req", `Wonder ${next} requires Clan Storage ${need}`);
    }
  }
  return clanWorkCost(which, next)!;
}

export function buildClanBuilding(
  clanIn: Clan,
  builderIn: Player,
  which: ClanWork,
): { player: Player; clan: Clan } {
  const clan = structuredClone(clanIn);
  const builder = structuredClone(builderIn);
  if (!isLeadership(clan, builder.id)) throw new EngineError("rank", "Only leadership may build");
  // Same rule as a ruler's own works: mend a cracked one before raising it.
  if (worksLevel(clan, which) > 0 && health(clan, which) < 1) {
    throw new EngineError("damaged", "Repair it to full before raising it higher");
  }
  payForWork(clan, builder, nextWorkCost(clan, which));
  const b = clan.buildings;
  if (which === "storage") b.storageLevel += 1;
  else if (which === "hall") b.hallLevel += 1;
  else if (which === "beacon") b.beaconLevel += 1;
  else b.wonderLevel += 1;
  return { player: builder, clan };
}

/** Gold + each (wood/stone/ore) to mend a bombarded work back to full. Zero when
 *  whole or unbuilt. UI and engine share this so the quoted price is the paid one. */
export function clanRepairCost(clan: Clan, which: ClanWork): WorkCost {
  const base = clanWorkCost(which, worksLevel(clan, which));
  const dmg = 1 - health(clan, which);
  if (!base || dmg <= 0) return { gold: 0, each: 0 };
  return {
    gold: Math.ceil(base.gold * dmg * CLAN_REPAIR_COST_FACTOR),
    each: Math.ceil(base.each * dmg * CLAN_REPAIR_COST_FACTOR),
  };
}

export function repairClanBuilding(
  clanIn: Clan,
  builderIn: Player,
  which: ClanWork,
): { player: Player; clan: Clan } {
  const clan = structuredClone(clanIn);
  const builder = structuredClone(builderIn);
  if (!isLeadership(clan, builder.id)) throw new EngineError("rank", "Only leadership may order repairs");
  if (worksLevel(clan, which) <= 0) throw new EngineError("repair", "Nothing built to mend");
  if (health(clan, which) >= 1) throw new EngineError("repair", "That structure stands whole");
  payForWork(clan, builder, clanRepairCost(clan, which));
  clan.buildings.integrity[which] = 1;
  return { player: builder, clan };
}

// ── Aid between members ─────────────────────────────────────────────────────
//
// A direct gift is fast: a leader can prop up a member who is being farmed
// today. What it must not become is a funnel — a second account founded only
// to feed a first — so three frictions stand in the way.
//
//   THE TAX     a share of every gift is burned (giftTax; the Wonder lowers it).
//   THE BAND    both empires must be within AID_SCORE_BAND of each other on
//               ranking score. It needs no history, so it bites on the first
//               gift: a day-old account cannot reach the main it was made for.
//   THE LEDGER  aid is written to the same book Storage uses and capped both
//               ways: nobody gives more than three times what they have taken
//               in, nor takes in more than three times what they have given.
//
// Only LOOSE goods can be given.

const given = (clan: Clan, id: string, what: ClanResource) => clan.memberLedger[id]?.deposited[what] ?? 0;
const taken = (clan: Clan, id: string, what: ClanResource) => clan.memberLedger[id]?.withdrawn[what] ?? 0;

/** How much this member may still GIVE of one resource. */
export function giftableNow(clan: Clan, playerId: string, what: ClanResource): number {
  return Math.max(
    0,
    AID_LEDGER_MULTIPLE * taken(clan, playerId, what) + AID_SEED_ALLOWANCE - given(clan, playerId, what),
  );
}

/** How much this member may still RECEIVE of one resource. */
export function receivableNow(clan: Clan, playerId: string, what: ClanResource): number {
  return Math.max(
    0,
    AID_LEDGER_MULTIPLE * given(clan, playerId, what) + AID_SEED_ALLOWANCE - taken(clan, playerId, what),
  );
}

/** Whether two empires are close enough in standing to help one another.
 *  Symmetric on purpose — "within 30% of each other" must not depend on which
 *  way round you ask, or the band would be a ladder to climb in one direction. */
export function withinAidBand(a: Player, b: Player): boolean {
  const sa = Math.max(1, rankingScore(a));
  const sb = Math.max(1, rankingScore(b));
  return sb >= sa * (1 - AID_SCORE_BAND) && sb <= sa * (1 + AID_SCORE_BAND);
}

const BAND_REFUSAL = () => `Aid only flows between empires within ${Math.round(AID_SCORE_BAND * 100)}% of each other's ranking score — theirs is too far from yours.`;

export interface GiftResult {
  sender: Player;
  recipient: Player;
  sent: number;
  taxed: number;
}

export function giftToMember(
  senderIn: Player,
  recipientIn: Player,
  clanIn: Clan,
  what: ClanResource,
  amount: number,
): GiftResult & { clan: Clan } {
  const sender = structuredClone(senderIn);
  const recipient = structuredClone(recipientIn);
  const clan = structuredClone(clanIn);

  if (sender.id === recipient.id) throw new EngineError("target", "You cannot gift yourself");
  if (!clan.members.includes(sender.id) || !clan.members.includes(recipient.id)) {
    throw new EngineError("clan", "You may only aid your own banner");
  }
  whole(amount);
  if (!withinAidBand(sender, recipient)) throw new EngineError("band", BAND_REFUSAL());
  if (loose(sender, what) < amount) throw new EngineError(what, `Not enough loose ${what}`);

  const { taxed, lands } = levy(amount, giftTax(clan) + trustTax(recipient.trustPoints ?? 0));

  // The ledger is checked on what each side actually MOVES: the sender is out
  // `amount`, the recipient is in what lands. Charging the recipient for the
  // burned tax would make the tax count twice.
  if (giftableNow(clan, sender.id, what) < amount) {
    throw new EngineError(
      "ledger",
      `The ${AID_LEDGER_MULTIPLE}× rule: you may only send ${AID_LEDGER_MULTIPLE}× what you have taken from the banner. Deposit to the pool or draw from it first.`,
    );
  }
  if (receivableNow(clan, recipient.id, what) < lands) {
    throw new EngineError("ledger", `The ${AID_LEDGER_MULTIPLE}× rule: they may only be given ${AID_LEDGER_MULTIPLE}× what they have put into the banner.`);
  }

  moveLoose(sender, what, -amount);
  moveLoose(recipient, what, lands);
  // The SAME ledger Storage uses, so the two channels cannot be played against
  // each other: giving counts as putting in, receiving as taking out.
  ledger(clan, sender.id).deposited[what] += amount;
  ledger(clan, recipient.id).withdrawn[what] += lands;

  return { sender, recipient, clan, sent: lands, taxed };
}

// ── Aid to an allied clan ───────────────────────────────────────────────────
//
// Dearer than aid at home and bounded twice: what one ruler may SEND outside
// in a day grows with the era, and what one ruler may BE SENT from outside in
// an era is fixed, whoever sends it. Both count what was sent, before the tax.

/** The era day a tick falls on, from 1. */
export function eraDay(tick: number, eraStartedAtTick: number): number {
  return Math.max(1, Math.floor((tick - eraStartedAtTick) / TURNS_PER_DAY));
}

const goldTwice = (what: ClanResource) => (what === "gold" ? OUTSIDE_AID.GOLD_MULTIPLE : 1);

/** The most one ruler may send outside their clan in a day, of one resource. */
export function outsideDailyLimit(what: ClanResource, day: number): number {
  return OUTSIDE_AID.PER_ERA_DAY * day * goldTwice(what);
}

/** The most one ruler may be sent from outside their clan in an era. */
export function outsideEraLimit(what: ClanResource): number {
  return OUTSIDE_AID.ERA_TOTAL * goldTwice(what);
}

/** What this ruler may still send outside today. */
export function outsideSendableNow(sender: Player, what: ClanResource, day: number): number {
  const book = sender.outsideAid;
  const sentToday = book && book.sentDay === day ? (book.sent[what] ?? 0) : 0;
  return Math.max(0, outsideDailyLimit(what, day) - sentToday);
}

/** What this ruler may still be sent from outside this era. */
export function outsideReceivableNow(recipient: Player, what: ClanResource): number {
  return Math.max(0, outsideEraLimit(what) - (recipient.outsideAid?.received[what] ?? 0));
}

/** The share burned from a gift that crosses between clans: no Wonder helps,
 *  and both the receiver's marks and their clan's count. */
export function outsideGiftTax(recipient: Player, recipientClan: Clan): number {
  return (
    CLAN_TAX.OUTSIDE_GIFT + trustTax((recipient.trustPoints ?? 0) + (recipientClan.trustPoints ?? 0))
  );
}

/** Aid to a member of an allied clan. The caller has checked the alliance. */
export function giftToAlly(
  senderIn: Player,
  recipientIn: Player,
  recipientClan: Clan,
  what: ClanResource,
  amount: number,
  day: number,
): GiftResult {
  const sender = structuredClone(senderIn);
  const recipient = structuredClone(recipientIn);
  whole(amount);
  if (!withinAidBand(sender, recipient)) throw new EngineError("band", BAND_REFUSAL());
  if (loose(sender, what) < amount) throw new EngineError(what, `Not enough loose ${what}`);
  const mayToday = outsideSendableNow(sender, what, day);
  if (mayToday < amount) {
    throw new EngineError(
      "daily",
      `You may send ${outsideDailyLimit(what, day).toLocaleString("en-US")} ${what} outside your clan today, and ${mayToday.toLocaleString("en-US")} of it is left.`,
    );
  }
  const mayEver = outsideReceivableNow(recipient, what);
  if (mayEver < amount) {
    throw new EngineError(
      "era",
      `They may be sent ${outsideEraLimit(what).toLocaleString("en-US")} ${what} from outside their clan this era, and ${mayEver.toLocaleString("en-US")} of it is left.`,
    );
  }

  const { taxed, lands } = levy(amount, outsideGiftTax(recipient, recipientClan));
  moveLoose(sender, what, -amount);
  moveLoose(recipient, what, lands);

  const out = sender.outsideAid?.sentDay === day ? sender.outsideAid : { received: sender.outsideAid?.received ?? {}, sentDay: day, sent: {} };
  out.sent[what] = (out.sent[what] ?? 0) + amount;
  sender.outsideAid = out;
  const inn = recipient.outsideAid ?? { received: {}, sentDay: day, sent: {} };
  inn.received[what] = (inn.received[what] ?? 0) + amount;
  recipient.outsideAid = inn;

  return { sender, recipient, sent: lands, taxed };
}
