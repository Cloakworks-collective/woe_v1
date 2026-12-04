// Clan member (53–65) and clan leader (66–73), against the game in memory.
//
// Each test founds a few bots, arranges their realms by hand, builds a session
// context the way session.ts does, and runs playbooks one at a time, so what
// is tested is these playbooks and not whatever else a login would choose.

import { describe, expect, it } from "vitest";
import type { Player } from "../../lib/engine";
import { ERA_PEACE_TICKS } from "../../lib/server/world";
import { Actions } from "../actions";
import { CHARACTERS } from "../character";
import { Store } from "../db";
import { clanNameFor, foundMissing } from "../founder";
import { SandboxGame } from "../game/sandbox";
import { runSession, type SessionDeps } from "../session";
import type { Appointment, BotRow, Ctx } from "../types";
import { announced, posture, standingDown } from "./clanMember";
import { byKey, menu } from "./index";

function rngOf(seed: number) {
  let a = seed;
  return () => {
    a = (a * 1664525 + 1013904223) >>> 0;
    return a / 4294967296;
  };
}

async function world(bots: number, botClans: number, botClanSize: number) {
  const game = new SandboxGame();
  game.plan = { bots, botClans, botClanSize };
  const db = new Store();
  let now = Date.parse(game.world.meta.lastTickAt);
  let sessions = 0;
  const deps: SessionDeps = { game, db, brainFor: () => null, now: () => now };
  await foundMissing(game, db, { guideShare: 0, rng: rngOf(7), now: () => now });

  /** A session's context, built the way session.ts builds it. The rules alone unless `llmUp`. */
  const ctx = async (bot: BotRow, o: { llmUp?: boolean; appointment?: Appointment } = {}): Promise<Ctx> => {
    const row = db.bot(bot.botId)!;
    const b = (await game.briefing(row.token, row.lastTick))!;
    const act = new Actions(game, row.token, `${row.botId}:test:${sessions++}`);
    const notes: string[] = [];
    const c: Ctx = {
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
        if (fresh) c.b = fresh;
        act.stale = false;
      },
    };
    act.ctx = c;
    return c;
  };

  return {
    game,
    db,
    deps,
    ctx,
    /** Run one playbook for a bot, in a fresh context. */
    async run(bot: BotRow, key: string, params?: Record<string, unknown>, o: { llmUp?: boolean; appointment?: Appointment } = {}) {
      return byKey(key)!.run(await ctx(bot, o), params);
    },
    player: (bot: BotRow): Player => game.world.players[bot.playerId!],
    set: (id: string, f: (p: Player) => void) => f(game.world.players[id]),
    /** Hand a realm gold and building goods, loose. */
    fund(id: string, gold: number, each: number) {
      const p = game.world.players[id];
      p.gold += gold;
      for (const r of ["wood", "stone", "ore"] as const) p.resources[r] += each;
    },
    /** The clan under test: the one a bot marches under (the seeded world has banners of its own). */
    clan: () => {
      const ids = new Set(db.bots().map((b) => b.playerId));
      return Object.values(game.world.clans).find((c) => c.members.some((m) => ids.has(m)) || ids.has(c.leaderId))!;
    },
    /** The opening peace is over: covert parties and attacks may go out. */
    endPeace() {
      game.world.meta.eraStartedAtTick = game.world.meta.tickNumber - ERA_PEACE_TICKS - 1;
    },
    advance(ticks: number) {
      now += ticks * 600_000;
      game.tick(ticks, now);
    },
    tick: () => game.world.meta.tickNumber,
  };
}

