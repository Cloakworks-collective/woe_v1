// Playbooks 49–52 (market) and 74–79 (endgame), run one at a time against the
// in-memory game. Each test sets a bot's realm up directly in the world, reads
// a fresh briefing, and runs the playbook the way a session would.

import { describe, expect, it } from "vitest";
import { ARMY_FLOORS } from "../../lib/constants";
import { foodUpkeepPerTurn, purseGold, purseRes, rankingScore, type MarketOrder, type Player } from "../../lib/engine";
import { Actions } from "../actions";
import { Store } from "../db";
import { foundMissing } from "../founder";
import { SandboxGame } from "../game/sandbox";
import { seedWorld } from "../../lib/server/world";
import { foundCast } from "../../lib/testing/players";
import type { Ctx } from "../types";
import { foodReserve, goldReserve, me } from "../view";
import { byKey } from "./index";
import { goldKeep, scoreOptions } from "./endgame";
import { warChest } from "./market";
import { battlesOf } from "../../lib/testing/logs";

function rngOf(seed: number) {
  let a = seed;
  return () => {
    a = (a * 1664525 + 1013904223) >>> 0;
    return a / 4294967296;
  };
}

/** A world with one bot in it, and a way to open a session's context on it. */
async function setup() {
  const game = new SandboxGame(foundCast(seedWorld()));
  game.plan = { bots: 1, botClans: 0, botClanSize: 4 };
  const db = new Store();
  const now = Date.parse(game.world.meta.lastTickAt);
  await foundMissing(game, db, { guideShare: 0, rng: rngOf(7), now: () => now });
  const bot = db.bots()[0];
  const mine = (): Player => Object.values(game.world.players).find((p) => p.accountId === bot.botId)!;
  // Nobody is shielded.
  game.world.meta.eraStartedAtTick = -100_000;
  for (const p of Object.values(game.world.players)) p.shieldUntilTick = 0;

  let n = 0;
  const open = async (over: Partial<Ctx> = {}): Promise<Ctx> => {
    const b = (await game.briefing(bot.token))!;
    const act = new Actions(game, bot.token, `test:${n++}`);
    const notes: string[] = [];
    const ctx: Ctx = {
      b,
      bot,
      char: bot.character,
      act,
      db,
      mode: "normal",
      llmUp: false,
      rng: rngOf(3),
      notes,
      log: (line) => notes.push(line),
      refresh: async () => {
        ctx.b = (await game.briefing(bot.token))!;
        act.stale = false;
      },
      ...over,
    };
    act.ctx = ctx;
    return ctx;
  };
  return { game, db, bot, mine, open };
}

const play = (key: string) => byKey(key)!;
const sent = (ctx: Ctx, name: string) => ctx.act.done.filter((d) => d.name === name && d.ok);

/** A realm with people, coin and goods to spend. */
function enrich(p: Player): void {
  p.idlePeasants += 600;
  p.buildings.hearthstead = (p.buildings.hearthstead ?? 0) + 80;
  p.buildings.drill_yard = 3;
  p.buildings.muster_hall = 100;
  p.buildings.walls = Math.max(2, p.buildings.walls ?? 0);
  p.gold = 400_000;
  for (const r of ["food", "wood", "stone", "ore"] as const) p.resources[r] = 200_000;
}

describe("the playbooks are registered", () => {
  it("49–52 and 74–79 are all there", () => {
    for (const key of ["buy-shortages", "sell-surplus", "emergency-liquidity", "war-chest", "ranking-push", "hold-the-crown", "clan-crown", "clock-mode", "break-the-clock", "era-end"]) {
      expect(byKey(key), key).toBeDefined();
    }
  });
});

