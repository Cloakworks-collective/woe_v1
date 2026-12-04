// Playbooks 18–31 against the in-memory game. Each test seats one bot, sets
// its empire up by hand, and calls a playbook's `want` and `run` directly.

import { describe, expect, it } from "vitest";
import { MERCENARIES, STAMINA } from "../../lib/constants";
import { mercsOfArm, military, recruitsOf, regularsOfArm, regularTroops, type Player } from "../../lib/engine";
import { ERA_PEACE_TICKS } from "../../lib/server/world";
import { Actions } from "../actions";
import { Store } from "../db";
import { foundMissing } from "../founder";
import { SandboxGame } from "../game/sandbox";
import type { Ctx, Playbook } from "../types";
import { byKey, PLAYBOOKS } from "./index";
import { ARMY_SHARE, COVER_PER_ARCHER, crewCoverShort, musterPlan, posture, restBeforeRevenge, SIEGE_NEEDS_KEY } from "./army";
import { battlementsShort, ordersToChange, standingOrders, watchOrder } from "./defence";

function rngOf(seed: number) {
  let a = seed;
  return () => {
    a = (a * 1664525 + 1013904223) >>> 0;
    return a / 4294967296;
  };
}

/** One bot with a hand-built Ctx. `shape` edits its empire before the first briefing. */
async function seat(opts: { llmUp?: boolean; shape?: (p: Player, game: SandboxGame) => void } = {}) {
  const game = new SandboxGame();
  game.plan = { bots: 1, botClans: 0, botClanSize: 4 };
  const db = new Store();
  const now = Date.parse(game.world.meta.lastTickAt);
  await foundMissing(game, db, { guideShare: 0, rng: rngOf(7), now: () => now });
  const bot = db.bots()[0];
  const player = () => Object.values(game.world.players).find((p) => p.isAgent)!;
  opts.shape?.(player(), game);

  const act = new Actions(game, bot.token, "test");
  const notes: string[] = [];
  const ctx: Ctx = {
    b: (await game.briefing(bot.token, 0))!,
    bot,
    char: bot.character,
    act,
    db,
    mode: "normal",
    llmUp: opts.llmUp ?? false,
    rng: rngOf(3),
    notes,
    log: (line) => notes.push(line),
    refresh: async () => {
      ctx.b = (await game.briefing(bot.token, 0))!;
      act.stale = false;
    },
  };
  act.ctx = ctx;
  return { game, db, ctx, player };
}

const pb = (key: string): Playbook => byKey(key)!;

/** A realm rich enough that money is never why a playbook holds back. */
function rich(p: Player): void {
  p.gold = 2_000_000;
  p.resources = { food: 500_000, wood: 500_000, stone: 500_000, ore: 500_000 };
}

/** Out of the opening peace and the newcomer shield. */
function atLarge(p: Player, game: SandboxGame): void {
  game.world.meta.tickNumber = game.world.meta.eraStartedAtTick + ERA_PEACE_TICKS + 10;
  p.shieldUntilTick = 0;
}

/** Another ruler who holds a revenge on the bot. */
function owedARevenge(p: Player, game: SandboxGame): void {
  const foe = game.world.players[game.addHuman("Avenger")];
  foe.recentAttackers.push({ playerId: p.id, tick: game.world.meta.tickNumber });
}

const battle = (over: Record<string, unknown>) =>
  ({ id: "x", tick: 1, mode: "raid", iAttacked: false, otherId: "foe", otherName: "Foe", victor: "defender", yielded: false, myRegularsLost: 0, theirRegularsLost: 0, wallDamage: 0, lootGold: 0, ...over }) as never;

describe("the registry", () => {
  it("holds playbooks 18–31", () => {
    const ids = PLAYBOOKS.map((p) => p.id);
    for (let id = 18; id <= 31; id++) expect(ids, `playbook ${id}`).toContain(id);
  });
});

