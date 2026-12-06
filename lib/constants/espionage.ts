// Espionage constants — spies and scouts (spec/espionage.md).
// Every number lives in covertBalance.ts; this file shapes the mission list
// for the engine and the UI.

export * from "./covertBalance";

import { COVERT_OPS, type CovertOpId } from "./covertBalance";
import { rebuiltOnRules } from "./rules";

export interface CovertOpMeta {
  id: CovertOpId;
  arm: "spy" | "scout";
  name: string;
  desc: string;
  /** The level of the house that unlocks it (Ranger's Lodge for scouts, Shadow
   *  Guild for spies), and the multiplier on its turn price. */
  level: number;
}

const ALL = () => Object.entries(COVERT_OPS).map(([id, o]) => ({ id, ...o })) as unknown as CovertOpMeta[];

/** Scouts: the whole intelligence arm. Never caught. */
export const SCOUT_OPS: CovertOpMeta[] = rebuiltOnRules(() => (ALL().filter((o) => o.arm === "scout")));

/** Spies: the whole destruction arm. A caught spy names you. */
export const SPY_OPS: CovertOpMeta[] = rebuiltOnRules(() => (ALL().filter((o) => o.arm === "spy")));

export function covertOp(id: string): CovertOpMeta | undefined {
  return ALL().find((o) => o.id === id);
}
