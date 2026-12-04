// CONFIGURATION — everything the bot server reads from its environment
// (spec/ai_bots.md, "Hosting", "Safeguards", "Models and cost").
//
// One place, read once at start, validated together: a bad value stops the
// service with every problem listed, rather than surfacing at the first login
// that happens to need it. Nothing here prints a secret; `describeConfig` is
// the only thing that should be logged.

import type { BrainConfig } from "./brains";

/**
 * PLACEHOLDERS. These are OpenRouter model ids the owner will choose after
 * comparing models in the sandbox (`pnpm bots:sim`). Set BOT_PRIMARY_MODEL and
 * BOT_CHEAP_MODEL; do not rely on these staying sensible.
 */
export const PLACEHOLDER_PRIMARY_MODEL = "anthropic/claude-haiku-4.5";
export const PLACEHOLDER_CHEAP_MODEL = "google/gemini-2.5-flash-lite";

/**
 * PLACEHOLDER budgets, in tokens (in + out) per UTC day. Sized from the spec's
 * rough scale: a playbook agent spends about 90k a day and a guide agent up to
 * 750k, so a million a bot leaves room for a clock day without leaving the
 * door open; thirty million covers a hundred bots at one in five guides.
 */
export const DEFAULT_PER_BOT_DAILY_TOKENS = 1_000_000;
export const DEFAULT_GLOBAL_DAILY_TOKENS = 30_000_000;

export interface Config {
  /** The game's base URL, no trailing slash. */
  gameUrl: string;
  /** `woe_op_…`, minted on the game's admin page. Secret. */
  operatorKey: string;
  /** Secret. Null = no LLM: every bot runs on the rules. */
  openRouterKey: string | null;
  primaryModel: string;
  cheapModel: string;
  /** The share of NEW bots that are guide agents (type B), 0–1. */
  guideShare: number;
  dbPath: string;
  /** Sessions run at once. */
  concurrency: number;
  perBotDailyTokens: number;
  globalDailyTokens: number;
  adminPort: number;
  /** The interface the admin API listens on. Loopback unless told otherwise. */
  adminHost: string;
  /** Secret. Null = the admin API does not start. */
  adminSecret: string | null;
  /** Sessions run and are logged, but no command is sent to the game. */
  shadow: boolean;
}

/** Thrown by `loadConfig` with every problem found, one per line. */
export class ConfigError extends Error {
  constructor(public problems: string[]) {
    super(`bad configuration:\n${problems.map((p) => `  · ${p}`).join("\n")}`);
  }
}

type Env = Record<string, string | undefined>;

const text = (env: Env, key: string): string => (env[key] ?? "").trim();

/** Reads numbers out of the environment, collecting what is wrong with them. */
function reader(env: Env, problems: string[]) {
  return {
    whole(key: string, fallback: number, lo: number, hi: number): number {
      const raw = text(env, key);
      if (!raw) return fallback;
      const n = Number(raw);
      if (!Number.isInteger(n) || n < lo || n > hi) {
        problems.push(`${key} must be a whole number from ${lo} to ${hi}`);
        return fallback;
      }
      return n;
    },
    share(key: string, fallback: number): number {
      const raw = text(env, key);
      if (!raw) return fallback;
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 0 || n > 1) {
        problems.push(`${key} must be a number from 0 to 1`);
        return fallback;
      }
      return n;
    },
  };
}

/**
 * The part of the configuration the brains need. Separate from `loadConfig`
 * because the sandbox run uses it without a game or an operator key.
 */
export function brainConfig(env: Env = process.env, problems: string[] = []): BrainConfig {
  const read = reader(env, problems);
  return {
    openRouterKey: text(env, "OPENROUTER_API_KEY") || null,
    primaryModel: text(env, "BOT_PRIMARY_MODEL") || PLACEHOLDER_PRIMARY_MODEL,
    cheapModel: text(env, "BOT_CHEAP_MODEL") || PLACEHOLDER_CHEAP_MODEL,
    perBotDailyTokens: read.whole("BOT_PER_BOT_DAILY_TOKENS", DEFAULT_PER_BOT_DAILY_TOKENS, 0, 1e12),
    globalDailyTokens: read.whole("BOT_GLOBAL_DAILY_TOKENS", DEFAULT_GLOBAL_DAILY_TOKENS, 0, 1e12),
  };
}

