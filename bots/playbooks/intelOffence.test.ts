// Intelligence (32–38) and offence (39–48), against the game in memory.
//
// Each test arranges two or three empires by hand, builds a session context
// the way session.ts does, and runs one playbook.

import { describe, expect, it } from "vitest";
import { covertOp } from "../../lib/constants";
import { spyMinimumTurns, type Player } from "../../lib/engine";
import { Actions } from "../actions";
import { CHARACTERS } from "../character";
import { Store } from "../db";
import { foundMissing } from "../founder";
import { SandboxGame } from "../game/sandbox";
import { runSession, type SessionDeps } from "../session";
import type { Appointment, BotRow, Ctx, Temper } from "../types";
import { byKey } from "./index";
import { SPY_TURN_MULTIPLE, picture, sabotage, scout, scoutFor, shortlist } from "./intel";
import { revengeBar, revengeLimit } from "../directives";
import { judge, softeningTick } from "./offence";
import { battlesOf } from "../../lib/testing/logs";

function rngOf(seed: number) {
  let a = seed;
  return () => {
    a = (a * 1664525 + 1013904223) >>> 0;
    return a / 4294967296;
  };
}

/** One bot ("the hero") in a seeded world, with a strong army and a full shadow service. */
async function world(temper: Temper = "neutral") {
  const game = new SandboxGame();
  game.plan = { bots: 1, botClans: 0, botClanSize: 4 };
  const db = new Store();
  let now = Date.parse(game.world.meta.lastTickAt);
  const deps: SessionDeps = { game, db, brainFor: () => null, now: () => now };
  await foundMissing(game, db, { guideShare: 0, rng: rngOf(7), now: () => now });
  const bot = db.bots()[0];
  bot.character = { ...CHARACTERS[temper] };
  db.saveBot(bot);
  const heroId = Object.values(game.world.players).find((p) => p.isAgent)!.id;
  const hero = () => game.world.players[heroId];

  const set = (id: string, f: (p: Player) => void) => f(game.world.players[id]);
  set(heroId, (p) => {
    p.shieldUntilTick = 0;
    p.idlePeasants = 1000;
    p.army.footmen.light = 600;
    p.army.scouts = 80;
    p.army.spies = 40;
    p.buildings.rangers_lodge = 10;
    p.buildings.shadow_guild = 10;
    p.buildings.muster_hall = 80;
    p.buildings.hearthstead = 150;
    p.resources.food = 2_000_000;
    p.gold = 200_000;
    p.bankedGold = 0;
  });

  return {
    game,
    db,
    deps,
    bot: () => db.bot(bot.botId)!,
    heroId,
    hero,
    set,
    /** A human-run empire with no shield, a given army and goods lying outside its stores. */
    rival(name: string, footmen: number, peasants = 1600): string {
      const id = game.addHuman(name);
      set(id, (p) => {
        p.shieldUntilTick = 0;
        p.idlePeasants = peasants;
        p.army.footmen.light = footmen;
        p.buildings.muster_hall = 400;
        p.resources.food = 2_000_000;
        p.resources.wood = 60_000;
        p.turnsAvailable = 200;
      });
      return id;
    },
    advance(ticks: number) {
      now += ticks * 600_000;
      game.tick(ticks, now);
    },
    /** A session's context, built the way session.ts builds it. The rules alone unless `llmUp`. */
    async ctx(o: { llmUp?: boolean; appointment?: Appointment } = {}): Promise<Ctx> {
      const row: BotRow = db.bot(bot.botId)!;
      const b = (await game.briefing(row.token, row.lastTick))!;
      const act = new Actions(game, row.token, `${row.botId}:test:${now}:${Math.random()}`);
      const notes: string[] = [];
      const ctx: Ctx = {
        b,
        bot: row,
        char: row.character,
        act,
        db,
        mode: o.appointment ? "appointment" : "normal",
        llmUp: Boolean(o.llmUp),
        appointment: o.appointment,
        rng: rngOf(3),
        notes,
        log: (line) => notes.push(line),
        refresh: async () => {
          const fresh = await game.briefing(row.token, row.lastTick);
          if (fresh) ctx.b = fresh;
          act.stale = false;
        },
      };
      act.ctx = ctx;
      return ctx;
    },
    battles: (mode: string) => battlesOf(game.world).filter((x) => x.attackerId === heroId && x.mode === mode),
  };
}