describe("18 muster and train", () => {
  it("never plans more archers than the horse and foot can cover", () => {
    const p = { buildings: { drill_yard: 1, fletchers_range: 1, knights_stables: 1 }, army: { footmen: { light: 10, medium: 0, heavy: 0 }, archers: { light: 40, medium: 0, heavy: 0 }, cavalry: { light: 0, medium: 0, heavy: 0 } } } as unknown as Player;
    const plan = musterPlan(p, 60);
    expect(plan.footman + plan.archer + plan.cavalry).toBe(60);
    expect(40 + plan.archer).toBeLessThanOrEqual((10 + plan.footman + plan.cavalry) / COVER_PER_ARCHER);
  });

  it("trains only footmen when the Drill Yard is the only trainer", () => {
    const p = { buildings: { drill_yard: 2 }, army: { footmen: { light: 20, medium: 0, heavy: 0 }, archers: { light: 0, medium: 0, heavy: 0 }, cavalry: { light: 0, medium: 0, heavy: 0 } } } as unknown as Player;
    expect(musterPlan(p, 30)).toEqual({ footman: 30, archer: 0, cavalry: 0 });
  });

  it("musters to its share of the civilians and no further, on half of what it holds", async () => {
    const s = await seat({
      shape: (p) => {
        rich(p);
        p.idlePeasants = 400;
        p.buildings.hearthstead = 60;
        p.buildings.drill_yard = 1;
      },
    });
    const gold = s.player().gold + s.player().bankedGold;
    expect(pb("muster-and-train").want(s.ctx)).toBeGreaterThanOrEqual(30);
    const r = await pb("muster-and-train").run(s.ctx);
    expect(r.did).toBe(true);
    const p = s.player();
    const civ = p.idlePeasants;
    expect(military(p)).toBeGreaterThanOrEqual(Math.floor(civ * ARMY_SHARE));
    expect(military(p)).toBeLessThanOrEqual(Math.ceil(civ * ARMY_SHARE) + 1);
    expect(p.gold + p.bankedGold).toBeGreaterThanOrEqual(gold / 2);
    // Done: it does not want to run again.
    expect(pb("muster-and-train").want(s.ctx)).toBe(0);
  });
});

describe("20 sellsword screen", () => {
  it("is not wanted under the opening peace, or with no trainer to hire through", async () => {
    const s = await seat({ shape: (p) => (rich(p), void (p.buildings.drill_yard = 1)) });
    expect(pb("sellsword-screen").want(s.ctx)).toBe(0);
    const t = await seat({ shape: (p, game) => (rich(p), atLarge(p, game)) });
    expect(pb("sellsword-screen").want(t.ctx)).toBe(0);
    expect((await pb("sellsword-screen").run(t.ctx)).did).toBe(false);
  });

  it("hires light sellswords to the cap of each arm", async () => {
    const s = await seat({
      shape: (p, game) => {
        rich(p);
        atLarge(p, game);
        p.buildings.drill_yard = 2;
        p.army.footmen = { light: 0, medium: 70, heavy: 0 };
      },
    });
    expect(pb("sellsword-screen").want(s.ctx)).toBeGreaterThanOrEqual(30);
    expect((await pb("sellsword-screen").run(s.ctx)).did).toBe(true);
    const p = s.player();
    expect(mercsOfArm(p, "footman")).toBe(Math.floor(70 * MERCENARIES.CAP_RATIO));
    // Below the regulars' rank, so they are a whole shield.
    expect(p.army.mercenaries.footmen.light).toBe(mercsOfArm(p, "footman"));
    expect(pb("sellsword-screen").want(s.ctx)).toBe(0);
  });
});

