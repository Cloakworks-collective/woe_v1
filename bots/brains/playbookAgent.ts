// THE PLAYBOOK AGENT — type A (spec/ai_bots.md, "Two kinds of bot").
//
// One model call a login. The model is shown the menu — the playbooks open to
// this bot now, with how much the rules want each — and names the ones to run,
// in order. It never issues a command: every playbook is code, and every
// command that code issues passes the directives.
//
// What the model returns is data, and is used only after it has been checked:
//
//   {
//     "plan":    [{ "playbook": key, "params"?: {…}, "why"?: text }],
//     "letters"?: [{ "toId": handle | "clan", "body": text }],
//     "queue"?:   [{ "kind": "build"|"research", "id" } | { "kind": "train", "type", "tier", "count" }],
//     "judged"?:  [{ "id": number, "outcome": "met"|"missed" }],
//     "lesson"?:  text,
//     "expect"?:  [{ "what": text, "byTick": number }],
//     "note"?:    text
//   }
//
// An answer with no `plan` list is no answer: the cheaper model is asked, and
// if that fails too this throws and the session runs the rules.

import type { Ctx, Decision, Intent } from "../types";
import type { Brain, MenuItem } from "./brain";
import { vetLetters } from "./letters";
import { jsonObject, type Llm } from "./llm";
import { applyJudged, applyRelations, playbookPrompt, readCommon, type Handles } from "./prompt";

/** Playbooks one plan may name. */
export const PLAN_CAP = 10;
const WHY_CHARS = 120;

/**
 * One entry of a model's plan as an intent, or null if it may not run.
 * A playbook must be on this login's menu: that rules out keys that do not
 * exist, housekeeping (which has already run), leader playbooks for a bot that
 * leads nothing, and anything the playbook itself says is not open now.
 */
export function playbookIntent(item: unknown, menu: MenuItem[], handles: Handles): Intent | null {
  if (!item || typeof item !== "object") return null;
  const { playbook, params, why } = item as { playbook?: unknown; params?: unknown; why?: unknown };
  if (typeof playbook !== "string") return null;
  const on = menu.find((m) => m.playbook.key === playbook.trim());
  if (!on || on.playbook.tier === "housekeeping") return null;
  const intent: Intent = { playbook: on.playbook.key };
  if (params && typeof params === "object" && !Array.isArray(params)) {
    intent.params = handles.resolve(params as Record<string, unknown>);
  }
  if (typeof why === "string" && why.trim()) intent.why = why.trim().slice(0, WHY_CHARS);
  return intent;
}

export class PlaybookAgent implements Brain {
  constructor(private llm: Llm) {}

  async decide(ctx: Ctx, menu: MenuItem[]): Promise<Decision> {
    const prompt = playbookPrompt(ctx, menu);
    const answer = await this.llm.ask(ctx.bot.botId, prompt.messages, (text) => {
      const o = jsonObject(text);
      return o && Array.isArray(o.plan) ? o : null;
    });
    const o = answer.value;

    const intents: Intent[] = [];
    const seen = new Set<string>();
    for (const item of o.plan as unknown[]) {
      if (intents.length >= PLAN_CAP) break;
      const intent = playbookIntent(item, menu, prompt.handles);
      // Naming a playbook twice does not run it twice.
      if (!intent || seen.has(intent.playbook!)) continue;
      seen.add(intent.playbook!);
      intents.push(intent);
    }

    applyJudged(ctx, o.judged, prompt.due);
    applyRelations(ctx, o.relations, prompt.handles);
    const letters = vetLetters(ctx, prompt.handles.letters(o.letters, ctx.b));
    return {
      intents,
      letters: letters.length ? letters : undefined,
      ...readCommon(ctx, o),
      brain: answer.brain,
      tokensIn: answer.tokensIn,
      tokensOut: answer.tokensOut,
    };
  }
}
