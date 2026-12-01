// Spies and scouts (spec/espionage.md) — the one door both arms go through.
//
// A covert order is a mission, a number of agents and a number of spy turns.
// This file checks the order and keeps the log; the rules themselves live in
// scouting.ts (reading a realm) and spying.ts (robbing and breaking one).
//
// Pure — RNG injected.

import { COVERT_LOG_DAYS, TURNS_PER_DAY, covertOp, type CovertOpMeta } from "../constants";
import { scoutMinimumTurns, scoutMission } from "./scouting";
import { spyMinimumTurns, spyMission } from "./spying";
import type { Rng } from "./rng";
import { EngineError, level, type CovertFact, type CovertRecord, type CovertSeal, type Player } from "./types";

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
  /** The sender's report: one line for the tidings, the telling, the lines. */
  detail: string;
  story: string;
  facts?: CovertFact[];
  /** Spy missions: the result at a glance. */
  seal?: CovertSeal;
  /** Scout reports: how far every line can be trusted. */
  reliability?: number;
  /** Spy missions: the party's strength against the watch. */
  strength?: number;
  /** Spy missions that crossed the wall: the target's own report. */
  suffered?: { detail: string; story: string; facts: CovertFact[]; seal?: CovertSeal };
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
    return { ...base, intercepted: 0, exposed: false, ...m };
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
    ...m.sent,
    suffered: m.suffered,
    resourcesDestroyed: m.resourcesDestroyed,
    resourcesStolen: m.resourcesStolen,
    gearDestroyed: m.gearDestroyed,
  };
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