describe("22 stamina posture", () => {
  const tired = (p: Player) => {
    rich(p);
    p.army.stamina = 30;
  };

  it("is never wanted on the rules alone and does not rest", async () => {
    const s = await seat({ shape: tired });
    expect(pb("stamina-posture").want(s.ctx)).toBe(0);
    expect((await pb("stamina-posture").run(s.ctx)).did).toBe(false);
    expect((await pb("stamina-posture").run(s.ctx, { posture: "rest" })).did).toBe(false);
    // Asked to rest for a revenge it does not hold: still no.
    expect((await pb("stamina-posture").run(s.ctx, { forRevenge: true })).did).toBe(false);
    expect(s.player().army.stamina).toBe(30);
  });

  it("rests on the rules only before a revenge it holds", async () => {
    const s = await seat({
      shape: (p, game) => {
        tired(p);
        const foe = game.addHuman("Raider");
        p.recentAttackers.push({ playerId: foe, tick: game.world.meta.tickNumber });
      },
    });
    expect(s.ctx.b.revenges.held).toHaveLength(1);
    expect(pb("stamina-posture").want(s.ctx)).toBe(0);
    expect(await restBeforeRevenge(s.ctx)).toBe(70);
    expect(s.player().army.stamina).toBe(STAMINA.MAX);
  });

  it("does what the LLM asks: rest by points, drawing the food from the vault", async () => {
    const s = await seat({
      llmUp: true,
      shape: (p) => {
        tired(p);
        // Housekeeping vaults the food; the game rests from the loose pile only.
        p.bankedResources = { food: 20_000, wood: 0, stone: 0, ore: 0 };
        p.resources.food = 0;
      },
    });
    expect(pb("stamina-posture").want(s.ctx)).toBeGreaterThan(0);
    expect((await pb("stamina-posture").run(s.ctx)).did).toBe(false); // no posture named
    expect((await pb("stamina-posture").run(s.ctx, { posture: "rest", points: 25 })).did).toBe(true);
    expect(s.player().army.stamina).toBe(55);
    expect(posture(s.ctx)).toBe("rest");
  });

  it("stays tired when the LLM says so", async () => {
    const s = await seat({ llmUp: true, shape: tired });
    expect((await pb("stamina-posture").run(s.ctx, { posture: "stay-tired" })).did).toBe(true);
    expect(s.player().army.stamina).toBe(30);
    expect(posture(s.ctx)).toBe("stay-tired");
    expect(s.ctx.act.count).toBe(0);
  });
});

describe("23 siege train and engineers", () => {
  it("trains an escort before anything else when the crews are unguarded", async () => {
    const s = await seat({
      shape: (p) => {
        rich(p);
        p.buildings.drill_yard = 1;
        p.buildings.muster_hall = 20;
        p.army.siegeEngineers = 5;
      },
    });
    expect(crewCoverShort(s.player())).toBe(30);
    expect(pb("siege-train").want(s.ctx)).toBeGreaterThanOrEqual(30);
    expect((await pb("siege-train").run(s.ctx)).did).toBe(true);
    expect(crewCoverShort(s.player())).toBe(0);
  });

  it("raises the yard, trains crews within the cap and buys what an operation listed", async () => {
    const s = await seat({
      shape: (p) => {
        rich(p);
        p.idlePeasants = 100;
        p.buildings.muster_hall = 20;
        p.army.footmen.light = 100;
      },
    });
    expect(pb("siege-train").want(s.ctx)).toBe(0);
    s.db.set(s.ctx.bot.botId, SIEGE_NEEDS_KEY, { ropes: 4 });
    expect(pb("siege-train").want(s.ctx)).toBeGreaterThanOrEqual(30);
    expect((await pb("siege-train").run(s.ctx)).did).toBe(true);
    const p = s.player();
    expect(p.buildings.war_foundry).toBe(1);
    expect(p.army.siegeEngineers).toBe(4);
    expect(p.army.siegeGear.ropes).toBe(4);
    expect(crewCoverShort(p)).toBe(0);
  });
});

