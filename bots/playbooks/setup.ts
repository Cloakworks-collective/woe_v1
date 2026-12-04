// SETUP — playbooks 7–10. Things done once an era, or decided once.

import { EXAM } from "../../lib/constants/exam";
import { TURNS_PER_DAY } from "../../lib/constants";
import { examSealed, examState, level, setRecruitHour } from "../../lib/engine";
import type { Ctx } from "../types";
import { inClan, inPeace, me, shielded, tick } from "../view";
import { assign, move, raise } from "./common";
import { fundTrainer } from "./economy";
import { did, group, NO, steps } from "./kit";

/** Invitations this bot may accept, oldest first. */
function openInvitations(ctx: Ctx) {
  return ctx.b.invitations.filter((i) => i.refusal === null);
}

async function sitExam(ctx: Ctx): Promise<string | null> {
  const p = me(ctx.b);
  if (examSealed(p)) return null;
  let answered = 0;
  // The bank of questions is the game's own rulebook; a bot knows the rules.
  for (let i = examState(p).answered; i < EXAM.length && !ctx.act.spent; i++) {
    if (!(await ctx.act.ok("examAnswer", { index: i, choice: EXAM[i].answer }))) break;
    answered++;
  }
  return answered ? `sat the Collegium examination (${answered} answers)` : null;
}

const OPENING: { id: "grange" | "sawyers_mill" | "masons_quarry" | "deepvein_mine" | "drill_yard" | "walls"; role?: string; share?: number }[] = [
  { id: "grange", role: "farmers", share: 0.3 },
  { id: "sawyers_mill", role: "lumberjacks", share: 0.25 },
  { id: "masons_quarry", role: "quarrymen", share: 0.2 },
  { id: "deepvein_mine", role: "miners", share: 0.15 },
  { id: "drill_yard" },
  { id: "walls" },
];

/** True until every opening building stands. */
function openingUnfinished(ctx: Ctx): boolean {
  return OPENING.some((o) => level(me(ctx.b), o.id) < 1);
}

async function openingBook(ctx: Ctx): Promise<string | null> {
  const raised: string[] = [];
  const peasants = me(ctx.b).idlePeasants;
  for (const o of OPENING) {
    if (level(me(ctx.b), o.id) < 1 && (await raise(ctx, o.id)) > 0) raised.push(o.id);
    // The Drill Yard is the one opening building the first goods cannot pay for.
    // Once the producers are working, gold buys the wood and stone it still lacks.
    if (o.id === "drill_yard" && level(me(ctx.b), o.id) < 1 && (await fundTrainer(ctx))) raised.push(o.id);
    if (o.role && o.share && level(me(ctx.b), o.id) >= 1 && (me(ctx.b).workers as Record<string, number>)[o.role] === 0) {
      await assign(ctx, o.role, Math.min(me(ctx.b).idlePeasants, Math.floor(peasants * o.share)));
    }
  }
  return raised.length ? `opening: raised ${raised.join(", ")}` : null;
}

export const setup = group("setup", [
  {
    id: 7,
    key: "answer-invitations",
    title: "Answer invitations",
    summary: "A free agent accepts the earliest clan invitation waiting; a reserved bot accepts only its own clan's.",
    want: (ctx) => (!inClan(ctx.b) && openInvitations(ctx).length > 0 ? 95 : 0),
    run: async (ctx) => {
      if (inClan(ctx.b)) return NO;
      // Whoever invited first gets the bot. It does not weigh the offers.
      for (const inv of openInvitations(ctx)) {
        if (await ctx.act.ok("clanAcceptInvite", { clanId: inv.clanId })) return did(`joined ${inv.name}`);
      }
      return NO;
    },
  },
  {
    id: 8,
    key: "opening-book",
    title: "Opening book",
    summary: "First producers, first workers, the Walls, and the Collegium examination for its one-time endowment.",
    want: (ctx) => (openingUnfinished(ctx) || !examSealed(me(ctx.b)) ? 92 : 0),
    run: (ctx) =>
      steps(
        ctx,
        sitExam,
        // The endowment is paid by the game, not by a move made here: read the
        // purse again before spending it.
        async (c) => (c.act.stale ? void (await c.refresh()) : undefined),
        openingBook,
      ),
  },
  {
    id: 9,
    key: "set-dawn",
    title: "Set the dawn hour",
    summary: "Moves the realm's daily dawn, once an era, to an hour the bot is awake for.",
    want: (ctx) => (me(ctx.b).recruitHourChanged ? 0 : 40),
    run: async (ctx) => {
      if (me(ctx.b).recruitHourChanged) return NO;
      // Dawn an hour after the bot's own waking time, so it is there to house
      // the settlers and to see what the night did.
      const wakeMin = (ctx.bot.wakeOffsetMin + 7 * 60 + 60) % (24 * 60);
      const offset = Math.floor(wakeMin / 10) % TURNS_PER_DAY;
      const ok = await move(ctx, "setRecruitHour", { offset }, (p) => setRecruitHour(p, offset, tick(ctx.b)));
      return ok ? did("moved the dawn to suit its waking hours") : NO;
    },
  },
  {
    id: 10,
    key: "peace-and-shield",
    title: "Era peace and shield",
    summary: "Builds undisturbed under the opening peace and the newcomer shield; attacking drops the shield.",
    // A posture, not an act: while it holds, the offence playbooks stand down.
    want: (ctx) => (inPeace(ctx.b) || shielded(ctx.b) ? 35 : 0),
    run: async (ctx) => {
      const holding = inPeace(ctx.b) || shielded(ctx.b);
      ctx.db.set(ctx.bot.botId, "holdShield", holding);
      return holding ? did("building under the shield; no attacks") : NO;
    },
  },
]);

/** Whether the bot is keeping its shield, which the offence playbooks respect. Every bot does: no character raids from under one. */
export const holdingShield = (ctx: Ctx): boolean => inPeace(ctx.b) || shielded(ctx.b);
