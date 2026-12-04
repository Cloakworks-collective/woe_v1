// THE RULES CHOOSER — a working bot with no LLM at all.
//
// It plays conservatively: grow, defend, take only clear revenges, start no
// wars. It has no judgement of its own; every playbook already says how much
// it wants to run (`want`), and this simply runs the most wanted, after
// whatever the last LLM session left in the standing queue.

import type { Ctx, Decision, Intent, QueueItem } from "../types";
import type { Brain, MenuItem } from "./brain";
import { cannedLetters } from "./letters";

/** Playbooks the rules will run in one login. */
export const RULES_PLAYBOOKS_PER_LOGIN = 10;
/** Below this a playbook is something the bot could do, not something it should. */
export const RULES_WANT_FLOOR = 30;

function queueIntent(q: QueueItem): Intent | null {
  if (q.kind === "build" && q.id) return { cmd: "build", args: { id: q.id }, why: "standing queue" };
  if (q.kind === "research" && q.id) return { cmd: "setResearch", args: { field: q.id }, why: "standing queue" };
  if (q.kind === "train" && q.type && q.tier && q.count) {
    return { cmd: "trainTroops", args: { type: q.type, tier: q.tier, count: q.count }, why: "standing queue" };
  }
  return null;
}

export class RulesBrain implements Brain {
  async decide(ctx: Ctx, menu: MenuItem[]): Promise<Decision> {
    const queued = ctx.db
      .queue(ctx.bot.botId)
      .slice(0, 3)
      .map(queueIntent)
      .filter((i): i is Intent => i !== null);
    // The queue is advice left by a brain that could see further; it is spent
    // as it is used, so a stale one cannot run forever.
    if (queued.length) ctx.db.set(ctx.bot.botId, "queue", ctx.db.queue(ctx.bot.botId).slice(3));

    const chosen = menu
      .filter((m) => m.want >= RULES_WANT_FLOOR)
      .slice(0, RULES_PLAYBOOKS_PER_LOGIN)
      .map((m): Intent => ({ playbook: m.playbook.key, why: `want ${m.want}` }));

    // With no model a bot says only a few fixed things, chosen by rule (letters.ts).
    const letters = cannedLetters(ctx);

    return { intents: [...queued, ...chosen], letters: letters.length ? letters : undefined, brain: "rules" };
  }
}
