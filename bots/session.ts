// ONE LOGIN (spec/ai_bots.md, "A session").
//
//   1. read the briefing
//   2. housekeeping — code, every time, no judgement
//   3. the brain decides — an LLM if one answers, the rules if none does
//   4. the action layer carries the decision out, under the directives
//   5. memory is updated and the next login is set
//
// Both kinds of bot run exactly this. Only step 3 differs.

import { applyRules } from "../lib/constants/rules";
import { Actions } from "./actions";
import type { Brain } from "./brains/brain";
import { RulesBrain } from "./brains/rules";
import type { Store } from "./db";
import { GameDown, type GameClient } from "./game/client";
import { foldHistory, learn, type Summariser } from "./memory";
import { HOUSEKEEPING, byKey, menu } from "./playbooks";
import { msToTick, nextLogin, retryAt } from "./scheduler";
import type { Appointment, BotRow, Briefing, Ctx, Decision, Mode } from "./types";
import { clockRunning } from "./view";

export interface SessionDeps {
  game: GameClient;
  db: Store;
  /** The brain for this bot, or null to run on the rules alone. */
  brainFor(bot: BotRow): Brain | null;
  summarise?: Summariser;
  now(): number;
}

export type SessionEnd = "done" | "no-empire" | "game-down";

export interface SessionReport {
  end: SessionEnd;
  brain: string;
  actions: number;
  notes: string[];
}

