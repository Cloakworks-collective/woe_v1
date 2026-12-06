// Spies and scouts (spec/espionage.md) — the one door both arms go through.
//
// A covert order is a mission, a number of agents and a number of spy turns.
// This file checks the order and keeps the log; the rules themselves live in
// scouting.ts (reading a realm) and spying.ts (robbing and breaking one).
//
// Pure — RNG injected.

import { COVERT_LOG_DAYS, TURNS_PER_DAY, covertOp, type CovertOpMeta } from "../constants";
import { scoutMinimumTurns, scoutMission, scoutText } from "./scouting";
import { spyMinimumTurns, spyMission, spyText } from "./spying";
import type { Rng } from "./rng";
import { EngineError, level, type CovertData, type CovertRecord, type CovertView, type Player } from "./types";

export interface CovertResult {
  attacker: Player;
  defender: Player;
  op: CovertOpMeta;
  sent: number;
  /** Spies caught. Always 0 for scouts. */
  intercepted: number;
  /** A caught spy names the sender and opens the target's revenge. */
  exposed: boolean;
  /** What became of it: scouts report, refuse or fail; spies do it or refuse. */
  outcome: "report" | "refused" | "failed" | "done";
  turnsSpent: number;
  /** Which telling the sender's report uses, and the target's (spies who crossed the wall). */
  tale: number;
  sufferedTale?: number;
  /** A refusal: the turns offered, the least they would go for, and (spies) why. */
  asked?: number;
  min?: number;
  why?: "turns" | "danger";
  /** Scout reports: how far every line can be trusted. */
  reliability?: number;
  /** Spy missions: the party's strength against the watch. */
  strength?: number;
  /** The figures both reports are worded from. */
  data?: CovertData;
  /** Spy missions that crossed the wall: the target files a report too. */
  suffered: boolean;
  /** Goods BURNED, for the age's "Vandal" record. Theft is kept apart. */
  resourcesDestroyed?: number;
  resourcesStolen?: number;
  gearDestroyed?: number;
}

/**
 * Carry out one covert order. Both players come back as fresh copies: the
 * attacker has paid the turns, and the defender has lost whatever was done.
 * `turns` may be left out, which pays the least the party will go for.
 */
export function runCovertOp(
  attackerIn: Player,
  defenderIn: Player,
  opId: string,
  agents: number,
  tick: number,
  rng: Rng,
  atWar = false,
  turns?: number,
  /** The target clan's Beacon: what it adds to the watch (0.3 = 30% wider). */
  beacon = 0,
): CovertResult {
  const op = covertOp(opId);
  if (!op) throw new EngineError("op", "Unknown operation");
  const attacker = structuredClone(attackerIn);
  const defender = structuredClone(defenderIn);
  const spy = op.arm === "spy";

  // The house is the gate: one mission per level of it.
  const house = spy ? "shadow_guild" : "rangers_lodge";
  if (level(attacker, house) < op.level) {
    throw new EngineError(house, `${op.name} needs a ${spy ? "Shadow Guild" : "Ranger's Lodge"} at level ${op.level}`);
  }
  if (!Number.isInteger(agents) || agents <= 0) throw new EngineError("count", "Send at least one agent");
  const have = spy
    ? attacker.army.spies + attacker.army.mercenaries.spies
    : attacker.army.scouts + attacker.army.mercenaries.scouts;
  if (have < agents) throw new EngineError(op.arm, `Not enough ${spy ? "spies" : "scouts"}`);

  // Turns must be a real number before they touch arithmetic: NaN passes every
  // comparison and would be stored as the ruler's turn count.
  if (turns !== undefined && !Number.isFinite(turns)) throw new EngineError("turns", "Turns must be a number.");
  const offered = Math.floor(turns ?? (spy ? spyMinimumTurns(op, agents) : scoutMinimumTurns(op, agents, attacker)));
  if (offered < 1) throw new EngineError("turns", "Give them at least one turn.");
  if (attacker.spyTurnsAvailable < offered) {
    throw new EngineError("spyTurns", `You hold ${Math.floor(attacker.spyTurnsAvailable)} spy turns, not ${offered}.`);
  }

  const base = { attacker, defender, op, sent: agents };
  if (!spy) {
    // Scouts never touch the realm they read, and nobody is told.
    const m = scoutMission(op, attacker, defender, agents, offered, rng, beacon);
    attacker.spyTurnsAvailable -= m.turnsSpent;
    return { ...base, intercepted: 0, exposed: false, suffered: false, ...m };
  }
  const m = spyMission(op, attacker, defender, agents, offered, tick, rng, atWar, beacon);
  attacker.spyTurnsAvailable -= m.turnsSpent;
  return {
    ...base,
    intercepted: m.caught.hired + m.caught.own,
    exposed: m.named,
    outcome: m.outcome,
    turnsSpent: m.turnsSpent,
    strength: m.strength,
    tale: m.tale,
    sufferedTale: m.sufferedTale,
    asked: m.asked,
    min: m.min,
    why: m.why,
    data: m.data,
    suffered: m.outcome === "done",
    resourcesDestroyed: m.resourcesDestroyed,
    resourcesStolen: m.resourcesStolen,
    gearDestroyed: m.gearDestroyed,
  };
}

