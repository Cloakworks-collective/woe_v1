// THE GUIDE AGENT — type B (spec/ai_bots.md, "Two kinds of bot").
//
// The model reads the rules digest, the guides for its situation and the
// command catalog, and returns the commands themselves. It may also name a
// playbook from the menu when it would rather leave a routine job to code.
//
//   {
//     "actions": [{ "cmd": name, "args": {…}, "why"?: text }
//                 | { "playbook": key, "params"?: {…}, "why"?: text }],
//     "letters"?: [{ "toId": handle | "clan", "body": text }],
//     "queue"?, "judged"?, "lesson"?, "expect"?, "note"?   as for the playbook agent
//   }
//
// Nothing it returns is trusted. A command must be one the catalog lists, with
// the arguments the catalog gives it and nothing else; anything that does not
// fit is dropped before it reaches the action layer, where the directives then
// check what is left. `chat` is not among the commands: words go only through
// `letters`.
//
// ROUNDS. One round is a prompt, an answer, and a checked list of intents. The
// last round's intents are returned for the session to carry out. With more
// than one round (`GUIDE_ROUNDS`, one for now), each earlier round's intents
// are carried out here, through the same action layer, and the next prompt
// shows what came of them over a fresh briefing.

import { CATALOG, type CatalogEntry } from "../../lib/server/catalog";
import { guidesFor } from "../guides";
import { byKey } from "../playbooks";
import type { Ctx, Decision, Intent } from "../types";
import type { Brain, MenuItem } from "./brain";
import { vetLetters } from "./letters";
import { jsonObject, type Llm, type Rung } from "./llm";
import { playbookIntent } from "./playbookAgent";
import { COMMANDS_WITHHELD, Handles, applyJudged, applyRelations, guidePrompt, readCommon } from "./prompt";

/** Commands and playbooks one answer may ask for. */
export const ACTIONS_CAP = 25;
/** Model calls in one login. */
export const GUIDE_ROUNDS = 1;
const WHY_CHARS = 120;
const ARG_CHARS = 300;

const COMMANDS = new Map<string, CatalogEntry>(CATALOG.filter((c) => !COMMANDS_WITHHELD.has(c.name)).map((c) => [c.name, c]));

/**
 * One argument, checked against what the catalog says it takes, or undefined
 * if it does not fit. The catalog's descriptions are written for people, so
 * only three shapes are enforced; anything else must simply be a short plain
 * value, and the game itself judges the rest.
 *
 *   "a|b|c"      one of those words
 *   "0..1"       a number in that range
 *   "int …"      a whole number
 */
function vetArg(spec: string, v: unknown): string | number | boolean | undefined {
  if (typeof v !== "string" && typeof v !== "number" && typeof v !== "boolean") return undefined;
  if (typeof v === "number" && !Number.isFinite(v)) return undefined;
  if (/^[\w-]+(\|[\w-]+)+$/.test(spec)) {
    return spec.split("|").includes(String(v)) ? v : undefined;
  }
  const range = /^(-?\d+(?:\.\d+)?)\.\.(-?\d+(?:\.\d+)?)/.exec(spec);
  if (range) {
    const n = Number(v);
    return typeof v !== "boolean" && Number.isFinite(n) && n >= Number(range[1]) && n <= Number(range[2]) ? n : undefined;
  }
  if (/^int\b/.test(spec)) {
    const n = Number(v);
    return typeof v !== "boolean" && String(v).trim() !== "" && Number.isFinite(n) ? Math.trunc(n) : undefined;
  }
  if (typeof v === "string") return v.trim() && v.length <= ARG_CHARS ? v.trim() : undefined;
  return v;
}

/**
 * A command's arguments as the catalog allows them, or null if the command is
 * not one a bot may issue or a required argument is missing or wrong.
 * Arguments the catalog does not list are dropped.
 */
export function vetCommand(cmd: unknown, args: unknown): Record<string, unknown> | null {
  if (typeof cmd !== "string") return null;
  const entry = COMMANDS.get(cmd.trim());
  if (!entry) return null;
  const given = args && typeof args === "object" && !Array.isArray(args) ? (args as Record<string, unknown>) : {};
  const out: Record<string, unknown> = {};
  for (const [key, spec] of Object.entries(entry.args)) {
    const optional = key.endsWith("?");
    const arg = optional ? key.slice(0, -1) : key;
    const absent = given[arg] === undefined || given[arg] === null;
    if (absent) {
      if (optional) continue;
      return null;
    }
    const v = vetArg(spec, given[arg]);
    if (v === undefined) return null;
    out[arg] = v;
  }
  return out;
}