const book = (key: string) => byKey(key)!;

describe("intelligence", () => {
  it("shortlists rulers it can reach inside the score band, and nobody else", async () => {
    const w = await world();
    const victim = w.rival("Victim", 40);
    const shielded = w.rival("Shielded", 40);
    const away = w.rival("Away", 40);
    const tiny = w.rival("Tiny", 5, 20);
    w.set(shielded, (p) => (p.shieldUntilTick = 10_000_000));
    w.set(away, (p) => (p.onVacation = true));

    const ctx = await w.ctx();
    const ids = shortlist(ctx, 50).map((t) => t.id);
    expect(ids).toContain(victim);
    expect(ids).not.toContain(shielded);
    expect(ids).not.toContain(away);
    expect(ids).not.toContain(tiny);
    expect(ids).not.toContain(w.heroId);

    const r = await book("target-shortlist").run(ctx);
    expect(r.did).toBe(true);
    expect(r.note).toContain("Victim");
  });

  it("scouts a target and reads the report into a picture of its army", async () => {
    const w = await world();
    const victim = w.rival("Victim", 120);
    const ctx = await w.ctx();

    const report = await scout(ctx, victim, "map_army");
    expect(report).not.toBeNull();
    expect(report!.reliability).toBeGreaterThanOrEqual(0.6);
    const seen = picture(ctx, victim).army!;
    expect(seen.regulars).toBeGreaterThan(120 * 0.6);
    expect(seen.regulars).toBeLessThan(120 * 1.4);
    expect(seen.footmen.light).toBe(seen.regulars);

    // The playbook runs the missions it has no fresh report of, and only those.
    const r = await book("scout-target").run(ctx, { targetId: victim });
    expect(r.did).toBe(true);
    expect(r.note).not.toContain("map_army");
    expect(picture(ctx, victim).goods!.outside).toBeGreaterThan(30_000);
    // Nobody is told, and nobody is handed a revenge.
    expect(w.game.world.players[victim].recentAttackers).toHaveLength(0);
  });

  it("sends spies with triple turns, so the wall falls and nobody is caught", async () => {
    const w = await world();
    const victim = w.rival("Victim", 120);
    w.set(victim, (p) => {
      p.buildings.walls = 3;
      p.army.scouts = 30;
    });
    const ctx = await w.ctx();

    const r = await sabotage(ctx, victim, "sabotage_walls");
    expect(r?.done).toBe(true);
    expect(r?.exposed).toBe(false);
    const sent = ctx.act.done.find((d) => d.name === "covert")!;
    const least = spyMinimumTurns(covertOp("sabotage_walls")!, Number(sent.args.agents));
    expect(sent.args.turns).toBe(least * SPY_TURN_MULTIPLE);
    expect(w.game.world.players[victim].wallIntegrity).toBeLessThan(1);
    expect(w.game.world.players[victim].recentAttackers).toHaveLength(0);
    expect(w.hero().army.spies).toBe(40);
  });

  it("builds its corps only when the purse runs to it", async () => {
    const w = await world();
    w.set(w.heroId, (p) => {
      p.buildings.rangers_lodge = 0;
      p.buildings.shadow_guild = 0;
      p.gold = 5000;
    });
    expect(book("covert-corps").want(await w.ctx())).toBe(0);

    w.set(w.heroId, (p) => {
      p.gold = 5_000_000;
      p.resources.wood = p.resources.stone = p.resources.ore = 1_000_000;
    });
    const ctx = await w.ctx();
    expect(book("covert-corps").want(ctx)).toBeGreaterThan(0);
    expect((await book("covert-corps").run(ctx)).did).toBe(true);
    const p = w.hero();
    expect((p.buildings.rangers_lodge ?? 0) + (p.buildings.shadow_guild ?? 0)).toBeGreaterThan(0);
  });
});