/** Read and validate the whole configuration. Throws `ConfigError`. */
export function loadConfig(env: Env = process.env): Config {
  const problems: string[] = [];
  const read = reader(env, problems);

  const gameUrl = (text(env, "WOE_GAME_URL") || "http://localhost:3000").replace(/\/+$/, "");
  try {
    const u = new URL(gameUrl);
    if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("not http");
  } catch {
    problems.push("WOE_GAME_URL must be an http(s) URL, e.g. http://localhost:3000");
  }

  const operatorKey = text(env, "WOE_OPERATOR_KEY");
  if (!operatorKey) problems.push("WOE_OPERATOR_KEY is required: mint an operator key on the game's /admin page");
  else if (!operatorKey.startsWith("woe_op_")) problems.push("WOE_OPERATOR_KEY must be an operator key (it starts with woe_op_)");

  const brains = brainConfig(env, problems);

  const shadowRaw = text(env, "BOT_SHADOW");
  if (shadowRaw && shadowRaw !== "0" && shadowRaw !== "1") problems.push('BOT_SHADOW must be "1" or "0"');

  const cfg: Config = {
    gameUrl,
    operatorKey,
    openRouterKey: brains.openRouterKey,
    primaryModel: brains.primaryModel,
    cheapModel: brains.cheapModel,
    guideShare: read.share("BOT_GUIDE_SHARE", 0.2),
    dbPath: text(env, "BOT_DB_PATH") || "./data/bots.sqlite",
    concurrency: read.whole("BOT_CONCURRENCY", 4, 1, 64),
    perBotDailyTokens: brains.perBotDailyTokens,
    globalDailyTokens: brains.globalDailyTokens,
    adminPort: read.whole("BOT_ADMIN_PORT", 8790, 1, 65535),
    adminHost: text(env, "BOT_ADMIN_HOST") || "127.0.0.1",
    adminSecret: text(env, "BOT_ADMIN_SECRET") || null,
    shadow: shadowRaw === "1",
  };
  if (cfg.adminSecret !== null && cfg.adminSecret.length < 16) {
    problems.push("BOT_ADMIN_SECRET must be at least 16 characters (try: openssl rand -hex 24)");
  }
  if (problems.length) throw new ConfigError(problems);
  return cfg;
}

/** The brains' view of a full configuration. */
export function brainsOf(cfg: Config): BrainConfig {
  return {
    openRouterKey: cfg.openRouterKey,
    primaryModel: cfg.primaryModel,
    cheapModel: cfg.cheapModel,
    perBotDailyTokens: cfg.perBotDailyTokens,
    globalDailyTokens: cfg.globalDailyTokens,
  };
}

/** The configuration as it may be logged: every secret reduced to set / not set. */
export function describeConfig(cfg: Config): Record<string, string | number | boolean> {
  return {
    gameUrl: cfg.gameUrl,
    operatorKey: cfg.operatorKey ? "set" : "not set",
    openRouterKey: cfg.openRouterKey ? "set" : "not set (every bot runs on the rules)",
    primaryModel: cfg.primaryModel,
    cheapModel: cfg.cheapModel,
    guideShare: cfg.guideShare,
    dbPath: cfg.dbPath,
    concurrency: cfg.concurrency,
    perBotDailyTokens: cfg.perBotDailyTokens,
    globalDailyTokens: cfg.globalDailyTokens,
    admin: cfg.adminSecret ? `${cfg.adminHost}:${cfg.adminPort}` : "off (BOT_ADMIN_SECRET not set)",
    shadow: cfg.shadow,
  };
}