describe("score per cost (74)", () => {
  it("lists only purchases that raise the game's own score, best per cost first", async () => {
    const w = await setup();
    enrich(w.mine());
    const ctx = await w.open();
    const options = scoreOptions(ctx);
    const base = rankingScore(me(ctx.b));
    expect(options.length).toBeGreaterThan(0);
    for (const o of options) {
      expect(o.gain, o.label).toBeGreaterThan(0);
      expect(rankingScore(o.after) - base, o.label).toBe(o.gain);
      expect(o.perCost, o.label).toBeCloseTo(o.gain / o.value);
    }
    for (let i = 1; i < options.length; i++) expect(options[i - 1].perCost).toBeGreaterThanOrEqual(options[i].perCost);
    // Buildings that score nothing are not offered; the Walls are.
    expect(options.some((o) => o.kind === "build" && o.id === "grange")).toBe(false);
    expect(options.some((o) => o.kind === "build" && o.id === "walls")).toBe(true);
  });

  it("raises the score, keeps the gold reserve and leaves the war chest alone", async () => {
    const w = await setup();
    enrich(w.mine());
    const before = rankingScore(w.mine());
    const stone = purseRes(w.mine(), "stone");
    const ctx = await w.open();
    w.db.set(w.bot.botId, "warChest", { why: "test", need: { stone }, sinceTick: 0 });
    const r = await play("ranking-push").run(ctx, { share: 1 });
    expect(r.did).toBe(true);
    expect(rankingScore(w.mine())).toBeGreaterThan(before);
    expect(purseGold(w.mine())).toBeGreaterThanOrEqual(goldKeep(ctx));
    expect(purseRes(w.mine(), "stone")).toBeGreaterThanOrEqual(stone); // (the game may add to it; the push takes none)
    expect(sent(ctx, "buySiegeGear")).toHaveLength(0); // the siege train scores nothing
  });

  it("is a modest want outside the clock and none once the age is won", async () => {
    const w = await setup();
    enrich(w.mine());
    expect(play("ranking-push").want(await w.open())).toBeLessThanOrEqual(35);
    w.game.world.meta.winner = { kind: "overlord", id: "x", name: "X", atTick: 1 };
    expect(play("ranking-push").want(await w.open())).toBe(0);
  });
});

describe("the clock (75, 77, 78)", () => {
  /** Put a ruler at first place with the regulars the solo clock asks for. */
  function crown(game: SandboxGame, p: Player): void {
    p.army.footmen.heavy = ARMY_FLOORS.INDIVIDUAL + 600;
    p.buildings.muster_hall = 400;
    p.buildings.drill_yard = 3;
    p.buildings.walls = 5;
    p.resources.food = 5_000_000;
    game.tick(1);
  }

  it("clock mode mends the wall, buys score and never attacks or sells", async () => {
    const w = await setup();
    enrich(w.mine());
    crown(w.game, w.mine());
    w.mine().wallIntegrity = 0.5;
    const before = rankingScore(w.mine());
    const ctx = await w.open();
    expect(ctx.b.clock.overlord.mine).toBe(true);
    expect(play("clock-mode").want(ctx)).toBe(90);
    expect(play("sell-surplus").want(ctx)).toBe(0);
    expect(play("break-the-clock").want(ctx)).toBe(0);
    const r = await play("clock-mode").run(ctx);
    expect(r.did).toBe(true);
    expect(w.mine().wallIntegrity).toBe(1);
    expect(rankingScore(w.mine())).toBeGreaterThan(before);
    for (const name of ["attack", "covert", "marketPost", "blackMarketSell", "dischargeTroops"]) expect(sent(ctx, name), name).toHaveLength(0);
  });

  it("at first place a lone ruler trains up to the regulars floor", async () => {
    const w = await setup();
    enrich(w.mine());
    const p = w.mine();
    p.buildings.walls = 10; // enough score for first place without the regulars
    p.idlePeasants = 9000;
    p.buildings.hearthstead = 1200;
    p.buildings.grange = 10;
    p.workers.farmers = 3000;
    p.gold = 5_000_000;
    p.army.footmen.light = 2000;
    p.buildings.muster_hall = 260;
    w.game.tick(1);
    const ctx = await w.open();
    expect(ctx.b.ladder.find((r) => r.you)?.rank).toBe(1);
    expect(ctx.b.clock.overlord.mine).toBe(false);
    expect(play("hold-the-crown").want(ctx)).toBe(80);
    const r = await play("hold-the-crown").run(ctx);
    expect(r.did).toBe(true);
    const after = w.mine();
    const regulars = (["footmen", "archers", "cavalry"] as const).reduce((s, a) => s + after.army[a].light + after.army[a].medium + after.army[a].heavy, 0);
    expect(regulars).toBeGreaterThan(2000);
    expect(after.wallIntegrity).toBe(1);
  });

  it("only a ready character breaks a leader's clock on the rules, and it bombards", async () => {
    const w = await setup();
    const rival = w.game.addHuman("Rival");
    enrich(w.game.world.players[rival]);
    w.game.world.players[rival].shieldUntilTick = 0;
    crown(w.game, w.game.world.players[rival]);
    const p = w.mine();
    enrich(p);
    p.army.footmen.heavy = 1800;
    p.buildings.muster_hall = 300;
    p.army.siegeEngineers = 20;
    p.army.siegeGear.trebuchets = 3;
    p.turnsAvailable = 50;
    w.game.tick(1);

    const calm = await w.open({ char: { ...w.bot.character, attacksPerDay: [5, 6] } });
    expect(calm.b.clock.overlord.holderId).toBe(rival);
    expect(play("break-the-clock").want(calm)).toBe(0);
    expect((await play("break-the-clock").run(calm)).did).toBe(false);

    const ready = await w.open({ char: { ...w.bot.character, attacksPerDay: [10, 15] } });
    expect(play("break-the-clock").want(ready)).toBe(55);
    const r = await play("break-the-clock").run(ready, { targetId: "freeholt" }); // not on the clock: ignored
    expect(r.did).toBe(true);
    const blow = sent(ready, "attack")[0];
    expect(blow.args).toMatchObject({ targetId: rival, mode: "bombard" });
    expect(battlesOf(w.game.world)[0].mode).toBe("bombard");

    // With four revenges open against it, a bot is done for the time being.
    for (const id of ["freeholt", "sylvangrove", "bloodfang", "nightpaw"]) {
      w.game.world.players[id].recentAttackers = [{ playerId: p.id, tick: w.game.world.meta.tickNumber }];
    }
    expect(play("break-the-clock").want(await w.open({ char: { ...w.bot.character, attacksPerDay: [10, 15] } }))).toBe(0);
  });
});