describe("a bot clan", () => {
  it("is founded, pools for its Hall on the leader's order, and grows past four", async () => {
    const w = await world(8, 1, 8);
    const founder = w.db.bots().find((b) => b.founder)!;
    const sworn = w.db.bots().filter((b) => !b.founder);
    expect(sworn.every((b) => b.spokenFor === founder.spokenFor)).toBe(true);

    // Before the clan exists the leader's playbooks are offered to its founder alone.
    w.fund(founder.playerId!, 300_000, 60_000);
    expect(menu(await w.ctx(founder)).map((m) => m.playbook.key)).toContain("roster-and-seats");
    expect(menu(await w.ctx(sworn[0])).some((m) => m.playbook.leaderOnly)).toBe(false);

    // The banner goes up, and the Hall's three other places are offered.
    expect((await w.run(founder, "roster-and-seats")).did).toBe(true);
    expect(w.clan().name).toBe(clanNameFor(founder.spokenFor!));
    expect(w.clan().botClan).toBe(true);
    expect(w.clan().leaderId).toBe(founder.playerId);
    expect(w.clan().invites).toHaveLength(3);

    const firstThree = sworn.filter((b) => w.clan().invites!.some((i) => i.playerId === b.playerId));
    for (const b of firstThree) expect((await w.run(b, "answer-invitations")).did).toBe(true);
    expect(w.clan().members).toHaveLength(4);

    // A Vice is named: a second seat that can give the building order.
    await w.run(founder, "roster-and-seats");
    const viceId = w.clan().viceLeaderId!;
    expect(viceId).toBeTruthy();
    const vice = firstThree.find((b) => b.playerId === viceId)!;

    // Storage first, from the leader's own purse: nothing can be pooled without it.
    // With it standing, the Hall is next and every member is given a quota.
    await w.run(founder, "works-plan");
    expect(w.clan().buildings.storageLevel).toBe(1);
    const quotas = (w.clan().orders ?? []).filter((o) => o.kind === "deposit");
    expect(quotas.map((o) => o.what).sort()).toEqual(["gold", "ore", "stone", "wood"]);
    const goldQuota = quotas.find((o) => o.what === "gold")!;
    expect(goldQuota).toMatchObject({ toId: "all", amount: 125_000 });

    // The members obey, past their ordinary daily cap: it is their leader's order.
    for (const b of firstThree) {
      w.fund(b.playerId!, 400_000, 200_000);
      const r = await w.run(b, "follow-orders");
      expect(r.note).toContain("deposited 125000 gold as ordered");
      expect(w.clan().memberLedger[b.playerId!].deposited.gold).toBe(125_000);
      expect(w.clan().orders!.find((o) => o.id === goldQuota.id)!.answers[b.playerId!]).toBe("done");
    }
    expect(w.clan().storage.gold).toBeGreaterThanOrEqual(375_000);

    // The pool is still short, so the turn to build passes to the Vice, and
    // the leader pays its own share like anyone else.
    w.fund(founder.playerId!, 600_000, 200_000);
    await w.run(founder, "works-plan");
    const build = w.clan().orders!.find((o) => o.kind === "build")!;
    expect(build).toMatchObject({ toId: viceId, what: "hall" });
    expect(w.clan().storage.gold).toBe(500_000);

    // The Vice raises the Hall, paid from Storage.
    expect((await w.run(vice, "follow-orders")).note).toContain("raised the clan's hall to 2");
    expect(w.clan().buildings.hallLevel).toBe(2);

    // Every member has answered the quotas, so the leader withdraws them.
    await w.run(founder, "issue-orders");
    expect((w.clan().orders ?? []).filter((o) => o.kind === "deposit")).toHaveLength(0);

    // Room for eight: the rest of the sworn bots are called in, and an Officer is seated.
    await w.run(founder, "roster-and-seats");
    expect(w.clan().officerIds).toHaveLength(1);
    for (const b of sworn.filter((x) => !firstThree.includes(x))) await w.run(b, "answer-invitations");
    expect(w.clan().members).toHaveLength(8);
  });

  it("founds its clan in an ordinary login", async () => {
    const w = await world(2, 1, 2);
    const founder = w.db.bots().find((b) => b.founder)!;
    w.fund(founder.playerId!, 5_000_000, 0);
    await runSession(w.deps, w.db.bot(founder.botId)!);
    expect(w.player(founder).clanId).toBeTruthy();
    expect(w.clan().leaderId).toBe(founder.playerId);
  });
});

