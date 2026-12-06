// The game, in memory. The same pipeline and the same briefing builder the
// real server uses, with no HTTP, no database and no clock of its own — the
// caller advances time. Tests and the sandbox run (`bots/sim.ts`) play whole
// ages through this in seconds.

import { randomUUID } from "node:crypto";
import { buildBriefing } from "../../lib/server/briefing";
import { applyOneCommand } from "../../lib/server/pipeline";
import { activeWorldId, logWindows, type World } from "../../lib/server/store";
import { TICKS_PER_HOUR } from "../../lib/constants";
import { drainOutboxToMemory, pruneMemoryLogs, resetMemoryLogs, useMemoryLogs } from "../../lib/server/logs";
import { runOneTick, seedWorld, updateCrown } from "../../lib/server/world";
import type { Briefing } from "../types";
import { GameDown, type BotPlan, type CommandReply, type FoundReply, type GameClient, type OperatorView } from "./client";

export class SandboxGame implements GameClient {
  world: World;
  /** token → the account it opens. */
  private tokens = new Map<string, string>();
  private accounts = new Set<string>();
  plan: BotPlan = { bots: 100, botClans: 2, botClanSize: 16 };
  /** Set to make every call fail, to test what a bot does when the game is away. */
  down = false;

  constructor(world?: World) {
    // No database: the logs live in memory, and the outbox empties into them.
    // A new sandbox is a new world, so it starts with none.
    useMemoryLogs();
    resetMemoryLogs();
    this.world = world ?? seedWorld(new Date());
  }

  /** Move what the last call filed out of the world, as the live server's
   *  write would, so the world stays the size it is in production. */
  private settle(): void {
    drainOutboxToMemory(this.world, activeWorldId());
  }

  /** Advance the world by whole ticks. */
  tick(n = 1, nowMs = Date.now()): void {
    for (let i = 0; i < n; i++) runOneTick(this.world, nowMs);
    // The live server stamps this as it runs due ticks; the scheduler turns
    // ticks into wall-clock time from it.
    this.world.meta.lastTickAt = new Date(nowMs).toISOString();
    updateCrown(this.world, nowMs);
    this.settle();
    // Entries past their windows go, as the live game's writes sweep them.
    if (this.world.meta.tickNumber % TICKS_PER_HOUR === 0) {
      pruneMemoryLogs(activeWorldId(), this.world.meta.tickNumber, logWindows());
    }
  }

  private player(token: string) {
    const accountId = this.tokens.get(token);
    if (!accountId) return undefined;
    return Object.values(this.world.players).find((p) => p.accountId === accountId);
  }

  async briefing(token: string, since?: number): Promise<Briefing | null> {
    if (this.down) throw new GameDown("sandbox is down");
    const p = this.player(token);
    if (!p) return null;
    // A briefing is JSON over the wire; clone so a bot can never reach into the world.
    return structuredClone(await buildBriefing(this.world, p, since)) as Briefing;
  }

  async cmd(token: string, name: string, args: Record<string, unknown>, idem: string): Promise<CommandReply> {
    if (this.down) throw new GameDown("sandbox is down");
    const p = this.player(token);
    if (!p) return { ok: false, message: "unauthenticated" };
    if (name === "createEmpire" || name === "grantCharter" || name === "syncPlayer" || name === "claimEmpire") {
      return { ok: false, message: "That is not a command you may issue." };
    }
    const reply = applyOneCommand(this.world, p.id, name, { ...structuredClone(args), __idem: idem }).result;
    this.settle();
    return reply;
  }

  async operatorView(): Promise<OperatorView> {
    return {
      eraNumber: this.world.meta.eraNumber,
      tick: this.world.meta.tickNumber,
      winner: this.world.meta.winner ?? null,
      plan: this.plan,
      botCap: 1000,
      bots: [...this.accounts].map((botId) => {
        const p = Object.values(this.world.players).find((q) => q.accountId === botId);
        return {
          botId,
          empire: p ? { playerId: p.id, name: p.name, clanId: p.clanId ?? null, spokenFor: p.spokenFor ?? null } : null,
        };
      }),
    };
  }

  async found(body: { name: string; race: string; botId?: string; spokenFor?: string; rotate?: boolean }): Promise<FoundReply> {
    const botId = body.botId ?? randomUUID();
    const fresh = !this.accounts.has(botId);
    const playerId = randomUUID();
    const r = applyOneCommand(this.world, playerId, "createEmpire", {
      name: body.name,
      race: body.race,
      accountId: botId,
      agent: true,
      spokenFor: body.spokenFor ?? "",
    }).result;
    if (!r.ok) return { ok: false, status: 409, error: r.message ?? "refused" };
    this.accounts.add(botId);
    let agentToken: string | null = null;
    if (fresh || body.rotate) {
      agentToken = `woe_agent_${randomUUID().replace(/-/g, "")}`;
      for (const [t, a] of this.tokens) if (a === botId) this.tokens.delete(t);
      this.tokens.set(agentToken, botId);
    }
    return { ok: true, botId, playerId, agentToken, eraNumber: this.world.meta.eraNumber };
  }

  async retire(botId: string): Promise<boolean> {
    for (const [t, a] of this.tokens) if (a === botId) this.tokens.delete(t);
    return this.accounts.has(botId);
  }

  /** Found a human-style empire, for tests that need a player who is not a bot. */
  addHuman(name: string, race = "human"): string {
    const id = randomUUID();
    applyOneCommand(this.world, id, "createEmpire", { name, race, accountId: `human-${id}` });
    return id;
  }

  /** Issue a command as any empire, for tests. */
  as(playerId: string, name: string, args: Record<string, unknown> = {}): CommandReply {
    return applyOneCommand(this.world, playerId, name, args).result;
  }
}