describe("24 downsize", () => {
  const hungry = (recruits: number) => (p: Player) => {
    p.buildings.grange = 1;
    p.buildings.hearthstead = 40;
    p.buildings.muster_hall = 10;
    p.idlePeasants = 100;
    p.resources.food = 10;
    p.bankedResources = { food: 0, wood: 0, stone: 0, ore: 0 };
    p.army.footmen.light = 60;
    p.army.experiencePoints = 1000;
    p.army.recruits = recruits ? [{ type: "footman", tier: "light", count: recruits, readyAtTick: 1_000_000 }] : [];
  };

  it("sends recruits to the farms when food cannot carry the army", async () => {
    const s = await seat({ shape: hungry(30) });
    expect(pb("downsize").want(s.ctx)).toBeGreaterThanOrEqual(30);
    expect((await pb("downsize").run(s.ctx)).did).toBe(true);
    const p = s.player();
    expect(regularTroops(p)).toBeLessThan(60);
    expect(p.workers.farmers).toBe(60 - regularTroops(p));
    expect(recruitsOf(p.army)).toBe(30 - (60 - regularTroops(p)));
    expect(p.army.experiencePoints).toBe(1000);
  });

  it("does not send veterans home on the rules alone", async () => {
    const s = await seat({ shape: hungry(0) });
    expect(pb("downsize").want(s.ctx)).toBe(0);
    expect((await pb("downsize").run(s.ctx)).did).toBe(false);
    expect(regularTroops(s.player())).toBe(60);
  });
});

describe("26–27 battlements and standing orders", () => {
  it("stocks the parapet for the wall it has", async () => {
    const s = await seat({
      shape: (p, game) => {
        rich(p);
        atLarge(p, game);
        p.buildings.walls = 2;
        p.buildings.war_foundry = 3;
      },
    });
    // The parapet is worked by troops: no trainer, no stores yet.
    expect(pb("battlements").want(s.ctx)).toBe(0);
    s.player().buildings.drill_yard = 1;
    await s.ctx.refresh();
    const short = Object.fromEntries(battlementsShort(s.player()).map((x) => [x.type, x.count]));
    expect(short).toEqual({ rocks: 120, forkpoles: 4, boiling_oil: 6 });
    expect(pb("battlements").want(s.ctx)).toBeGreaterThanOrEqual(30);
    expect((await pb("battlements").run(s.ctx)).did).toBe(true);
    expect(s.player().army.siegeCounters).toMatchObject({ rocks: 120, forkpoles: 4, boiling_oil: 6 });
    expect(pb("battlements").want(s.ctx)).toBe(0);
  });

  it("turns the garrison on the gun line after a bombardment", async () => {
    const s = await seat({ shape: (p) => void (p.buildings.walls = 1) });
    expect(pb("garrison-orders").want(s.ctx)).toBe(0);
    s.ctx.b.battles.push(battle({ mode: "bombard" }));
    const orders = standingOrders(s.ctx);
    expect(orders).toMatchObject({ sally: "engines", catapults: "duel" });
    expect(ordersToChange(s.player(), orders)).toEqual({ sally: "engines" });
    expect((await pb("garrison-orders").run(s.ctx)).did).toBe(true);
    expect(s.player().army.sallyOrder).toBe("engines");
  });
});

describe("28 spy watch", () => {
  const hit = (opId: string) => ({ side: "suffered", arm: "spy", opId, tick: 1 }) as never;

  it("points the scouts at what is being hit, and hunts when it is several things", async () => {
    const s = await seat({ shape: (p) => void (p.buildings.rangers_lodge = 1) });
    expect(watchOrder(s.ctx)).toBeNull();
    s.ctx.b.covert.push(hit("torch_stores"), hit("steal_gold"));
    expect(watchOrder(s.ctx)).toBe("stores");
    expect(pb("spy-watch").want(s.ctx)).toBeGreaterThanOrEqual(30);
    expect((await pb("spy-watch").run(s.ctx)).did).toBe(true);
    expect(s.player().army.scoutOrder).toBe("stores");
    s.ctx.b.covert.push(hit("sow_doubt"));
    expect(watchOrder(s.ctx)).toBe("hunt");
  });
});