interface Round {
  o: Record<string, unknown>;
  intents: Intent[];
  rung: Rung;
  tokensIn: number;
  tokensOut: number;
}

export class GuideAgent implements Brain {
  constructor(
    private llm: Llm,
    private rounds = GUIDE_ROUNDS,
  ) {}

  /** One prompt, one answer, one checked list of intents. */
  private async round(ctx: Ctx, menu: MenuItem[], handles: Handles, results: string[], rungs?: Rung[]): Promise<Round> {
    const { guides } = guidesFor(ctx, menu.map((m) => m.playbook.key));
    const prompt = guidePrompt(ctx, menu, guides, results, handles);
    const answer = await this.llm.ask(
      ctx.bot.botId,
      prompt.messages,
      (text) => {
        const o = jsonObject(text);
        return o && Array.isArray(o.actions) ? o : null;
      },
      { rungs },
    );
    const o = answer.value;

    const intents: Intent[] = [];
    for (const item of o.actions as unknown[]) {
      if (intents.length >= ACTIONS_CAP) break;
      if (!item || typeof item !== "object") continue;
      const a = item as { cmd?: unknown; args?: unknown; playbook?: unknown; why?: unknown };
      if (a.playbook !== undefined) {
        const intent = playbookIntent(a, menu, handles);
        if (intent) intents.push(intent);
        continue;
      }
      const args = vetCommand(a.cmd, handles.resolve(a.args));
      if (!args) continue;
      const intent: Intent = { cmd: String(a.cmd).trim(), args };
      if (typeof a.why === "string" && a.why.trim()) intent.why = a.why.trim().slice(0, WHY_CHARS);
      intents.push(intent);
    }
    applyJudged(ctx, o.judged, prompt.due);
    applyRelations(ctx, o.relations, handles);
    return { o, intents, rung: answer.brain, tokensIn: answer.tokensIn, tokensOut: answer.tokensOut };
  }

  /**
   * Carry out an earlier round's intents, so the next round can see what came
   * of them. The same two paths the session uses, and the same action layer:
   * the directives and the session's budget of commands apply here too.
   */
  private async carryOut(ctx: Ctx, intents: Intent[]): Promise<string[]> {
    const results: string[] = [];
    for (const intent of intents) {
      if (ctx.act.spent) break;
      if (ctx.act.stale) await ctx.refresh();
      if (intent.playbook) {
        const p = byKey(intent.playbook);
        if (!p || p.tier === "housekeeping") continue;
        const r = await p.run(ctx, intent.params ?? {});
        results.push(`${p.key}: ${r.note ?? (r.did ? "done" : "nothing to do")}`);
        if (r.did && r.note) ctx.log(`${p.key}: ${r.note}`);
      } else if (intent.cmd) {
        const r = await ctx.act.cmd(intent.cmd, intent.args ?? {});
        const line = `${intent.cmd}${r.ok ? " went through" : ` refused (${(r.message ?? "").slice(0, 60)})`}`;
        results.push(line);
        ctx.log(line);
      }
    }
    if (ctx.act.stale) await ctx.refresh();
    return results;
  }

  async decide(ctx: Ctx, menu: MenuItem[]): Promise<Decision> {
    // One set of handles for the whole login, so @3 means the same ruler in every round.
    const handles = new Handles();
    const results: string[] = [];
    let last = await this.round(ctx, menu, handles, results);
    let tokensIn = last.tokensIn;
    let tokensOut = last.tokensOut;
    const first = last.rung;

    for (let i = 1; i < this.rounds && last.intents.length && !ctx.act.spent; i++) {
      results.push(...(await this.carryOut(ctx, last.intents)));
      last.intents = []; // done here; not for the session to do again
      try {
        // A later round stays on the model that answered the first.
        const next = await this.round(ctx, menu, handles, results, first === "cheap" ? ["cheap"] : undefined);
        tokensIn += next.tokensIn;
        tokensOut += next.tokensOut;
        last = next;
      } catch {
        // The model went away between rounds. What was done stands, and the
        // login ends on what the earlier round said.
        break;
      }
    }

    const letters = vetLetters(ctx, handles.letters(last.o.letters, ctx.b));
    return {
      intents: last.intents,
      letters: letters.length ? letters : undefined,
      ...readCommon(ctx, last.o),
      brain: first,
      tokensIn,
      tokensOut,
    };
  }
}
