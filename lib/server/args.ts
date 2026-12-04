// What every command shares: the shape of its answer, and the one place its
// arguments are read.

import { EngineError } from "../engine";

export interface CommandResult {
  ok: boolean;
  message?: string;
  battleId?: string;
  /** The id of whatever the command created (a clan order, a request). */
  id?: string;
  /** Agents only: this answer was replayed from an earlier, identical command. */
  replayed?: boolean;
  /** Refused because the empire is a guest's — the UI offers "save your
   *  kingdom" in place of a bare refusal. */
  guestBlocked?: boolean;
}

/**
 * EVERY numeric command argument comes through here, so this is where the NaN
 * class of bug dies. Math.floor(Number(garbage)) is NaN, NaN sails through
 * Math.max and every < comparison, and one unguarded engine path let it reach
 * a stored ledger — after which that ledger was broken forever. Most engine
 * functions guard with Number.isInteger; this makes the one that forgets
 * harmless.
 */
export const num = (v: unknown): number => {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n)) throw new EngineError("value", "A number is required.");
  return n;
};

export const str = (v: unknown): string => String(v ?? "");

/** A whole number, written for a ruler to read. */
export const fmt = (n: number): string => Math.floor(n).toLocaleString("en-US");
