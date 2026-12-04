// The raiding round (80), against the game in memory.
//
// Each test arranges a hero bot and a few neighbours by hand, builds a session
// context the way session.ts does, and runs the round as one login would.

import { describe, expect, it } from "vitest";
import { TURNS_PER_DAY } from "../../lib/constants";
import { mercsOfArm, type Player } from "../../lib/engine";
import { Actions } from "../actions";
import { CHARACTERS } from "../character";
import { Store } from "../db";
import { SCOUT_TURNS_PER_DAY, attacksToday, scoutTurnsToday, victims } from "../directives";
import { foundMissing } from "../founder";
import { SandboxGame } from "../game/sandbox";
import type { BotRow, Ctx, Temper } from "../types";
import { byKey } from "./index";
import { LOOTED_TICKS, RANKS_ABOVE, RANKS_BELOW, candidates, outOfReach } from "./intel";
import { blowsLeftThisLogin } from "./offence";
import { readyToRaid } from "./raiding";

function rngOf(seed: number) {
  let a = seed;
  return () => {
    a = (a * 1664525 + 1013904223) >>> 0;
    return a / 4294967296;
  };
}

/** A hero bot with an army, a Lodge and scouts, in a seeded world. `bots` founds more of them. */
async function world(temper: Temper = "neutral", plan = { bots: 1, botClans: 0, botClanSize: 4 }) {
  const game = new SandboxGame();
  game.plan = plan;
  const db = new Store();
  let now = Date.parse(game.world.meta.lastTickAt);
  await foundMissing(game, db, { guideShare: 0, rng: rngOf(7), now: () => now });
  const rows = db.bots();
  for (const row of rows) {
    row.character = { ...CHARACTERS[temper] };
    db.saveBot(row);
  }
  const bot = rows[0];
  const heroId = bot.playerId!;
  const set = (id: string, f: (p: Player) => void) => f(game.world.players[id]);
  const arm = (id: string) =>
    set(id, (p) => {
      p.shieldUntilTick = 0;
      p.idlePeasants = 1000;
      p.army.footmen.light = 600;
      p.army.scouts = 80;
      p.buildings.rangers_lodge = 5;
      p.buildings.drill_yard = 1;
      p.buildings.muster_hall = 120;
      p.buildings.hearthstead = 150;
      p.resources.food = 2_000_000;
      p.gold = 300_000;
      p.bankedGold = 0;
      p.turnsAvailable = 500;
      p.spyTurnsAvailable = 200;
    });
  arm(heroId);
  // The seeded empires are put under a shield, so each test meets only the neighbours it makes.
  for (const p of Object.values(game.world.players)) if (p.isBot) p.shieldUntilTick = 10_000_000;

  const ctxFor = async (row: BotRow, llmUp = false): Promise<Ctx> => {
    const b = (await game.briefing(row.token, row.lastTick))!;
    const act = new Actions(game, row.token, `${row.botId}:test:${now}:${Math.random()}`);
    const notes: string[] = [];
    const ctx: Ctx = {
      b,
      bot: row,
      char: row.character,
      act,
      db,
      mode: "normal",
      llmUp,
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
  };

  return {
    game,
    db,
    heroId,
    hero: () => game.world.players[heroId],
    rows: () => db.bots(),
    set,
    arm,
    /**
     * A human-run empire with no shield, a given army, and goods lying outside
     * its stores. A realm guarded by fewer soldiers than a fifth of its
     * civilians scatters as the turns pass, so a test that advances time gives
     * its neighbours `GUARDED` footmen: enough to keep their people, too few to
     * do anything but lay down arms.
     */
    rival(name: string, footmen: number, peasants = 1600, wood = 80_000): string {
      const id = game.addHuman(name);
      set(id, (p) => {
        p.shieldUntilTick = 0;
        p.idlePeasants = peasants;
        p.army.footmen.light = footmen;
        p.buildings.muster_hall = 400;
        // Beds for everyone, or the first dawn sends most of them away.
        p.buildings.hearthstead = Math.ceil(peasants / 10) + 20;
        p.resources.food = 500_000;
        p.resources.wood = wood;
      });
      return id;
    },
    advance(ticks: number) {
      now += ticks * 600_000;
      game.tick(ticks, now);
    },
    /** Move to the first tick of the next game day, so a test's logins share one day. */
    toDawn() {
      const t = game.world.meta.tickNumber;
      this.advance(TURNS_PER_DAY - (t % TURNS_PER_DAY));
    },
    ctx: (o: { llmUp?: boolean } = {}) => ctxFor(db.bot(bot.botId)!, Boolean(o.llmUp)),
    ctxFor,
    /** One login's round for the hero. Returns the context it ran in. */
    async login(params?: Record<string, unknown>, o: { llmUp?: boolean } = {}) {
      const ctx = await ctxFor(db.bot(bot.botId)!, Boolean(o.llmUp));
      const result = await round.run(ctx, params);
      return { ctx, result };
    },
    attacks: (mode?: string) => game.world.battles.filter((x) => x.attackerId === heroId && (!mode || x.mode === mode)),
  };
}

/** Footmen that keep 1600 civilians from scattering, and still yield to the hero's 600. */
const GUARDED = 340;

const round = byKey("raiding-round")!;
const sent = (ctx: Ctx, name: string) => ctx.act.done.filter((d) => d.name === name && d.ok);

describe("who may be raided", () => {
  it("bots sworn to the same clan never attack each other", async () => {
    const w = await world("angry", { bots: 2, botClans: 1, botClanSize: 2 });
    const [a, b] = w.rows();
    expect(a.spokenFor).toBeTruthy();
    expect(b.spokenFor).toBe(a.spokenFor);
    // The sworn brother is rich, weak and unshielded: the best target on the ladder, were he one.
    w.set(b.playerId!, (p) => {
      p.shieldUntilTick = 0;
      p.idlePeasants = 1600;
      p.resources.wood = 200_000;
    });
    const stranger = w.rival("Stranger", GUARDED);

    const ctx = await w.ctx();
    expect(outOfReach(ctx, b.playerId!, "army")).toContain("sworn");
    expect(candidates(ctx).map((r) => r.id)).not.toContain(b.playerId);
    expect(candidates(ctx).map((r) => r.id)).toContain(stranger);
    expect((await ctx.act.cmd("attack", { targetId: b.playerId, mode: "raid" })).message).toContain("friend");

    for (let i = 0; i < 3; i++) {
      await w.login();
      w.advance(30);
    }
    expect(w.attacks().length).toBeGreaterThan(0);
    expect(w.game.world.battles.some((x) => x.defenderId === b.playerId)).toBe(false);
  });

  it("looks 1 to 20 ranks below, and above only when nobody below will do", async () => {
    const w = await world();
    // Twenty-four smaller realms below the hero, and two larger ones above.
    const below: string[] = [];
    for (let i = 0; i < 24; i++) below.push(w.rival(`Lesser ${i + 1}`, 30, 1400 - i * 30));
    const above = [w.rival("Greater One", 60, 2600), w.rival("Greater Two", 60, 2800)];

    let ctx = await w.ctx();
    const my = ctx.b.ladder.find((r) => r.you)!;
    const rankOf = (id: string) => ctx.b.ladder.find((r) => r.id === id)!.rank;
    expect(below.every((id) => rankOf(id) > my.rank)).toBe(true);
    expect(above.every((id) => rankOf(id) < my.rank)).toBe(true);

    const picked = candidates(ctx);
    // Everyone it made within twenty ranks below, and nobody else (the seeded realms are shielded).
    const near = below.filter((id) => rankOf(id) <= my.rank + RANKS_BELOW);
    expect(picked.map((r) => r.id).sort()).toEqual([...near].sort());
    expect(picked.length).toBeGreaterThan(10);
    for (const r of picked) {
      expect(r.rank).toBeGreaterThan(my.rank);
      expect(r.rank).toBeLessThanOrEqual(my.rank + RANKS_BELOW);
    }
    // The realms more than twenty ranks down are out of the window.
    const far = below.filter((id) => rankOf(id) > my.rank + RANKS_BELOW);
    expect(far.length).toBeGreaterThan(0);
    for (const id of far) expect(picked.map((r) => r.id)).not.toContain(id);

    // Nobody below qualifies: the bot looks up to five ranks above, and no further.
    for (const id of below) w.set(id, (p) => (p.shieldUntilTick = 10_000_000));
    ctx = await w.ctx();
    const up = candidates(ctx);
    expect(up.map((r) => r.id).sort()).toEqual([...above].sort());
    for (const r of up) expect(my.rank - r.rank).toBeLessThanOrEqual(RANKS_ABOVE);
  });

  it("skips a ruler somebody attacked in the last twenty turns, and one two army bands above its own", async () => {
    const w = await world();
    const looted = w.rival("Looted", 40);
    const rested = w.rival("Rested", 40);
    const armed = w.rival("Armed", 1500, 900);
    const tick = w.game.world.meta.tickNumber;
    w.set(looted, (p) => (p.lastAttackedAtTick = tick - (LOOTED_TICKS - 5)));
    w.set(rested, (p) => (p.lastAttackedAtTick = tick - (LOOTED_TICKS + 5)));
    // The hero's own army is thinned to "Weak", so "Heavy" is more than two bands above it.
    w.set(w.heroId, (p) => {
      p.army.footmen.light = 150;
      p.idlePeasants = 1500;
    });

    const ctx = await w.ctx();
    const row = (id: string) => ctx.b.ladder.find((r) => r.id === id)!;
    expect(row(w.heroId).troops).toBe("Weak");
    expect(row(armed).troops).toBe("Heavy");
    const ids = candidates(ctx).map((r) => r.id);
    expect(ids).toContain(rested);
    expect(ids).not.toContain(looted);
    expect(ids).not.toContain(armed);
  });
});

describe("getting ready", () => {
  it("a bot with no Ranger's Lodge builds one and trains scouts instead of attacking", async () => {
    const w = await world();
    w.rival("Victim", GUARDED);
    w.set(w.heroId, (p) => {
      // A new Lodge cannot count an army, so the ladder's label must show them well outnumbered.
      p.army.footmen.light = 900;
      p.buildings.rangers_lodge = 0;
      p.army.scouts = 0;
      p.resources.wood = p.resources.stone = p.resources.ore = 500_000;
    });
    expect(readyToRaid(await w.ctx())).toBe(false);
    expect(round.want(await w.ctx())).toBeGreaterThanOrEqual(30);

    const first = await w.login();
    expect(first.result.did).toBe(true);
    expect(first.result.note).toContain("Ranger's Lodge");
    expect(w.hero().buildings.rangers_lodge).toBeGreaterThanOrEqual(1);
    expect(w.hero().army.scouts).toBeGreaterThan(0);
    // No attack in the login that got it ready.
    expect(w.attacks()).toHaveLength(0);

    // The next login it has scouts to look with, and raids.
    w.advance(6);
    expect(readyToRaid(await w.ctx())).toBe(true);
    const second = await w.login();
    expect(sent(second.ctx, "covert")[0].args.op).toBe("survey_resources");
    expect(w.attacks("raid").length).toBeGreaterThan(0);
  });

  it("stands down under its own shield, and scouts before the first blow", async () => {
    const w = await world();
    const victim = w.rival("Victim", 40);
    w.set(w.heroId, (p) => (p.shieldUntilTick = 10_000_000));
    expect(round.want(await w.ctx())).toBe(0);
    expect((await w.login()).result.did).toBe(false);
    expect(w.attacks()).toHaveLength(0);

    w.set(w.heroId, (p) => (p.shieldUntilTick = 0));
    const { ctx } = await w.login();
    const orders = ctx.act.done.filter((d) => d.ok && (d.name === "covert" || d.name === "attack"));
    expect(orders[0].name).toBe("covert");
    expect(orders[0].args).toMatchObject({ targetId: victim, op: "survey_resources" });
    expect(orders.findIndex((d) => d.name === "attack")).toBeGreaterThan(0);
  });
});

describe("victims and revenges", () => {
  it("keeps to three victims by choice, and hits the same ones again", async () => {
    const w = await world("angry");
    for (let i = 0; i < 6; i++) w.rival(`Neighbour ${i + 1}`, GUARDED);
    // A full Lodge, so a day's fifty scouting turns cover a first look at three rulers.
    w.set(w.heroId, (p) => (p.buildings.rangers_lodge = 10));
    w.toDawn();
    for (let i = 0; i < 6; i++) {
      await w.login();
      w.advance(20);
    }
    const struck = new Set(w.attacks().map((x) => x.defenderId));
    expect(w.attacks().length).toBeGreaterThan(3);
    expect(struck.size).toBe(3);
    const ctx = await w.ctx();
    expect(victims(ctx).map((v) => v.id).sort()).toEqual([...struck].sort());
    // Three victims, three revenges handed out, however many blows were struck.
    expect(ctx.b.revenges.against).toHaveLength(3);
  });

  it("at four open revenges it stops, and does not rest", async () => {
    const w = await world("angry");
    w.rival("Victim", 40);
    const tick = w.game.world.meta.tickNumber;
    for (const n of ["Aggrieved", "Wronged", "Robbed", "Plundered"]) {
      w.set(w.rival(n, 300), (p) => p.recentAttackers.push({ playerId: w.heroId, tick }));
    }
    w.set(w.heroId, (p) => (p.army.stamina = 30));

    for (const llmUp of [false, true]) {
      const ctx = await w.ctx({ llmUp });
      expect(ctx.b.revenges.against).toHaveLength(4);
      expect(round.want(ctx)).toBe(0);
      const r = await round.run(ctx);
      expect(r.did).toBe(false);
      expect(ctx.act.done.filter((d) => d.name === "attack" || d.name === "rest")).toHaveLength(0);
      expect(ctx.notes.join(" ")).toContain("4 revenges");
    }
    expect(w.attacks()).toHaveLength(0);
    expect(w.hero().army.stamina).toBe(30);
  });

  it("below four it rests a tired army to full before a real fight", async () => {
    const w = await world();
    w.rival("Equal", 500, 1500);
    w.set(w.heroId, (p) => (p.army.stamina = 60));
    const { ctx } = await w.login();
    const orders = ctx.act.done.filter((d) => d.ok && (d.name === "rest" || d.name === "attack")).map((d) => d.name);
    expect(orders.slice(0, 2)).toEqual(["rest", "attack"]);
    expect(sent(ctx, "rest")[0].args.points).toBe(40);
  });
});

describe("the day's count", () => {
  it("the ceiling holds across the day's logins, whichever playbook strikes", async () => {
    const w = await world("friendly");
    for (let i = 0; i < 3; i++) w.rival(`Neighbour ${i + 1}`, GUARDED, 1600, 2_000_000);
    w.toDawn();
    const day = Math.floor(w.game.world.meta.tickNumber / TURNS_PER_DAY);
    const perLogin: number[] = [];
    for (let i = 0; i < 8; i++) {
      const before = w.attacks().length;
      const { ctx } = await w.login();
      // The older raid playbook spends from the same count.
      await byKey("raid")!.run(ctx);
      perLogin.push(w.attacks().length - before);
      w.advance(16);
    }
    expect(Math.floor(w.game.world.meta.tickNumber / TURNS_PER_DAY)).toBe(day);
    const [goal, ceiling] = CHARACTERS.friendly.attacksPerDay;
    expect(w.attacks().length).toBeGreaterThanOrEqual(goal);
    expect(w.attacks().length).toBeLessThanOrEqual(ceiling);
    // No login makes the whole day's attacks: the first has a quarter of them.
    expect(perLogin[0]).toBeLessThanOrEqual(Math.ceil(ceiling / 4));
    const ctx = await w.ctx();
    expect(attacksToday(ctx)).toBe(w.attacks().length);
    expect(blowsLeftThisLogin(ctx)).toBe(0);
    expect((await ctx.act.cmd("attack", { targetId: victims(ctx)[0].id, mode: "raid" })).message).toContain("already made today");

    // A new day starts the count again.
    w.toDawn();
    expect(attacksToday(await w.ctx())).toBe(0);
    expect(round.want(await w.ctx())).toBeGreaterThanOrEqual(30);
  });

  it("an LLM may name the target, but not past the ceiling", async () => {
    const w = await world("friendly");
    const named = w.rival("Named", GUARDED, 1600, 2_000_000);
    w.toDawn();
    const { ctx } = await w.login({ targetId: named, mode: "raid" }, { llmUp: true });
    expect(w.attacks()[0].defenderId).toBe(named);
    expect(sent(ctx, "attack").length).toBeGreaterThan(0);
    for (let i = 0; i < 10; i++) await w.login({ targetId: named }, { llmUp: true });
    expect(w.attacks().length).toBeLessThanOrEqual(CHARACTERS.friendly.attacksPerDay[1]);
  });

  it("spends at most fifty covert turns a day on scouting for loot", async () => {
    const w = await world("angry");
    // Large, well-watched realms: every look is dear.
    for (let i = 0; i < 6; i++) {
      const id = w.rival(`Watched ${i + 1}`, 2 * GUARDED, 3000);
      w.set(id, (p) => {
        p.army.scouts = 60;
        p.buildings.rangers_lodge = 6;
        p.buildings.hearthstead = 400;
      });
    }
    w.set(w.heroId, (p) => (p.army.scouts = 200));
    w.toDawn();
    const day = Math.floor(w.game.world.meta.tickNumber / TURNS_PER_DAY);
    for (let i = 0; i < 3; i++) {
      await w.login();
      // Long enough for every report to go stale, so each login wants to look again.
      w.advance(40);
    }
    expect(Math.floor(w.game.world.meta.tickNumber / TURNS_PER_DAY)).toBe(day);
    const spent = (w.hero().covertLog ?? [])
      .filter((c) => c.arm === "scout" && c.side !== "suffered" && Math.floor(c.tick / TURNS_PER_DAY) === day)
      .reduce((sum, c) => sum + c.turnsSpent, 0);
    expect(spent).toBeGreaterThan(SCOUT_TURNS_PER_DAY / 2);
    expect(spent).toBeLessThanOrEqual(SCOUT_TURNS_PER_DAY);
    expect(scoutTurnsToday(await w.ctx())).toBe(Math.ceil(spent));
  });
});

describe("after the blow", () => {
  it("a castle attack follows a surrender when the bot has the gear, and not without it", async () => {
    const bare = await world();
    const poor = bare.rival("Yielder", 40);
    bare.set(poor, (p) => (p.gold = 400_000));
    await bare.login();
    expect(bare.attacks("raid")[0].yielded).toBe(true);
    expect(bare.attacks("siege")).toHaveLength(0);

    const w = await world();
    const victim = w.rival("Yielder", 40);
    w.set(victim, (p) => (p.gold = 400_000));
    w.set(w.heroId, (p) => {
      p.army.siegeGear.ladders = 20;
      p.army.siegeEngineers = 20;
    });
    const gold = w.hero().gold + w.hero().bankedGold;
    const { ctx } = await w.login();
    const blows = sent(ctx, "attack").map((d) => d.args.mode);
    expect(blows[0]).toBe("raid");
    expect(blows).toContain("siege");
    expect(blows.indexOf("siege")).toBe(1);
    expect(w.attacks("siege")[0].defenderId).toBe(victim);
    expect(w.attacks("siege")[0].yielded).toBe(true);
    // The gold came home, and nobody died for it.
    expect(w.attacks("siege")[0].loot.gold).toBeGreaterThan(0);
    expect(w.hero().gold + w.hero().bankedGold).toBeGreaterThan(gold);
  });

  it("buys its sellsword screen back after a blow, before the next", async () => {
    const w = await world();
    w.rival("Neighbour", GUARDED, 1600, 2_000_000);
    // The last fight left it with no screen at all.
    expect(mercsOfArm(w.hero(), "footman")).toBe(0);
    const { ctx } = await w.login();
    const order = ctx.act.done.filter((d) => d.ok).map((d) => d.name);
    const struck = order.indexOf("attack");
    const hired = order.indexOf("buyMercs");
    const again = order.indexOf("attack", struck + 1);
    expect(struck).toBeGreaterThanOrEqual(0);
    expect(hired).toBe(struck + 1);
    expect(again).toBeGreaterThan(hired);
    expect(mercsOfArm(w.hero(), "footman")).toBeGreaterThan(100);
  });

  it("drops a victim that stops paying, and leaves it alone", async () => {
    const w = await world();
    // Enough outside to be worth one look, too little for any raid to carry a real haul.
    const dry = w.rival("Dry", GUARDED, 1600, 5_400);
    w.set(dry, (p) => (p.resources.food = 0));
    w.toDawn();
    // Five logins in two hours: well inside the time a dropped victim is left alone.
    for (let i = 0; i < 5; i++) {
      await w.login();
      w.advance(2);
    }
    const blows = w.attacks().filter((x) => x.defenderId === dry).length;
    // Two blows in a row that paid little, and it is dropped: three at the very most.
    expect(blows).toBeGreaterThan(0);
    expect(blows).toBeLessThanOrEqual(3);
    const ctx = await w.ctx();
    expect(victims(ctx).map((v) => v.id)).not.toContain(dry);
    expect(candidates(ctx).map((r) => r.id)).not.toContain(dry);
  });
});