/** Two sworn bots under one banner, and a human who has just attacked the first. */
async function feud() {
  const w = await world(2, 1, 2);
  const holder = w.db.bots().find((b) => b.founder)!;
  const helper = w.db.bots().find((b) => !b.founder)!;
  w.fund(holder.playerId!, 100_000, 0);
  expect(w.game.as(holder.playerId!, "clanCreate", { name: "The Test Covenant" }).ok).toBe(true);
  expect(w.game.as(holder.playerId!, "clanInvite", { targetId: helper.playerId }).ok).toBe(true);
  expect(w.game.as(helper.playerId!, "clanAcceptInvite", { clanId: w.player(holder).clanId }).ok).toBe(true);

  const raider = w.game.addHuman("Raider");
  w.endPeace();
  w.set(raider, (p) => {
    p.shieldUntilTick = 0;
    p.buildings.walls = 3;
    p.wallIntegrity = 1;
  });
  // The raid itself is not what is tested: only the revenge it leaves behind.
  w.set(holder.playerId!, (p) => p.recentAttackers.push({ playerId: raider, tick: w.tick() }));
  w.set(helper.playerId!, (p) => {
    p.shieldUntilTick = 0;
    p.buildings.rangers_lodge = 10;
    p.buildings.shadow_guild = 10;
    p.army.scouts = 60;
    p.army.spies = 40;
    p.spyTurnsAvailable = 5_000;
  });
  return { w, holder, helper, raider };
}

describe("a planned revenge", () => {
  it("is announced once, with the holder's own appointment a tick after the softening", async () => {
    const { w, holder, raider } = await feud();
    const now = w.tick();
    expect((await w.run(holder, "call-for-support")).did).toBe(true);

    const ask = w.clan().asks!.find((a) => a.kind === "support")!;
    expect(ask).toMatchObject({ byId: holder.playerId, targetId: raider });
    // Six to ten hours ahead, and inside the eighteen-hour window.
    expect(ask.atTick! - now).toBeGreaterThanOrEqual(36);
    expect(ask.atTick! - now).toBeLessThanOrEqual(60);

    const strikes = w.db.appointments(holder.botId);
    expect(strikes).toHaveLength(1);
    expect(strikes[0]).toMatchObject({ kind: "revenge-strike", atTick: ask.atTick! + 1, payload: { targetId: raider, askId: ask.id } });
    expect(announced(await w.ctx(holder))).toEqual([{ targetId: raider, askId: ask.id, atTick: ask.atTick }]);

    // The same revenge is not called out twice.
    expect((await w.run(holder, "call-for-support")).did).toBe(false);
    expect(w.clan().asks!.filter((a) => a.kind === "support")).toHaveLength(1);
  });

  it("is supported: an appointment at the softening tick, a shared report now, spies under the wall then", async () => {
    const { w, holder, helper, raider } = await feud();
    await w.run(holder, "call-for-support");
    const ask = w.clan().asks!.find((a) => a.kind === "support")!;
    const at = ask.atTick!;

    expect(byKey("support-striker")!.want(await w.ctx(helper))).toBeGreaterThanOrEqual(30);
    expect((await w.run(helper, "support-striker")).did).toBe(true);
    const made = w.db.appointments(helper.botId);
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({ kind: "support-striker", atTick: at, payload: { targetId: raider, askId: ask.id, strikeTick: at + 1 } });
    expect(w.clan().asks!.find((a) => a.id === ask.id)!.answeredBy).toContain(helper.playerId);
    // What needs no timing was done at once: a scout report, filed with the clan.
    expect(w.clan().sharedReports!.some((r) => r.byId === helper.playerId && r.record.targetId === raider)).toBe(true);
    // Taken up once only.
    expect((await w.run(helper, "support-striker")).did).toBe(false);

    // At the tick, woken by the appointment: the softening.
    w.advance(at - w.tick());
    const r = await w.run(helper, "support-striker", made[0].payload, { appointment: made[0] });
    expect(r.did).toBe(true);
    const missions = (w.player(helper).covertLog ?? []).filter((x) => x.arm === "spy" && x.targetId === raider);
    expect(missions.map((x) => x.opId)).toContain("sabotage_walls");
    // Full patience: nobody caught, so the helper has handed out no revenge.
    expect(missions.every((x) => !x.exposed)).toBe(true);
    expect(w.game.world.players[raider].recentAttackers.some((a) => a.playerId === helper.playerId)).toBe(false);
    expect(w.game.world.players[raider].wallIntegrity).toBeLessThan(1);
  });
});