describe("unprovoked attacks", () => {
  it("a neutral bot raids only on a scout report that shows clearly good odds", async () => {
    const w = await world("neutral");
    const victim = w.rival("Victim", 40);
    let ctx = await w.ctx();
    // No report yet: the odds are unknown, so it does not want to.
    expect(book("raid").want(ctx)).toBe(0);
    expect((await book("raid").run(ctx)).did).toBe(false);
    expect(w.battles("raid")).toHaveLength(0);

    await scoutFor(ctx, victim, ["map_army", "survey_resources"]);
    ctx = await w.ctx();
    expect(book("raid").want(ctx)).toBeGreaterThanOrEqual(30);
    const r = await book("raid").run(ctx);
    expect(r.did).toBe(true);
    expect(w.battles("raid")).toHaveLength(1);
    expect(w.battles("raid")[0].defenderId).toBe(victim);

    // The reckoning waits for the next login, then settles once.
    ctx = await w.ctx();
    expect(book("after-battle").want(ctx)).toBeGreaterThan(0);
    expect((await book("after-battle").run(ctx)).note).toContain("Victim");
    expect(book("after-battle").want(await w.ctx())).toBe(0);
  });

  it("a neutral bot leaves a stronger neighbour alone", async () => {
    const w = await world("neutral");
    const strong = w.rival("Strong", 900, 1500);
    const ctx = await w.ctx();
    await scoutFor(ctx, strong, ["map_army", "survey_resources"]);
    expect((await book("raid").run(await w.ctx())).did).toBe(false);
    expect(w.battles("raid")).toHaveLength(0);
  });

  it("a friendly bot raids too: character changes how often, not whether", async () => {
    const w = await world("friendly");
    const victim = w.rival("Victim", 40);
    await scoutFor(await w.ctx(), victim, ["map_army", "survey_resources"]);
    const ctx = await w.ctx();
    expect(book("raid").want(ctx)).toBeGreaterThanOrEqual(30);
    expect((await book("raid").run(ctx)).did).toBe(true);
    expect(w.battles("raid")).toHaveLength(1);
    // Its day is shorter than an angry bot's: six attacks at most, against fifteen.
    expect(CHARACTERS.friendly.attacksPerDay).toEqual([5, 6]);
    expect(CHARACTERS.neutral.attacksPerDay).toEqual([6, 10]);
    expect(CHARACTERS.angry.attacksPerDay).toEqual([10, 15]);
  });

  it("takes a real fight against a near equal, where regulars die on both sides", async () => {
    const w = await world("neutral");
    // 600 footmen against 500: too close for them to lay down arms.
    const equal = w.rival("Equal", 500, 1500);
    await scoutFor(await w.ctx(), equal, ["map_army", "survey_resources"]);
    const fight = judge(await w.ctx(), equal, "raid", "loot");
    expect(fight.forecast?.yields).toBe(false);
    expect(fight.forecast!.myLost).toBeGreaterThan(0);
    expect(fight.go).toBe(true);
    expect((await book("raid").run(await w.ctx())).did).toBe(true);
    expect(w.battles("raid")).toHaveLength(1);
    expect(w.battles("raid")[0].yielded).toBeFalsy();
  });

  it("no bot attacks while it keeps its shield", async () => {
    const w = await world("neutral");
    const victim = w.rival("Victim", 40);
    await scoutFor(await w.ctx(), victim, ["map_army", "survey_resources"]);
    w.set(w.heroId, (p) => (p.shieldUntilTick = 10_000_000));
    const ctx = await w.ctx();
    expect(book("raid").want(ctx)).toBe(0);
    expect((await book("raid").run(ctx, { targetId: victim })).did).toBe(false);
    expect(w.battles("raid")).toHaveLength(0);
  });

  it("starts no fight while its clan posture is to stand down or shelter", async () => {
    const w = await world("neutral");
    const victim = w.rival("Victim", 40);
    await scoutFor(await w.ctx(), victim, ["map_army", "survey_resources"]);
    const tick = w.game.world.meta.tickNumber;
    for (const what of ["stand_down", "shelter"]) {
      w.db.set(w.bot().botId, "posture", { what, untilTick: tick + 50 });
      expect(book("raid").want(await w.ctx()), what).toBe(0);
      expect(book("raid").want(await w.ctx({ llmUp: true })), what).toBe(0);
    }
    // Pressing, or a posture that has run out, holds nothing back.
    w.db.set(w.bot().botId, "posture", { what: "press", untilTick: tick + 50 });
    expect(book("raid").want(await w.ctx())).toBeGreaterThan(0);
    w.db.set(w.bot().botId, "posture", { what: "shelter", untilTick: tick - 1 });
    expect(book("raid").want(await w.ctx())).toBeGreaterThan(0);
  });

  it("stops at four revenges open against it, with or without an LLM", async () => {
    const w = await world("angry");
    const victim = w.rival("Victim", 40);
    const holders = ["Aggrieved", "Wronged", "Robbed"].map((n) => w.rival(n, 300));
    const tick = w.game.world.meta.tickNumber;
    for (const id of holders) w.set(id, (p) => p.recentAttackers.push({ playerId: w.heroId, tick }));
    await scoutFor(await w.ctx(), victim, ["map_army", "survey_resources"]);

    // Three open: the bot may still strike a ruler who already holds one.
    let ctx = await w.ctx();
    expect(ctx.b.revenges.against).toHaveLength(3);
    expect(revengeBar(ctx, holders[0])).toBeNull();
    expect(revengeLimit(ctx)).toBe(4);

    const fourth = w.rival("Plundered", 300);
    w.set(fourth, (p) => p.recentAttackers.push({ playerId: w.heroId, tick }));
    for (const llmUp of [false, true]) {
      ctx = await w.ctx({ llmUp });
      expect(ctx.b.revenges.against).toHaveLength(4);
      expect(book("raid").want(ctx)).toBe(0);
      expect((await book("raid").run(ctx, { targetId: victim })).did).toBe(false);
      // Not even a ruler who already holds a revenge: at four the bot is done.
      expect((await ctx.act.cmd("attack", { targetId: holders[0], mode: "raid" })).ok).toBe(false);
      // And it does not rest: stamina comes back by itself.
      expect((await ctx.act.cmd("rest", { points: 5 })).message).toContain("does not rest");
    }
    expect(w.battles("raid")).toHaveLength(0);
  });

  it("anger past the retaliation mark still loosens the limit, for that ruler only", async () => {
    const w = await world("neutral");
    const hated = w.rival("Hated", 40);
    const other = w.rival("Other", 40);
    const tick = w.game.world.meta.tickNumber;
    for (const n of ["Aggrieved", "Wronged", "Robbed", "Plundered"]) w.set(w.rival(n, 300), (p) => p.recentAttackers.push({ playerId: w.heroId, tick }));
    const ctx = await w.ctx();
    w.db.saveLedger({
      botId: ctx.bot.botId,
      playerId: hated,
      name: "Hated",
      note: "",
      grudge: ctx.char.grudgeRetaliateAt + 1,
      lastAttackTick: tick,
      myAttacks: 0,
      lastScout: null,
      lastScoutTick: -1,
      updatedTick: tick,
    });
    expect(revengeBar(ctx, hated)).toBeNull();
    expect(revengeBar(ctx, other)).toContain("4 revenges");
  });

});

