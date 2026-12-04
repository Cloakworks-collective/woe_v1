// A brain turns a briefing into a decision. There are three, and they all
// answer the same question in the same shape:
//
//   rules           fixed priorities; always available; what a bot runs on
//                   when no model can be reached ("dumber, not down")
//   playbook agent  an LLM picks playbooks from the menu          (type A)
//   guide agent     an LLM reads the guides and issues commands   (type B)

import type { Ctx, Decision, Playbook } from "../types";

export interface MenuItem {
  playbook: Playbook;
  want: number;
}

export interface Brain {
  decide(ctx: Ctx, menu: MenuItem[]): Promise<Decision>;
}
