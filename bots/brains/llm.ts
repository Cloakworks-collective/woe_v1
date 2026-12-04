// THE MODEL CLIENT — one way out to an LLM, for every brain.
//
// OpenRouter's chat-completions API (POST {baseUrl}/chat/completions). It does
// four things and decides nothing:
//
//   · a timeout, so one slow model cannot hold a session open
//   · token accounting, from the reply's own `usage`
//   · daily budgets, per bot and for all bots together, read and written
//     through the bot server's database (UTC days)
//   · THE FALLBACK LADDER: the primary model → the cheaper model → throw.
//     The session catches the throw and runs the rules ("dumber, not down").
//
// A rung fails when the model cannot be reached, answers an error, or answers
// something the caller's `parse` cannot use. The key is sent as a Bearer header
// and appears nowhere else: not in an error, not in a log. Nothing is sent but
// the model's name and the prompt, and the prompt holds only what is in the
// game.

import type { Store } from "../db";
import type { BrainUsed } from "../types";
import type { BrainConfig } from "./index";

export const DEFAULT_BASE_URL = "https://openrouter.ai/api/v1";
/** How long one model call may take before the next rung is tried. */
export const LLM_TIMEOUT_MS = 45_000;
/** The most a model may write back in one call. */
export const LLM_MAX_OUTPUT_TOKENS = 1_200;
/** Cool and repeatable: a brain is choosing from a menu, not writing a story. */
export const LLM_TEMPERATURE = 0.4;
export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/** Which rung of the ladder answered. */
export type Rung = "llm" | "cheap";

export interface Answer<T> {
  value: T;
  /** `"llm"` = the primary model, `"cheap"` = the cheaper one. */
  brain: Extract<BrainUsed, Rung>;
  /** Everything spent getting this answer, failed rungs included. */
  tokensIn: number;
  tokensOut: number;
}

/** Every rung failed, or the budget is spent. The session runs the rules. */
export class LlmDown extends Error {}

/** The UTC day a moment falls in, as the spend table keys it. */
export const utcDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** A rough count for a reply that came back without `usage`. */
export const roughTokens = (text: string): number => Math.ceil(text.length / 4);

/**
 * The JSON object in a model's reply, or null. Models wrap JSON in code fences
 * and chatter around it even when asked not to, so this takes the outermost
 * braces and nothing else.
 */
export function jsonObject(text: string): Record<string, unknown> | null {
  const from = text.indexOf("{");
  const to = text.lastIndexOf("}");
  if (from < 0 || to <= from) return null;
  try {
    const v: unknown = JSON.parse(text.slice(from, to + 1));
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export class Llm {
  private fetch: typeof fetch;
  private url: string;

  constructor(
    private cfg: BrainConfig,
    private db: Store,
    private now: () => number,
    private timeoutMs = LLM_TIMEOUT_MS,
  ) {
    this.fetch = cfg.fetch ?? fetch;
    this.url = `${(cfg.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "")}/chat/completions`;
  }

  get hasKey(): boolean {
    return Boolean(this.cfg.openRouterKey);
  }

  /** Has this bot, or have all bots together, spent today's tokens? */
  budgetSpent(botId: string): boolean {
    const day = utcDay(this.now());
    const mine = this.db.spendOn(day, botId);
    if (mine.tokensIn + mine.tokensOut >= this.cfg.perBotDailyTokens) return true;
    const all = this.db.spendOn(day);
    return all.tokensIn + all.tokensOut >= this.cfg.globalDailyTokens;
  }

  /** A model may be asked on this bot's behalf right now. */
  available(botId: string): boolean {
    return this.hasKey && !this.budgetSpent(botId);
  }

  /**
   * Ask down the ladder until a model gives something `parse` accepts.
   * `parse` returns null for an answer it cannot use. `rungs` narrows the
   * ladder: the summariser, for one, only ever asks the cheap model.
   */
  async ask<T>(
    botId: string,
    messages: ChatMessage[],
    parse: (text: string) => T | null,
    opts: { rungs?: Rung[]; maxTokens?: number } = {},
  ): Promise<Answer<T>> {
    if (!this.hasKey) throw new LlmDown("no model key");
    const models: Record<Rung, string> = { llm: this.cfg.primaryModel, cheap: this.cfg.cheapModel };
    let tokensIn = 0;
    let tokensOut = 0;
    const why: string[] = [];

    const ladder: Rung[] = opts.rungs ?? ["llm", "cheap"];
    for (const rung of ladder) {
      // Checked before every rung: a failed primary call is still paid for,
      // and may itself have been the call that emptied the day's budget.
      if (this.budgetSpent(botId)) {
        why.push("budget spent");
        break;
      }
      // One model set for both rungs is one rung: do not ask it twice.
      if (rung === "cheap" && models.cheap === models.llm && ladder.includes("llm")) continue;
      try {
        const reply = await this.call(models[rung], messages, opts.maxTokens ?? LLM_MAX_OUTPUT_TOKENS);
        tokensIn += reply.tokensIn;
        tokensOut += reply.tokensOut;
        this.db.addSpend(utcDay(this.now()), botId, reply.tokensIn, reply.tokensOut);
        const value = parse(reply.text);
        if (value !== null) return { value, brain: rung, tokensIn, tokensOut };
        why.push(`${rung}: unusable answer`);
      } catch (e) {
        why.push(`${rung}: ${(e as Error).message}`);
      }
    }
    throw new LlmDown(why.join("; ") || "no model answered");
  }

  /** One call to one model. Throws on anything but a reply with text in it. */
  private async call(model: string, messages: ChatMessage[], maxTokens: number): Promise<{ text: string; tokensIn: number; tokensOut: number }> {
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    // The race is for a fetch that ignores its signal; the abort is for one that honours it.
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        abort.abort();
        reject(new Error("timed out"));
      }, this.timeoutMs);
    });
    try {
      const res = await Promise.race([
        this.fetch(this.url, {
          method: "POST",
          headers: { authorization: `Bearer ${this.cfg.openRouterKey}`, "content-type": "application/json" },
          body: JSON.stringify({
            model,
            messages,
            response_format: { type: "json_object" },
            max_tokens: maxTokens,
            temperature: LLM_TEMPERATURE,
          }),
          signal: abort.signal,
        }),
        late,
      ]);
      // The body of an error is not repeated: a provider may echo the request.
      if (!res.ok) throw new Error(`model answered ${res.status}`);
      const body = (await Promise.race([res.json(), late])) as {
        choices?: { message?: { content?: unknown } }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number };
        error?: unknown;
      };
      const text = body.choices?.[0]?.message?.content;
      if (typeof text !== "string" || !text.trim()) throw new Error(body.error ? "model returned an error" : "empty answer");
      const sent = messages.reduce((n, m) => n + roughTokens(m.content), 0);
      const count = (v: unknown, fallback: number) => (Number.isFinite(Number(v)) && Number(v) >= 0 && v != null ? Math.floor(Number(v)) : fallback);
      return {
        text,
        tokensIn: count(body.usage?.prompt_tokens, sent),
        tokensOut: count(body.usage?.completion_tokens, roughTokens(text)),
      };
    } catch (e) {
      // Only the kind of failure is kept. A network error's message can carry
      // the URL but never the key, which travels only in a header.
      const msg = e instanceof Error ? e.message : "failed";
      throw new Error(/timed out|abort/i.test(msg) ? "timed out" : msg.slice(0, 80));
    } finally {
      clearTimeout(timer);
    }
  }
}