describe("revenges", () => {
  it("takes a revenge that is clearly favourable, in the same login it is weighed", async () => {
    const w = await world("friendly");
    const victim = w.rival("Raider", 400);
    expect(w.game.as(victim, "attack", { targetId: w.heroId, mode: "raid" }).ok).toBe(true);

    const ctx = await w.ctx();
    expect(ctx.b.revenges.held.map((r) => r.playerId)).toEqual([victim]);
    expect(book("revenge-triage").want(ctx)).toBeGreaterThanOrEqual(30);
    const r = await book("revenge-triage").run(ctx);
    expect(r.note).toContain("take");
    expect(w.battles("revenge")).toHaveLength(1);
    expect(w.battles("revenge")[0].defenderLosses.footmen).toBeGreaterThan(0);
    // Used, so there is nothing left to weigh.
    expect(book("revenge-triage").want(await w.ctx())).toBe(0);
  });

  it("lets a revenge lapse when it would cost more than it kills", async () => {
    const w = await world("friendly");
    const victim = w.rival("Warlord", 4000, 6000);
    w.set(w.heroId, (p) => (p.idlePeasants = 9000));
    expect(w.game.as(victim, "attack", { targetId: w.heroId, mode: "raid" }).ok).toBe(true);

    const ctx = await w.ctx();
    expect(ctx.b.revenges.held).toHaveLength(1);
    const r = await book("revenge-triage").run(ctx);
    expect(r.note).toContain("lapse");
    expect(w.battles("revenge")).toHaveLength(0);
    // The verdict stands for a while: neither the strike nor another weighing is wanted.
    const next = await w.ctx();
    expect(book("revenge-triage").want(next)).toBe(0);
    expect(book("revenge-strike").want(next)).toBe(0);
  });

  it("picks the softening tick inside the window, and gives up when it is closing", () => {
    expect(softeningTick(100, 208)).toBe(148);
    expect(softeningTick(100, 130)).toBe(126);
    expect(softeningTick(100, 108)).toBeNull();
  });

  it("the holder calls the clan, makes its appointment, and strikes at it", async () => {
    const w = await world("neutral");
    // A clanmate founds the banner and the bot is sworn to it by hand.
    const mate = w.rival("Mate", 100);
    w.set(mate, (p) => (p.gold = 200_000));
    expect(w.game.as(mate, "clanCreate", { name: "The Testers" }).ok).toBe(true);
    const clanId = w.game.world.players[mate].clanId!;
    w.game.world.clans[clanId].members.push(w.heroId);
    w.set(w.heroId, (p) => (p.clanId = clanId));

    const victim = w.rival("Warlord", 4000, 6000);
    w.set(w.heroId, (p) => (p.idlePeasants = 9000));
    expect(w.game.as(victim, "attack", { targetId: w.heroId, mode: "raid" }).ok).toBe(true);

    const ctx = await w.ctx();
    const now = ctx.b.meta.tick;
    expect(book("revenge-operation").want(await w.ctx({ llmUp: true }))).toBeGreaterThan(0);
    const r = await book("revenge-operation").run(ctx, { targetId: victim });
    expect(r.did).toBe(true);

    // The ask the supporters read, at tick T.
    const ask = w.game.world.clans[clanId].asks!.find((a) => a.kind === "support")!;
    expect(ask.byId).toBe(w.heroId);
    expect(ask.targetId).toBe(victim);
    expect(ask.atTick).toBe(now + 48);
    // The holder's own appointment, one tick later.
    const [appointment] = w.db.appointments(w.bot().botId);
    expect(appointment.kind).toBe("revenge-strike");
    expect(appointment.atTick).toBe(ask.atTick! + 1);
    expect(appointment.payload).toEqual({ targetId: victim, askId: ask.id });
    // Asking twice makes no second plan.
    expect((await book("revenge-operation").run(await w.ctx(), { targetId: victim })).did).toBe(false);

    // Nobody softened anything. The blow lands all the same, from the session
    // the appointment wakes.
    w.advance(49);
    const report = await runSession(w.deps, w.bot());
    expect(report.end).toBe("done");
    expect(w.battles("revenge")).toHaveLength(1);
    expect(w.battles("revenge")[0].defenderId).toBe(victim);
    expect(w.db.appointments(w.bot().botId)).toHaveLength(0);
    expect(w.game.world.clans[clanId].asks!.find((a) => a.id === ask.id)?.closed).toBe(true);
  });

  it("an appointment whose revenge has closed strikes nobody", async () => {
    const w = await world("neutral");
    const victim = w.rival("Victim", 40);
    const appointment: Appointment = { id: "a1", botId: w.bot().botId, atTick: 0, kind: "revenge-strike", payload: { targetId: victim, askId: "" } };
    const ctx = await w.ctx({ appointment });
    expect((await book("revenge-strike").run(ctx, appointment.payload)).did).toBe(false);
    expect(battlesOf(w.game.world).filter((x) => x.attackerId === w.heroId)).toHaveLength(0);
  });
});
