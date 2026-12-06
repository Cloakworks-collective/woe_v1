// TEST ONLY. A covert order's result with its words, as the two reports it
// files would read: the sender's on the result itself, the target's under
// `suffered`. The engine stores figures; tests that check the wording read it
// through here, the same `describeCovert` every page and the API use.

import { covertRecords, describeCovert, runCovertOp as runRaw, type CovertResult } from "../engine/espionageOps";
import type { CovertView, Player } from "../engine/types";

export type Worded = Omit<CovertResult, "suffered"> &
  Pick<CovertView, "detail" | "story" | "facts" | "seal" | "opName"> & { suffered?: CovertView };

export function worded(r: CovertResult, sender: Player, target: Player): Worded {
  const { sent, suffered } = covertRecords(r, { sent: "sent", suffered: "suffered" }, 0, sender, target);
  const v = describeCovert(sent);
  return { ...r, opName: v.opName, detail: v.detail, story: v.story, facts: v.facts, seal: v.seal, suffered: suffered && describeCovert(suffered) };
}

/** `runCovertOp`, worded. */
export function runCovertOp(...args: Parameters<typeof runRaw>): Worded {
  return worded(runRaw(...args), args[0], args[1]);
}
