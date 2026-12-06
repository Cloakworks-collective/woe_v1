// What a clan keeps in common besides its storage (spec/clans.md): the scout
// and spy reports its members choose to share, and the notices its Leader pins
// above the hall's talk.

import { CLAN_PINS, CLAN_REPORTS_KEPT, COVERT_LOG_DAYS, TURNS_PER_DAY } from "../constants";
import { isHighLeadership } from "./clanOps";
import { EngineError, type Clan, type ClanPin, type CovertRecord, type Player, type SharedReport } from "./types";

const oldestKept = (tick: number) => tick - COVERT_LOG_DAYS * TURNS_PER_DAY;

const live = (reports: SharedReport[] | undefined, tick: number) =>
  (reports ?? []).filter((r) => r.record.tick >= oldestKept(tick));

/** Can this report be put before the clan? Only your own missions, and only
 *  ones that came back with something to read. */
export function shareable(record: CovertRecord): boolean {
  return (record.side ?? "sent") === "sent" && record.outcome !== "refused" && record.outcome !== "failed";
}

/**
 * Share one of your reports with your clan, or with your clan and its allies.
 * A copy is filed, so it reads the same to everyone as it did to you. Kept as
 * long as the report itself, and never more than CLAN_REPORTS_KEPT of them.
 */
export function shareReport(
  clanIn: Clan,
  player: Player,
  /** The report, from the ruler's own desk (the server reads it from the log table). */
  found: CovertRecord | undefined,
  withAllies: boolean,
  tick: number,
): Clan {
  if (player.clanId !== clanIn.id) throw new EngineError("clan", "Not a member");
  const record = found && found.tick >= oldestKept(tick) ? found : undefined;
  const reportId = record?.id;
  if (!record) throw new EngineError("report", "No such report on your desk");
  if (!shareable(record)) throw new EngineError("report", "Only a report of your own mission can be shared");
  const clan = structuredClone(clanIn);
  const rest = live(clan.sharedReports, tick).filter((r) => r.record.id !== reportId);
  clan.sharedReports = [{ record: structuredClone(record), byId: player.id, byName: player.name, withAllies }, ...rest]
    .sort((a, b) => b.record.tick - a.record.tick)
    .slice(0, CLAN_REPORTS_KEPT);
  return clan;
}

/** Take back a report you shared. */
export function unshareReport(clanIn: Clan, playerId: string, reportId: string): Clan {
  const clan = structuredClone(clanIn);
  const before = clan.sharedReports?.length ?? 0;
  clan.sharedReports = (clan.sharedReports ?? []).filter((r) => !(r.record.id === reportId && r.byId === playerId));
  if (clan.sharedReports.length === before) throw new EngineError("report", "You have shared no such report");
  return clan;
}

/** How one of this ruler's reports stands with the clan. */
export function sharedAs(clan: Clan | undefined, reportId: string, tick: number): "clan" | "allies" | null {
  const r = live(clan?.sharedReports, tick).find((x) => x.record.id === reportId);
  return r ? (r.withAllies ? "allies" : "clan") : null;
}

/** Everything this clan's members have shared, newest first. */
export function clanReports(clan: Clan, tick: number): SharedReport[] {
  return live(clan.sharedReports, tick);
}

/** What an ALLY of this clan may read of it. The caller checks the alliance. */
export function reportsForAllies(clan: Clan, tick: number): SharedReport[] {
  return live(clan.sharedReports, tick).filter((r) => r.withAllies);
}

// ── Pinned notices ──────────────────────────────────────────────────────────

/** Pin a message from the hall. Leader or Vice. A new pin pushes out the oldest. */
export function pinMessage(clanIn: Clan, actorId: string, pin: ClanPin): Clan {
  if (!isHighLeadership(clanIn, actorId)) throw new EngineError("rank", "Only the Leader or the Vice may pin a notice");
  const clan = structuredClone(clanIn);
  clan.pins = [pin, ...(clan.pins ?? []).filter((p) => p.id !== pin.id)].slice(0, CLAN_PINS);
  return clan;
}

export function unpinMessage(clanIn: Clan, actorId: string, pinId: string): Clan {
  if (!isHighLeadership(clanIn, actorId)) throw new EngineError("rank", "Only the Leader or the Vice may unpin a notice");
  const clan = structuredClone(clanIn);
  clan.pins = (clan.pins ?? []).filter((p) => p.id !== pinId);
  return clan;
}
