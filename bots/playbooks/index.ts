// The playbook registry: all 79, in the order of spec/ai_bots.md.

import type { Ctx, Playbook } from "../types";
import { leadsBotClan } from "../view";
import { army } from "./army";
import { clanLeader } from "./clanLeader";
import { clanMember } from "./clanMember";
import { defence } from "./defence";
import { economy } from "./economy";
import { endgame } from "./endgame";
import { housekeeping } from "./housekeeping";
import { intel } from "./intel";
import { market } from "./market";
import { offence } from "./offence";
import { raiding } from "./raiding";
import { setup } from "./setup";
import { spend } from "./spend";

export const PLAYBOOKS: Playbook[] = [
  ...housekeeping,
  ...setup,
  ...economy,
  ...army,
  ...defence,
  ...intel,
  ...offence,
  ...market,
  ...clanMember,
  ...clanLeader,
  ...endgame,
  ...raiding,
  ...spend,
].sort((a, b) => a.id - b.id);

export const byKey = (key: string): Playbook | undefined => PLAYBOOKS.find((p) => p.key === key);

export const HOUSEKEEPING = (): Playbook[] => PLAYBOOKS.filter((p) => p.tier === "housekeeping");

/**
 * What a brain may choose from this session: every chosen playbook and
 * operation that wants to run at all, most wanted first. Leader playbooks are
 * offered only to the leader of a bot clan.
 */
export function menu(ctx: Ctx): { playbook: Playbook; want: number }[] {
  return PLAYBOOKS.filter((p) => p.tier !== "housekeeping")
    // ...and to a founder whose clan does not exist yet: playbook 66 raises the banner.
    .filter((p) => !p.leaderOnly || leadsBotClan(ctx.b) || (ctx.bot.founder && Boolean(ctx.bot.spokenFor) && ctx.b.clan === null))
    .map((playbook) => ({ playbook, want: safeWant(playbook, ctx) }))
    .filter((m) => m.want > 0)
    .sort((a, b) => b.want - a.want);
}

function safeWant(p: Playbook, ctx: Ctx): number {
  try {
    return p.want(ctx);
  } catch {
    return 0; // a playbook that cannot read the briefing does not get to run on it
  }
}
