// TEST ONLY. What a world has filed, read the way a page would: the outbox
// and the in-memory log table (the suite runs on the memory backend).

import type { BattleReport, CovertRecord } from "../engine";
import { readLogRowsNow, readLogsNow } from "../server/logs";
import { activeWorldId, inboxBattles, mergeInbox, type ChronicleEntry, type ForumMessage, type InboxItem, type World } from "../server/store";

/** A ruler's notices, newest first. */
export const inboxOf = (w: World, playerId: string): InboxItem[] =>
  mergeInbox(
    playerId,
    readLogRowsNow(w, activeWorldId(), { kind: "inbox", key: playerId }),
    readLogRowsNow(w, activeWorldId(), { ...inboxBattles(w, playerId), limit: undefined }),
    Infinity,
  );

/** Light battle entries, newest first: one ruler's, or all. */
export const battlesOf = (w: World, who?: string): BattleReport[] =>
  readLogsNow<BattleReport>(w, activeWorldId(), { kind: "battle_full", key: who, light: true });

/** The chronicle, newest first. */
export const chronicleOf = (w: World): ChronicleEntry[] =>
  readLogsNow<ChronicleEntry>(w, activeWorldId(), { kind: "chronicle" });

/** Every message, oldest first (postal order); or one channel's. */
export const messagesOf = (w: World, channel?: string): ForumMessage[] =>
  readLogsNow<ForumMessage>(w, activeWorldId(), { kind: "message", key: channel }).reverse();

/** A ruler's spy and scout reports, newest first. */
export const covertOf = (w: World, playerId: string): CovertRecord[] =>
  readLogsNow<CovertRecord>(w, activeWorldId(), { kind: "covert", key: playerId });
