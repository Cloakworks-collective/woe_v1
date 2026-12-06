// Shared loading for the clan tabs (Hall / Works / Vault / Reports / Chat /
// War Front). Each tab is its own route — a clan page was 480 lines of nine panels,
// and the things a member actually does live at different rhythms: you read the
// hall talk constantly, you touch the vault when building, you declare war once
// an age. See spec/clans.md.

import {
  areAllied,
  canAdmit,
  clanRank,
  clanReports,
  describeCovert,
  isHighLeadership,
  reportsForAllies,
  sharedAs,
} from "../engine";
import type { Clan, CovertView, Player, SharedReport } from "../engine";
import { CHAT, TURNS_PER_DAY } from "../constants";
import { getGame } from "./session";
import { readChannel, readCovert, type ForumMessage, type World } from "./store";

export interface ClanView {
  world: World;
  p: Player;
  clan: Clan | undefined;
  tick: number;
}

export async function getClanView(): Promise<ClanView> {
  const { world, player: p } = await getGame();
  return { world, p, clan: p.clanId ? world.clans[p.clanId] : undefined, tick: world.meta.tickNumber };
}

/** The clan's own chat channel, trimmed to the history the hall keeps. */
export function clanChatLog(world: World, clan: Clan): Promise<ForumMessage[]> {
  return readChannel(world, `clan:${clan.id}`, CHAT.CLAN_HISTORY);
}

export interface ClanBadges {
  /** Petitions waiting at the gate — only counted for those who may admit. */
  petitions: number;
  /** Messages in the last game day. Deliberately NOT "unread": there is no
   *  per-player read cursor, and adding one would mean writing to the world
   *  doc on every page view. "Recent" is the honest thing we can show. */
  chatToday: number;
  atWar: boolean;
  /** Shared scout and spy reports this ruler can read. */
  reports: number;
}

export async function clanBadges(world: World, clan: Clan, p: Player, tick: number): Promise<ClanBadges> {
  return {
    petitions: canAdmit(clan, p.id) ? (clan.joinRequests ?? []).length : 0,
    chatToday: (await readChannel(world, `clan:${clan.id}`, CHAT.CLAN_HISTORY, tick - TURNS_PER_DAY)).length,
    atWar: clan.wars.length > 0,
    reports: readableReports(world, p).length,
  };
}

/** A shared report as one ruler may read it. */
export interface ReadableReport extends Omit<SharedReport, "record"> {
  /** The report, with its words. */
  record: CovertView;
  /** The clan it was shared in. */
  clanName: string;
  /** True when it comes from an allied clan, not the reader's own. */
  fromAlly: boolean;
}

/** Every shared report this ruler may read: their clan's, and what allied
 *  clans have opened to their allies. Newest first. */
export function readableReports(world: World, p: Player): ReadableReport[] {
  const mine = p.clanId ? world.clans[p.clanId] : undefined;
  if (!mine) return [];
  const tick = world.meta.tickNumber;
  const own = clanReports(mine, tick).map((r) => ({ ...r, record: describeCovert(r.record), clanName: mine.name, fromAlly: false }));
  const allied = (mine.friendly ?? [])
    .map((id) => world.clans[id])
    .filter((c): c is Clan => Boolean(c) && areAllied(mine, c, tick))
    .flatMap((c) => reportsForAllies(c, tick).map((r) => ({ ...r, record: describeCovert(r.record), clanName: c.name, fromAlly: true })));
  return [...own, ...allied].sort((a, b) => b.record.tick - a.record.tick);
}

/**
 * One report, as this ruler may read it: off their own desk first, or one
 * shared with them. `shared` says who shared it when it is not their own, and
 * `sharing` how their own report stands with the clan.
 */
export async function findReport(
  world: World,
  p: Player,
  id: string,
): Promise<{ record: CovertView; shared?: ReadableReport; sharing?: "clan" | "allies" | null } | undefined> {
  const tick = world.meta.tickNumber;
  const own = (await readCovert(world, p.id)).find((r) => r.id === id);
  if (own) {
    const mine = p.clanId ? world.clans[p.clanId] : undefined;
    return { record: describeCovert(own), sharing: mine ? sharedAs(mine, id, tick) : undefined };
  }
  const shared = readableReports(world, p).find((r) => r.record.id === id);
  return shared ? { record: shared.record, shared } : undefined;
}

/** Rank 1+ is leadership (Leader, Vice, Officers) — they may build and repair. */
export function isClanLeadership(clan: Clan, playerId: string): boolean {
  return clanRank(clan, playerId) >= 1;
}

/** Only the Leader and Vice-Leader may open a war, make a truce or an alliance. */
export const canDeclareWar = isHighLeadership;