/** A small seeded generator, so a session can be replayed from its seed. */
function seeded(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const rules = new RulesBrain();

export async function runSession(deps: SessionDeps, bot: BotRow): Promise<SessionReport> {
  const { game, db } = deps;
  const nowMs = deps.now();
  const rng = seeded(hash(`${bot.botId}:${nowMs}`));
  const notes: string[] = [];

  let b: Briefing | null;
  try {
    b = await game.briefing(bot.token, bot.lastTick);
  } catch (e) {
    if (!(e instanceof GameDown)) throw e;
    bot.nextLoginMs = retryAt(nowMs, rng);
    db.saveBot(bot);
    return { end: "game-down", brain: "none", actions: 0, notes: [(e as Error).message] };
  }
  if (!b) {
    // No empire under this key: the age has turned, or the bot was retired.
    // The founder (founder.ts) notices and founds it anew; nothing to do here.
    bot.nextLoginMs = nowMs + 30 * 60_000;
    db.saveBot(bot);
    return { end: "no-empire", brain: "none", actions: 0, notes: [] };
  }
  // The age's rules, before anything plans with the game's own functions.
  if (b.rules) applyRules(b.rules.key ? b.rules.values : null, b.rules.key);

  const due = db.appointments(bot.botId).filter((a) => a.atTick <= msToTick(b!, nowMs) + 1);
  const appointment: Appointment | undefined = due[0];
  const mode: Mode = appointment ? "appointment" : clockRunning(b) ? "clock" : "normal";
  // A brain that cannot even be built is the same as one that does not answer.
  let brain: Brain | null = null;
  try {
    brain = deps.brainFor(bot);
  } catch (e) {
    notes.push(`no brain (${(e as Error).message.slice(0, 80)}); the rules take over`);
  }

  const act = new Actions(game, bot.token, `${bot.botId}:${b.meta.eraNumber}:${b.meta.tick}:${Math.floor(nowMs / 1000)}`);
  const ctx: Ctx = {
    b,
    bot,
    char: bot.character,
    act,
    db,
    mode,
    llmUp: brain !== null,
    appointment,
    rng,
    notes,
    log: (line) => notes.push(line),
    refresh: async () => {
      const fresh = await game.briefing(bot.token, bot.lastTick);
      if (fresh) ctx.b = fresh;
      act.stale = false;
    },
  };
  act.ctx = ctx;
  const fresh = async () => {
    if (act.stale) await ctx.refresh();
  };

  let decision: Decision = { intents: [], brain: "rules" };
  try {
    // ── Housekeeping ────────────────────────────────────────────────────────
    for (const p of HOUSEKEEPING()) {
      if (act.spent) break;
      await fresh();
      if (p.want(ctx) <= 0) continue;
      const r = await p.run(ctx);
      if (r.did && r.note) notes.push(r.note);
    }

    // ── The brain ───────────────────────────────────────────────────────────
    await fresh();
    // An appointment names the playbook it was made for (a planned strike,
    // support for a clanmate's). That is run first, whatever else is decided:
    // the other party is counting on it.
    if (appointment) {
      const p = byKey(appointment.kind);
      if (p) {
        const r = await p.run(ctx, appointment.payload);
        notes.push(`appointment ${p.key}: ${r.note ?? (r.did ? "done" : "nothing to do")}`);
        await fresh();
      }
    }
    if (brain) {
      try {
        decision = await brain.decide(ctx, menu(ctx));
      } catch (e) {
        if (e instanceof GameDown) throw e;
        notes.push(`brain failed (${(e as Error).message.slice(0, 80)}); the rules take over`);
        ctx.llmUp = false;
        decision = await rules.decide(ctx, menu(ctx));
      }
    } else {
      decision = await rules.decide(ctx, menu(ctx));
    }
    if (decision.brain === "rules") ctx.llmUp = false;

    // ── Carrying it out ─────────────────────────────────────────────────────
    try {
      await carryOut(ctx, decision, fresh);
    } catch (e) {
      if (e instanceof GameDown) throw e;
      // A session that fails midway is finished by the rules, so a half-run
      // plan is closed safely rather than left hanging.
      notes.push(`plan failed midway (${(e as Error).message.slice(0, 80)}); finished by the rules`);
      ctx.llmUp = false;
      await fresh();
      await carryOut(ctx, await rules.decide(ctx, menu(ctx)), fresh);
    }
    if (appointment) db.finishAppointment(appointment.id);
    for (const a of due.slice(1)) db.finishAppointment(a.id); // anything else that fell due is past
  } catch (e) {
    if (!(e instanceof GameDown)) throw e;
    notes.push(`game went away mid-session: ${(e as Error).message}`);
    record(deps, bot, ctx, decision, notes);
    bot.nextLoginMs = retryAt(nowMs, rng);
    db.saveBot(bot);
    return { end: "game-down", brain: decision.brain, actions: act.count, notes };
  }

  // ── Memory and the next login ─────────────────────────────────────────────
  if (decision.queue) db.set(bot.botId, "queue", decision.queue.slice(0, 8));
  if (decision.lesson) learn(db, bot, decision.lesson);
  for (const x of decision.expect ?? []) db.addExpectation(bot.botId, x.what, ctx.b.meta.tick, x.byTick);
  if (decision.note) notes.push(decision.note);
  record(deps, bot, ctx, decision, notes);
  await foldHistory(db, bot, deps.summarise);

  bot.lastTick = ctx.b.meta.tick;
  bot.eraNumber = ctx.b.meta.eraNumber;
  bot.nextLoginMs = nextLogin(bot, ctx.b, mode, db.appointments(bot.botId), nowMs, rng);
  db.saveBot(bot);
  return { end: "done", brain: decision.brain, actions: act.count, notes };
}

async function carryOut(ctx: Ctx, decision: Decision, fresh: () => Promise<void>): Promise<void> {
  for (const intent of decision.intents) {
    if (ctx.act.spent) break;
    await fresh();
    if (intent.playbook) {
      const p = byKey(intent.playbook);
      if (!p || p.tier === "housekeeping") continue;
      const r = await p.run(ctx, intent.params ?? {});
      if (r.did && r.note) ctx.log(`${p.key}: ${r.note}`);
    } else if (intent.cmd) {
      const r = await ctx.act.cmd(intent.cmd, intent.args ?? {});
      ctx.log(`${intent.cmd}${r.ok ? "" : ` refused (${(r.message ?? "").slice(0, 60)})`}`);
    }
  }
  for (const letter of decision.letters ?? []) {
    if (ctx.act.spent) break;
    const channel = letter.toId === "clan" ? "clan" : `dm:${letter.toId}`;
    const r = await ctx.act.cmd("chat", { channel, body: letter.body });
    if (r.ok) ctx.log(`wrote to ${letter.toId === "clan" ? "the clan" : letter.toId}`);
  }
}

function record(deps: SessionDeps, bot: BotRow, ctx: Ctx, decision: Decision, notes: string[]): void {
  deps.db.addSession({
    botId: bot.botId,
    eraNumber: ctx.b.meta.eraNumber,
    tick: ctx.b.meta.tick,
    atMs: deps.now(),
    mode: ctx.mode,
    brain: decision.brain,
    summary: notes.join("; ").slice(0, 600) || "nothing to do",
    actions: ctx.act.count,
    tokensIn: decision.tokensIn ?? 0,
    tokensOut: decision.tokensOut ?? 0,
  });
}
