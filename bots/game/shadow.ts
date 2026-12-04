// SHADOW MODE (spec/ai_bots.md, "Safeguards"): a bot plans but sends nothing.
//
// For trying a new model or a new guide against the live world without it
// touching the world. The wrapper sits where the game client sits, so nothing
// above it knows: the session reads real briefings, the brain decides, the
// action layer checks the directives — and every command that would have been
// sent is logged here and answered "ok" instead.
//
// Only `cmd` is held back. Reads pass through, and so do the operator's own
// found and retire: a shadow run still needs empires to read briefings for.
// Because nothing lands, each briefing shows the world unchanged, so a shadow
// bot will plan the same first moves at every login. That is expected.

import type { Briefing } from "../types";
import type { CommandReply, FoundReply, GameClient, OperatorView } from "./client";

export interface ShadowedCommand {
  name: string;
  args: Record<string, unknown>;
}

export class ShadowGame implements GameClient {
  /** How many commands have been held back since start. */
  held = 0;

  constructor(
    private inner: GameClient,
    private log: (line: string) => void = () => {},
  ) {}

  briefing(token: string, since?: number): Promise<Briefing | null> {
    return this.inner.briefing(token, since);
  }

  async cmd(_token: string, name: string, args: Record<string, unknown>, _idem: string): Promise<CommandReply> {
    this.held++;
    // The token is never logged: it is the bot's key to its empire.
    this.log(`shadow: would send ${name} ${JSON.stringify(args).slice(0, 300)}`);
    return { ok: true, message: "shadow" };
  }

  operatorView(): Promise<OperatorView> {
    return this.inner.operatorView();
  }

  found(body: { name: string; race: string; botId?: string; spokenFor?: string; rotate?: boolean }): Promise<FoundReply> {
    return this.inner.found(body);
  }

  retire(botId: string): Promise<boolean> {
    return this.inner.retire(botId);
  }
}