/**
 * The records one covert order files: the sender's always, and the target's
 * when spies crossed the wall. The target's names the sender only if a spy was
 * caught, and never says how many came. Figures only — see CovertRecord.
 */
export function covertRecords(
  r: CovertResult,
  ids: { sent: string; suffered: string },
  tick: number,
  sender: { id: string; name: string },
  target: { id: string; name: string },
): { sent: CovertRecord; suffered?: CovertRecord } {
  const mission = { tick, arm: r.op.arm, opId: r.op.id, intercepted: r.intercepted, exposed: r.exposed };
  const effects = { resourcesDestroyed: r.resourcesDestroyed, resourcesStolen: r.resourcesStolen, gearDestroyed: r.gearDestroyed };
  const sent: CovertRecord = {
    ...mission,
    id: ids.sent,
    side: "sent",
    targetId: target.id,
    targetName: target.name,
    sent: r.sent,
    outcome: r.outcome,
    tale: r.tale,
    asked: r.asked,
    min: r.min,
    why: r.why,
    reliability: r.reliability,
    strength: r.strength,
    turnsSpent: r.turnsSpent,
    data: r.data,
    ...effects,
  };
  if (!r.suffered) return { sent };
  return {
    sent,
    suffered: {
      ...mission,
      id: ids.suffered,
      side: "suffered",
      targetId: r.exposed ? sender.id : "",
      targetName: r.exposed ? sender.name : "",
      sent: 0,
      turnsSpent: 0,
      outcome: "done",
      tale: r.sufferedTale,
      data: r.data,
      ...effects,
    },
  };
}

/**
 * A covert record with its words: the title, the tidings line, the telling,
 * the lines and the seal, built from the record's figures. Every reader of a
 * report goes through here — the pages, the briefing, the API. A record filed
 * before the words were taken out of storage is shown from its own text.
 */
export function describeCovert(r: CovertRecord): CovertView {
  const opName = r.opName ?? covertOp(r.opId)?.name ?? r.opId;
  if (r.detail !== undefined && r.data === undefined) {
    return { ...r, opName, detail: r.detail, story: r.story ?? "", facts: r.facts ?? [], seal: r.seal };
  }
  const words = r.arm === "scout" ? scoutText(r, opName) : spyText(r, opName);
  return { ...r, opName, ...words };
}

// ── The log ─────────────────────────────────────────────────────────────────

const oldestKept = (tick: number) => tick - COVERT_LOG_DAYS * TURNS_PER_DAY;

/** File a report on a ruler, newest first, dropping anything past
 *  COVERT_LOG_DAYS. Pruned on write, so a stored player never carries an
 *  unbounded list. */
export function recordCovert(p: Player, rec: CovertRecord, tick: number): void {
  p.covertLog = [rec, ...(p.covertLog ?? [])].filter((r) => r.tick >= oldestKept(tick));
}

/** The reports still inside the window, newest first. Reading filters too:
 *  ticks pass between writes, so a log ages on its own. */
export function covertHistory(p: Player, tick: number): CovertRecord[] {
  return (p.covertLog ?? []).filter((r) => r.tick >= oldestKept(tick));
}