describe("29 brace for revenge", () => {
  it("shelters, mends and screens, and does not rest", async () => {
    const s = await seat({
      shape: (p, game) => {
        rich(p);
        atLarge(p, game);
        owedARevenge(p, game);
        p.buildings.drill_yard = 1;
        p.buildings.walls = 1;
        p.wallIntegrity = 0.6;
        p.army.stamina = 35;
      },
    });
    expect(s.ctx.b.revenges.against).toHaveLength(1);
    expect(pb("brace-for-revenge").want(s.ctx)).toBeGreaterThanOrEqual(30);
    expect((await pb("brace-for-revenge").run(s.ctx)).did).toBe(true);
    const p = s.player();
    expect(p.wallIntegrity).toBe(1);
    expect(p.bankedGold).toBeGreaterThan(0);
    expect(mercsOfArm(p, "footman")).toBe(Math.floor(regularsOfArm(p, "footman") * MERCENARIES.CAP_RATIO));
    expect(p.army.stamina).toBe(35);
    expect(s.ctx.act.done.some((d) => d.name === "rest")).toBe(false);
  });

  it("is not wanted when no revenge is owed", async () => {
    const s = await seat({ shape: rich });
    expect(pb("brace-for-revenge").want(s.ctx)).toBe(0);
  });
});

describe("30 vacation", () => {
  it("is never wanted, and never taken, on the rules alone", async () => {
    const s = await seat();
    s.ctx.b.battles.push(battle({ victor: "attacker" }), battle({ victor: "attacker" }));
    expect(pb("vacation").want(s.ctx)).toBe(0);
    expect((await pb("vacation").run(s.ctx)).did).toBe(false);
    expect(s.player().onVacation).toBe(false);
  });

  it("is impossible while a revenge is open against the bot", async () => {
    const s = await seat({ llmUp: true, shape: owedARevenge });
    s.ctx.b.battles.push(battle({ victor: "attacker" }), battle({ victor: "attacker" }));
    expect(pb("vacation").want(s.ctx)).toBe(0);
    expect((await pb("vacation").run(s.ctx)).did).toBe(false);
    expect(s.player().onVacation).toBe(false);
    expect(s.player().vacationQueued ?? false).toBe(false);
  });

  it("steps out when the LLM judges it outmatched, and comes home when told", async () => {
    const s = await seat({ llmUp: true });
    s.ctx.b.battles.push(battle({ victor: "attacker" }), battle({ victor: "attacker" }));
    expect(pb("vacation").want(s.ctx)).toBeGreaterThan(0);
    expect((await pb("vacation").run(s.ctx)).did).toBe(true);
    expect(s.player().onVacation).toBe(true);
    await s.ctx.refresh();
    expect((await pb("vacation").run(s.ctx, { away: false })).did).toBe(true);
    expect(s.player().onVacation).toBe(false);
  });
});

describe("31 answer a bombardment", () => {
  it("mends the wall between volleys and aims the garrison at the engines", async () => {
    const s = await seat({
      shape: (p) => {
        rich(p);
        p.buildings.walls = 2;
        p.wallIntegrity = 0.7;
      },
    });
    expect(pb("answer-bombardment").want(s.ctx)).toBe(0);
    s.ctx.b.battles.push(battle({ mode: "bombard", wallDamage: 0.3 }));
    expect(pb("answer-bombardment").want(s.ctx)).toBeGreaterThanOrEqual(30);
    expect((await pb("answer-bombardment").run(s.ctx)).did).toBe(true);
    const p = s.player();
    expect(p.wallIntegrity).toBe(1);
    expect(p.army.sallyOrder).toBe("engines");
    // The besieger is not on the ladder as thin, so the gates stay shut.
    expect(Boolean(p.army.sortieEnabled)).toBe(false);
  });
});
