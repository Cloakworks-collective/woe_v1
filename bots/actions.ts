// THE ACTION LAYER — the only way a bot touches the game.
//
// Every command from every brain and every playbook goes through `cmd`, which:
//   · checks it against the directives (directives.ts)
//   · counts it against the session's budget
//   · sends it with an idempotency key, so a retry after a lost reply is safe
//   · records it, for the session summary and for the brain's next look
//
// It never decides anything. It can only refuse.

import type { CommandReply, GameClient } from "./game/client";
import { GameDown } from "./game/client";
import { forbids, noteGiven } from "./directives";
import type { Ctx } from "./types";

/** Commands a session may issue before it is stopped. */
export const ACTIONS_PER_SESSION = 80;

export interface Done {
  name: string;
  args: Record<string, unknown>;
  ok: boolean;
  message?: string;
  battleId?: string;
}

export class Actions {
  done: Done[] = [];
  /** True once a command has changed the world, until the briefing is re-read. */
  stale = false;
  private seq = 0;
  private counters = { letters: 0, clanLines: 0 };
  ctx!: Ctx;

  constructor(
    private game: GameClient,
    private token: string,
    /** Unique per session: the stem of every idempotency key. */
    private sessionKey: string,
    private budget = ACTIONS_PER_SESSION,
  ) {}

  get count(): number {
    return this.done.length;
  }
  get spent(): boolean {
    return this.done.length >= this.budget;
  }
  get succeeded(): number {
    return this.done.filter((d) => d.ok).length;
  }

  /**
   * Issue one command. Never throws for a refusal — the reply says why — and
   * throws GameDown only when the game cannot be reached at all.
   */
  async cmd(name: string, args: Record<string, unknown> = {}, opts: { ordered?: boolean } = {}): Promise<CommandReply> {
    if (this.spent) return this.note(name, args, { ok: false, message: "session budget spent" });
    const refusal = forbids(this.ctx, name, args, this.counters, opts);
    if (refusal) return this.note(name, args, { ok: false, message: refusal });

    const idem = `${this.sessionKey}:${this.seq++}`;
    let reply: CommandReply;
    try {
      reply = await this.game.cmd(this.token, name, args, idem);
    } catch (e) {
      if (!(e instanceof GameDown)) throw e;
      // Once more, with the SAME key: if the first try landed, this is answered
      // from the game's record and nothing runs twice.
      reply = await this.game.cmd(this.token, name, args, idem);
    }
    if (reply.ok) {
      this.stale = true;
      if (name === "chat") {
        if (String(args.channel) === "clan") this.counters.clanLines++;
        else this.counters.letters++;
      }
      if (name === "clanGift") noteGiven(this.ctx, "gift", String(args.what), Number(args.amount));
      if (name === "clanDeposit") noteGiven(this.ctx, "deposit", String(args.what), Number(args.amount));
    }
    return this.note(name, args, reply);
  }

  /** Issue a command and say only whether it went through. */
  async ok(name: string, args: Record<string, unknown> = {}, opts: { ordered?: boolean } = {}): Promise<boolean> {
    return (await this.cmd(name, args, opts)).ok;
  }

  private note(name: string, args: Record<string, unknown>, reply: CommandReply): CommandReply {
    this.done.push({ name, args, ok: reply.ok, message: reply.message, battleId: reply.battleId });
    return reply;
  }
}
