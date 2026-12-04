// Which brain a bot gets.
//
//   no key, or today's tokens are spent   null: the session runs the rules
//   a playbook bot (type A)               the playbook agent
//   a guide bot (type B)                  the guide agent
//
// A brain that is handed out can still fail (the model is down, its answer is
// unusable): it throws, and the session falls back to the rules for that login.

import type { Store } from "../db";
import type { Summariser } from "../memory";
import type { BotRow } from "../types";
import type { Brain } from "./brain";
import { GuideAgent } from "./guideAgent";
import { Llm } from "./llm";
import { PlaybookAgent } from "./playbookAgent";
import { makeSummariser } from "./summarise";

export interface BrainConfig {
  /** The OpenRouter key. Null = no LLM: every bot runs on the rules. */
  openRouterKey: string | null;
  primaryModel: string;
  cheapModel: string;
  baseUrl?: string;
  /** Tokens (in + out) one bot may spend in a UTC day before it falls back to the rules. */
  perBotDailyTokens: number;
  /** Tokens all bots together may spend in a UTC day. */
  globalDailyTokens: number;
  /** Injected in tests. */
  fetch?: typeof fetch;
}

export interface Brains {
  /** The brain for this bot, or null to run it on the rules alone. */
  brainFor(bot: BotRow): Brain | null;
  /** Folds old sessions into a digest; undefined when there is no LLM. */
  summarise?: Summariser;
}

export function makeBrains(cfg: BrainConfig, db: Store, now: () => number): Brains {
  if (!cfg.openRouterKey) return { brainFor: () => null };
  const llm = new Llm(cfg, db, now);
  // The agents hold no state of their own, so one of each serves every bot.
  const playbook = new PlaybookAgent(llm);
  const guide = new GuideAgent(llm);
  return {
    brainFor: (bot) => (llm.budgetSpent(bot.botId) ? null : bot.kind === "guide" ? guide : playbook),
    summarise: makeSummariser(llm),
  };
}