describe("era end (79)", () => {
  it("archives once, in the kv store and the session log, and spends nothing", async () => {
    const w = await setup();
    enrich(w.mine());
    w.game.world.meta.winner = { kind: "overlord", id: "karakdun", name: "Karak Dûn", atTick: 77 };
    const ctx = await w.open();
    expect(play("era-end").want(ctx)).toBe(100);
    const r = await play("era-end").run(ctx);
    expect(r.did).toBe(true);
    expect(ctx.act.count).toBe(0);
    expect(ctx.notes.join(" ")).toMatch(/archive: era \d+ ended at tick 77: Karak Dûn won/);
    expect(w.db.get<{ line: string } | null>(w.bot.botId, "eraArchive", null)?.line).toContain("Karak Dûn");
    expect(play("era-end").want(ctx)).toBe(0);
    for (const key of ["ranking-push", "clock-mode", "clan-crown", "hold-the-crown", "break-the-clock", "buy-shortages", "sell-surplus", "emergency-liquidity", "war-chest"]) {
      expect(play(key).want(ctx), key).toBe(0);
    }
  });
});

describe("the market (49–52)", () => {
  it("sells surplus by caravan, never the granary's keep, and never recalls", async () => {
    const w = await setup();
    const p = w.mine();
    enrich(p);
    p.buildings.market_square = 2;
    p.workers.merchants = 2;
    p.resources.food = Math.ceil(foodUpkeepPerTurn(p) * 144) + 500; // a day of eating: no surplus
    const ctx = await w.open();
    expect(play("sell-surplus").want(ctx)).toBe(40);
    const r = await play("sell-surplus").run(ctx);
    expect(r.did).toBe(true);
    const mine = w.game.world.orders.filter((o) => o.sellerId === p.id);
    // One merchant rides with each caravan; the rules seat more, up to their limit.
    expect(mine.length).toBeGreaterThanOrEqual(2);
    expect(mine.length).toBe(w.mine().workers.merchants);
    expect(mine.every((o) => o.resource !== "food")).toBe(true);
    expect(purseRes(w.mine(), "food")).toBeGreaterThanOrEqual(foodReserve(ctx.b));
    expect(sent(ctx, "marketCancel")).toHaveLength(0);
    // Every merchant is on the road now: nothing more to post next login.
    const again = await w.open();
    await play("sell-surplus").run(again);
    expect(w.game.world.orders.filter((o) => o.sellerId === p.id).length).toBeLessThanOrEqual(4);
    expect(sent(again, "marketCancel")).toHaveLength(0);
  });

  it("buys what the next producer lacks at a fair Bazaar price, with gold from the vault", async () => {
    const w = await setup();
    const seller = w.game.addHuman("Seller");
    const p = w.mine();
    p.buildings.counting_house = 5;
    p.gold = 0;
    p.bankedGold = 2_000_000;
    p.resources.wood = 0;
    p.bankedResources = { ...(p.bankedResources ?? { food: 0, wood: 0, stone: 0, ore: 0 }), wood: 0 };
    const order: MarketOrder = { id: "o1", sellerId: seller, resource: "wood", remaining: 50_000, pricePerUnit: 4, createdTick: 0, arrivesAtTick: 0 };
    w.game.world.orders.push(order);
    const ctx = await w.open();
    expect(play("buy-shortages").want(ctx)).toBe(45);
    const r = await play("buy-shortages").run(ctx);
    expect(r.did).toBe(true);
    expect(purseRes(w.mine(), "wood")).toBeGreaterThan(0);
    expect(purseGold(w.mine())).toBeLessThan(2_000_000);
    expect(purseGold(w.mine())).toBeGreaterThanOrEqual(goldReserve(ctx.b));
    expect(sent(ctx, "blackMarketBuy")).toHaveLength(0); // it could wait

    // At a dear price it waits.
    for (const o of w.game.world.orders) if (o.resource === "wood") o.pricePerUnit = 15; // (the sale rewrote the book: `order` is stale)
    w.mine().resources.wood = 0;
    w.mine().bankedResources = { ...w.mine().bankedResources!, wood: 0 };
    expect(play("buy-shortages").want(await w.open())).toBe(0);
  });

  it("raises emergency gold only when a revenge is open and the screen cannot be paid for", async () => {
    const w = await setup();
    const p = w.mine();
    p.buildings.drill_yard = 1;
    p.buildings.muster_hall = 40;
    p.army.footmen.light = 300;
    p.gold = 0;
    p.bankedGold = 0;
    p.resources.wood = 30_000;
    expect(play("emergency-liquidity").want(await w.open())).toBe(0);

    w.game.world.players["freeholt"].recentAttackers = [{ playerId: p.id, tick: w.game.world.meta.tickNumber }];
    const ctx = await w.open();
    expect(ctx.b.revenges.against).toHaveLength(1);
    expect(play("emergency-liquidity").want(ctx)).toBe(85);
    const r = await play("emergency-liquidity").run(ctx);
    expect(r.did).toBe(true);
    expect(purseGold(w.mine())).toBeGreaterThan(0);
    expect(sent(ctx, "blackMarketSell").every((d) => d.args.resource !== "food")).toBe(true);
  });

  it("opens a war chest for a known need, records it, and closes it when the need is gone", async () => {
    const w = await setup();
    expect(play("war-chest").want(await w.open())).toBe(0);
    w.db.addAppointment({ id: "a1", botId: w.bot.botId, atTick: 99_999, kind: "raid", payload: { chest: { gold: 900_000, ore: 5000 } } });
    const ctx = await w.open();
    expect(play("war-chest").want(ctx)).toBe(50);
    const r = await play("war-chest").run(ctx);
    expect(r.did).toBe(true);
    expect(warChest(ctx)).toMatchObject({ why: "operation raid", need: { gold: 900_000, ore: 5000 } });
    // The chest's gold is not the ranking push's to spend.
    enrich(w.mine());
    const pushing = await w.open();
    await play("ranking-push").run(pushing, { share: 1 });
    expect(purseGold(w.mine())).toBe(400_000);

    w.db.finishAppointment("a1");
    const later = await w.open();
    expect(play("war-chest").want(later)).toBe(30);
    expect((await play("war-chest").run(later)).did).toBe(true);
    expect(warChest(later)).toBeNull();
    expect(play("war-chest").want(later)).toBe(0);
  });
});
