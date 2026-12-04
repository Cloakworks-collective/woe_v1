// How the bot server reaches the game. One interface, two implementations:
// HTTP against a running game (this file), and an in-process world for tests
// and the sandbox (game/sandbox.ts). Nothing above this layer knows which.

import type { Briefing } from "../types";

export interface CommandReply {
  ok: boolean;
  message?: string;
  battleId?: string;
  id?: string;
  replayed?: boolean;
}

export interface BotPlan {
  bots: number;
  botClans: number;
  botClanSize: number;
}

export interface OperatorView {
  eraNumber: number;
  tick: number;
  winner: unknown;
  plan: BotPlan;
  botCap: number;
  bots: { botId: string; empire: { playerId: string; name: string; clanId: string | null; spokenFor: string | null } | null }[];
}

export type FoundReply =
  | { ok: true; botId: string; playerId: string; agentToken: string | null; eraNumber: number }
  | { ok: false; error: string; status: number };

export interface GameClient {
  /** Agent key. Throws GameDown when the game cannot be reached. */
  briefing(token: string, since?: number): Promise<Briefing | null>;
  /** Agent key. `idem` makes a retry after a lost reply safe. */
  cmd(token: string, name: string, args: Record<string, unknown>, idem: string): Promise<CommandReply>;
  /** Operator key. */
  operatorView(): Promise<OperatorView>;
  found(body: { name: string; race: string; botId?: string; spokenFor?: string; rotate?: boolean }): Promise<FoundReply>;
  retire(botId: string): Promise<boolean>;
}

/** The game did not answer: a network error or a 5xx. Not a refusal. */
export class GameDown extends Error {}

export class HttpGame implements GameClient {
  constructor(
    private baseUrl: string,
    private operatorKey: string,
    private timeoutMs = 20_000,
  ) {}

  private async call(path: string, key: string, init: RequestInit = {}): Promise<{ status: number; body: unknown }> {
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl.replace(/\/$/, "")}${path}`, {
        ...init,
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json", ...(init.headers ?? {}) },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (e) {
      throw new GameDown(`game unreachable: ${(e as Error).message}`);
    }
    if (res.status >= 500) throw new GameDown(`game answered ${res.status}`);
    const body = await res.json().catch(() => ({}));
    return { status: res.status, body };
  }

  async briefing(token: string, since?: number): Promise<Briefing | null> {
    const q = since !== undefined && since >= 0 ? `?since=${since}` : "";
    const r = await this.call(`/api/briefing${q}`, token);
    return r.status === 200 ? (r.body as Briefing) : null;
  }

  async cmd(token: string, name: string, args: Record<string, unknown>, idem: string): Promise<CommandReply> {
    const r = await this.call(`/api/cmd/${encodeURIComponent(name)}`, token, {
      method: "POST",
      body: JSON.stringify(args),
      headers: { "idempotency-key": idem },
    });
    if (r.status === 401) return { ok: false, message: "unauthenticated" };
    return r.body as CommandReply;
  }

  async operatorView(): Promise<OperatorView> {
    const r = await this.call("/api/agents", this.operatorKey);
    if (r.status !== 200) throw new GameDown(`operator key refused (${r.status})`);
    return r.body as OperatorView;
  }

  async found(body: { name: string; race: string; botId?: string; spokenFor?: string; rotate?: boolean }): Promise<FoundReply> {
    const r = await this.call("/api/agents", this.operatorKey, { method: "POST", body: JSON.stringify(body) });
    if (r.status === 200) return r.body as FoundReply;
    return { ok: false, status: r.status, error: String((r.body as { error?: string }).error ?? "refused") };
  }

  async retire(botId: string): Promise<boolean> {
    const r = await this.call(`/api/agents/${encodeURIComponent(botId)}`, this.operatorKey, { method: "DELETE" });
    return r.status === 200;
  }
}