describe("a bot in a human clan", () => {
  async function court() {
    const w = await world(1, 0, 4);
    const bot = w.db.bots()[0];
    bot.character = { ...CHARACTERS.neutral };
    w.db.saveBot(bot);
    const lord = w.game.addHuman("Lord");
    w.fund(lord, 100_000, 0);
    expect(w.game.as(lord, "clanCreate", { name: "The Human Court" }).ok).toBe(true);
    expect(w.game.as(lord, "clanInvite", { targetId: bot.playerId }).ok).toBe(true);
    expect((await w.run(bot, "answer-invitations")).did).toBe(true);
    expect(w.clan().leaderId).toBe(lord);
    w.clan().buildings.storageLevel = 1;
    return { w, bot, lord };
  }

  it("obeys a deposit order only within its ordinary daily cap", async () => {
    const { w, bot, lord } = await court();
    w.fund(bot.playerId!, 100_000, 0);
    const held = w.player(bot).gold + w.player(bot).bankedGold;
    expect(w.game.as(lord, "clanOrder", { kind: "deposit", toId: bot.playerId, what: "gold", amount: 90_000 }).ok).toBe(true);
    await w.run(bot, "follow-orders");
    const given = w.clan().memberLedger[bot.playerId!].deposited.gold;
    expect(given).toBeGreaterThan(0);
    expect(given).toBeLessThanOrEqual(Math.floor(held * bot.character.depositShare));
    // Accepted, not done: the rest follows on later days.
    expect(w.clan().orders![0].answers[bot.playerId!]).toBe("accepted");
  });

  it("takes its posture from the leadership, and makes the appointment a support order names", async () => {
    const { w, bot, lord } = await court();
    const target = w.game.addHuman("Target");
    w.endPeace();
    expect(w.game.as(lord, "clanOrder", { kind: "posture", toId: "all", what: "shelter" }).ok).toBe(true);
    const at = w.tick() + 30;
    expect(w.game.as(lord, "clanOrder", { kind: "support", toId: bot.playerId, targetId: target, atTick: at }).ok).toBe(true);
    await w.run(bot, "follow-orders");

    const stored = w.db.get<{ what: string; untilTick: number } | null>(bot.botId, "posture", null);
    expect(stored).toMatchObject({ what: "shelter" });
    expect(stored!.untilTick).toBeGreaterThan(w.tick());
    const ctx = await w.ctx(bot);
    expect(posture(ctx)?.what).toBe("shelter");
    expect(standingDown(ctx)).toBe(true);
    expect(w.db.appointments(bot.botId)[0]).toMatchObject({ kind: "support-striker", atTick: at, payload: { targetId: target, strikeTick: at + 1 } });

    // "press" lifts it again.
    expect(w.game.as(lord, "clanOrder", { kind: "posture", toId: "all", what: "press" }).ok).toBe(true);
    await w.run(bot, "follow-orders");
    expect(standingDown(await w.ctx(bot))).toBe(false);
  });

  it("does not leave on the rules alone, and holds no leader's playbook", async () => {
    const { w, bot } = await court();
    const ctx = await w.ctx(bot);
    expect(byKey("leave-clan")!.want(ctx)).toBe(0);
    expect((await byKey("leave-clan")!.run(ctx, { confirm: true })).did).toBe(false);
    expect(menu(ctx).some((m) => m.playbook.leaderOnly)).toBe(false);
    expect(w.player(bot).clanId).toBe(w.clan().id);
  });
});
