// Clan politics through the front door: every case here goes through
// `applyOneCommand`, the path a player's click takes, so it proves the rules
// are wired to the commands and not merely true in the engine.

import { describe, expect, it } from "vitest";
import { applyOneCommand } from "./pipeline";
import { settleClanPolitics } from "./clanWorld";
import { readableReports } from "./clanView";
import { seedWorld } from "./world";
import { pushMessage, type World } from "./store";
import { foundCast } from "../testing/players";
import {
  ALLIANCE,
  CLAN_FOUNDING_GOLD,
  REVENGE_WINDOW_HOURS,
  TICKS_PER_HOUR,
  TRUCE,
  TURNS_PER_DAY,
} from "../constants";
import {
  areAllied,
  atWar,
  clanRevengeAgainst,
  eraDay,
  newClan,
  outsideDailyLimit,
  truceStage,
  warIsHot,
  warWith,
} from "../engine";
import { inboxOf, battlesOf, chronicleOf, covertOf } from "../testing/logs";

const H = TICKS_PER_HOUR;

// Two banners of two. Karak Dûn is the strongest empire in the cast, so it can
// strike anyone; the weaker three only ever strike back by revenge.
const A = "ironpact";
const A_LEAD = "grimhold";
const A_TWO = "karakdun";
const B = "clan-ash";
const B_LEAD = "eldervale";
const B_TWO = "stonewatch";
const LONER = "freeholt";

function ready(): World {
  const world = foundCast(seedWorld());
  world.meta.eraStartedAtTick = world.meta.tickNumber - 35 * TURNS_PER_DAY;
  for (const p of Object.values(world.players)) {
    p.shieldUntilTick = 0;
    p.onVacation = false;
    p.turnsAvailable = 400;
    p.spyTurnsAvailable = 200;
    p.army.stamina = 100;
    p.army.spies = Math.max(p.army.spies, 200);
    p.army.scouts = Math.max(p.army.scouts, 60);
    p.buildings.shadow_guild = 10;
    p.buildings.rangers_lodge = 10;
    p.gold = 2_000_000;
    p.resources = { food: 500_000, wood: 500_000, stone: 500_000, ore: 500_000 };
  }
  const ash = newClan(B, "The Ash Banner", world.players[B_LEAD]);
  ash.members.push(B_TWO);
  for (const id of ash.members) {
    world.players[id].clanId = B;
    world.players[id].everJoinedClan = true;
  }
  world.clans[B] = ash;
  return world;
}

const cmd = (world: World, who: string, name: string, args: Record<string, unknown> = {}) =>
  applyOneCommand(world, who, name, args).result;

const pass = (world: World, hours: number) => (world.meta.tickNumber += hours * H);
const inbox = (world: World, who: string) => (inboxOf(world, who)).map((i) => JSON.stringify(i.event)).join("\n");

function ally(world: World): void {
  expect(cmd(world, A_LEAD, "clanAllyOffer", { clanId: B }).ok).toBe(true);
  expect(cmd(world, B_LEAD, "clanAllyAccept", { clanId: A }).ok).toBe(true);
}

function war(world: World): void {
  const r = cmd(world, A_LEAD, "clanDeclareWar", { clanId: B });
  expect(r.ok, r.message).toBe(true);
}

function truce(world: World): void {
  expect(cmd(world, A_LEAD, "clanTruceOffer", { clanId: B }).ok).toBe(true);
  const r = cmd(world, B_LEAD, "clanTruceAccept", { clanId: A });
  expect(r.ok, r.message).toBe(true);
}

describe("allied clans cannot strike each other", () => {
  it("an attack and a spy mission are refused; a scout may still look", () => {
    const world = ready();
    ally(world);
    expect(areAllied(world.clans[A], world.clans[B], world.meta.tickNumber)).toBe(true);

    const hit = cmd(world, A_TWO, "attack", { targetId: B_LEAD, mode: "raid" });
    expect(hit.ok).toBe(false);
    expect(hit.message).toMatch(/your ally/);
    expect(battlesOf(world)).toHaveLength(0);

    const spy = cmd(world, A_TWO, "covert", { targetId: B_LEAD, op: "torch_stores", agents: 60, turns: 30 });
    expect(spy.ok).toBe(false);
    expect(spy.message).toMatch(/your ally/);

    const scout = cmd(world, A_TWO, "covert", { targetId: B_LEAD, op: "survey_gold", agents: 8, turns: 8 });
    expect(scout.ok, scout.message).toBe(true);
  });

  it("no flag forces the blow through", () => {
    const world = ready();
    ally(world);
    const hit = cmd(world, A_TWO, "attack", { targetId: B_LEAD, mode: "raid", breakAlliance: "1", breakTruce: "1" });
    expect(hit.ok).toBe(false);
  });

  it("everyone in both clans is told when it is sealed and when it is ended", () => {
    const world = ready();
    ally(world);
    for (const id of [A_LEAD, A_TWO, B_LEAD, B_TWO]) expect(inbox(world, id)).toMatch(/now allied/);
    expect(cmd(world, B_LEAD, "clanAllyEnd", { clanId: A }).ok).toBe(true);
    for (const id of [A_LEAD, A_TWO, B_LEAD, B_TWO]) expect(inbox(world, id)).toMatch(/ends its alliance/);
  });

  it("ending it still bars a blow for a day, and then it does not", () => {
    const world = ready();
    ally(world);
    cmd(world, A_LEAD, "clanAllyEnd", { clanId: B });
    expect(cmd(world, A_TWO, "attack", { targetId: B_LEAD, mode: "raid" }).message).toMatch(/is ending/);
    expect(cmd(world, A_LEAD, "clanDeclareWar", { clanId: B }).ok).toBe(false);

    pass(world, ALLIANCE.ENDING_HOURS);
    settleClanPolitics(world, world.meta.tickNumber);
    expect(world.clans[A].friendly).toEqual([]);
    expect(world.clans[B].friendly).toEqual([]);
    expect(inbox(world, B_TWO)).toMatch(/run out its 24 hours/);
    const hit = cmd(world, A_TWO, "attack", { targetId: B_LEAD, mode: "raid" });
    expect(hit.ok, hit.message).toBe(true);
  });

  it("cannot be made while a revenge is owed between their members", () => {
    const world = ready();
    expect(cmd(world, A_TWO, "attack", { targetId: B_LEAD, mode: "raid" }).ok).toBe(true);
    const r = cmd(world, A_LEAD, "clanAllyOffer", { clanId: B });
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/Revenges are still owed/);
    pass(world, REVENGE_WINDOW_HOURS + 1);
    expect(cmd(world, A_LEAD, "clanAllyOffer", { clanId: B }).ok).toBe(true);
  });
});

describe("aid between rulers", () => {
  it("crosses to an ally at half, and to nobody else outside the clan", () => {
    const world = ready();
    const refused = cmd(world, A_LEAD, "clanGift", { toId: B_LEAD, what: "wood", amount: 1000 });
    expect(refused.ok).toBe(false);
    expect(refused.message).toMatch(/your own clan and its allies/);

    ally(world);
    // Aid only flows between empires of like size: make these two alike.
    world.players[B_LEAD] = { ...structuredClone(world.players[A_LEAD]), id: B_LEAD, name: "Eldervale", clanId: B };
    const before = world.players[B_LEAD].resources.wood;
    const sent = cmd(world, A_LEAD, "clanGift", { toId: B_LEAD, what: "wood", amount: 1000 });
    expect(sent.ok, sent.message).toBe(true);
    expect(world.players[B_LEAD].resources.wood).toBe(before + 500);
    expect(world.players[B_LEAD].outsideAid?.received.wood).toBe(1000);
    expect(world.players[A_LEAD].outsideAid?.sent.wood).toBe(1000);
    // The clan ledger is for the clan's own members; an ally's gift is not on it.
    expect(world.clans[A].memberLedger[A_LEAD]).toBeUndefined();
  });

  it("is held to the day's limit, which grows with the era", () => {
    const world = ready();
    ally(world);
    world.players[B_LEAD] = { ...structuredClone(world.players[A_LEAD]), id: B_LEAD, name: "Eldervale", clanId: B };
    const limit = outsideDailyLimit("wood", eraDay(world.meta.tickNumber, world.meta.eraStartedAtTick));
    expect(limit).toBeGreaterThanOrEqual(150_000); // thirty days and more into the era
    const tooMuch = cmd(world, A_LEAD, "clanGift", { toId: B_LEAD, what: "wood", amount: limit + 1 });
    expect(tooMuch.ok).toBe(false);
    expect(tooMuch.message).toMatch(/today/);
    expect(cmd(world, A_LEAD, "clanGift", { toId: B_LEAD, what: "wood", amount: limit }).ok).toBe(true);
  });

  it("refuses a resource that does not exist", () => {
    const world = ready();
    expect(cmd(world, A_LEAD, "clanGift", { toId: A_TWO, what: "mithril", amount: 5 }).message).toMatch(/Unknown resource/);
  });
});

describe("a truce between two clans at war", () => {
  it("is offered, accepted, and for a day refuses every blow", () => {
    const world = ready();
    war(world);
    truce(world);
    const tick = world.meta.tickNumber;
    expect(truceStage(world.clans[A], world.clans[B], tick)).toBe("hard");
    for (const id of [A_LEAD, A_TWO, B_LEAD, B_TWO]) expect(inbox(world, id)).toMatch(/are at truce/);

    expect(cmd(world, A_TWO, "attack", { targetId: B_LEAD, mode: "raid" }).message).toMatch(/truce holds/);
    expect(cmd(world, A_TWO, "attack", { targetId: B_LEAD, mode: "raid", breakTruce: "1" }).message).toMatch(/truce holds/);
    expect(cmd(world, A_TWO, "covert", { targetId: B_LEAD, op: "torch_stores", agents: 60, turns: 30 }).message).toMatch(/truce holds/);
    expect(cmd(world, A_TWO, "clanBombard", { clanId: B, which: "hall" }).message).toMatch(/truce holds/);
    expect(battlesOf(world)).toHaveLength(0);
  });

  it("after the first day a blow needs confirming, and then breaks it", () => {
    const world = ready();
    world.clans[A].buildings.beaconLevel = 3;
    war(world);
    truce(world);
    pass(world, TRUCE.HARD_HOURS);
    const tick = world.meta.tickNumber;
    expect(truceStage(world.clans[A], world.clans[B], tick)).toBe("soft");

    // Unconfirmed: the price is named and nothing happens.
    const warned = cmd(world, A_TWO, "attack", { targetId: B_LEAD, mode: "raid" });
    expect(warned.ok).toBe(false);
    expect(warned.message).toMatch(/would break it/);
    expect(battlesOf(world)).toHaveLength(0);
    expect(truceStage(world.clans[A], world.clans[B], tick)).toBe("soft");

    const hit = cmd(world, A_TWO, "attack", { targetId: B_LEAD, mode: "raid", breakTruce: "1" });
    expect(hit.ok, hit.message).toBe(true);
    expect(battlesOf(world)).toHaveLength(1);
    expect(truceStage(world.clans[A], world.clans[B], tick)).toBe("none");
    expect(atWar(world.clans[A], world.clans[B])).toBe(true);

    // One mark on the clan, two on the ruler who struck, none on anyone else.
    expect(world.clans[A].trustPoints).toBe(1);
    expect(world.players[A_TWO].trustPoints).toBe(2);
    expect(world.players[A_LEAD].trustPoints).toBeUndefined();
    expect(world.clans[B].trustPoints).toBeUndefined();

    // The breaker's Beacon, three levels of it, guards nothing now; the other
    // side has its six hours afresh, so the breaking blow itself landed soft.
    expect(warIsHot(world.clans[B], world.clans[A], tick)).toBe(true);
    expect(warIsHot(world.clans[A], world.clans[B], tick)).toBe(false);
    expect(warWith(world.clans[A], B)!.graceForfeitClanId).toBe(A);

    for (const id of [A_LEAD, B_TWO]) expect(inbox(world, id)).toMatch(/the truce with .* is broken/);
    expect((chronicleOf(world)).some((c) => /TRUCE BROKEN/.test(c.text) && /Karak/.test(c.text))).toBe(true);

    // And no new truce in this war for a week.
    expect(cmd(world, B_LEAD, "clanTruceOffer", { clanId: A }).message).toMatch(/truce was broken/);
  });

  it("left alone for 72 hours, it becomes peace with no victor", () => {
    const world = ready();
    war(world);
    truce(world);
    pass(world, TRUCE.TOTAL_HOURS);
    settleClanPolitics(world, world.meta.tickNumber);
    expect(atWar(world.clans[A], world.clans[B])).toBe(false);
    expect(world.clans[A].warRecord).toEqual({ wins: 0, losses: 0 });
    for (const id of [A_LEAD, A_TWO, B_LEAD, B_TWO]) expect(inbox(world, id)).toMatch(/The war is over, with no victor/);
    expect(cmd(world, A_LEAD, "clanDeclareWar", { clanId: B }).message).toMatch(/too lately/);
  });

  it("waits on the last revenge, lets that duel go on, and starts when it is spent", () => {
    const world = ready();
    war(world);
    // Karak Dûn strikes Eldervale: Eldervale now holds a revenge.
    expect(cmd(world, A_TWO, "attack", { targetId: B_LEAD, mode: "raid" }).ok).toBe(true);
    truce(world);
    const tick = world.meta.tickNumber;
    expect(truceStage(world.clans[A], world.clans[B], tick)).toBe("queued");
    for (const id of [A_LEAD, B_TWO]) expect(inbox(world, id)).toMatch(/begins when the last revenge/);

    // No NEW fight: two rulers with nothing between them may not strike.
    const fresh = cmd(world, A_TWO, "attack", { targetId: B_TWO, mode: "raid" });
    expect(fresh.ok).toBe(false);
    expect(fresh.message).toMatch(/waits on the last revenges/);
    expect(cmd(world, A_TWO, "clanBombard", { clanId: B, which: "hall" }).message).toMatch(/waits on the last revenges/);

    // The duel goes on, both ways.
    expect(cmd(world, A_TWO, "attack", { targetId: B_LEAD, mode: "raid" }).ok).toBe(true);
    const back = cmd(world, B_LEAD, "attack", { targetId: A_TWO, mode: "revenge" });
    expect(back.ok, back.message).toBe(true);

    // Still owed (the revenge re-armed the other's), so still queued.
    settleClanPolitics(world, world.meta.tickNumber);
    expect(truceStage(world.clans[A], world.clans[B], world.meta.tickNumber)).toBe("queued");

    // They stop. Once the windows close, it begins.
    pass(world, REVENGE_WINDOW_HOURS + 1);
    settleClanPolitics(world, world.meta.tickNumber);
    expect(truceStage(world.clans[A], world.clans[B], world.meta.tickNumber)).toBe("hard");
    expect(inbox(world, A_LEAD)).toMatch(/The last revenge is spent/);
  });

  it("only the Leader or Vice may make one, and only with a clan they are at war with", () => {
    const world = ready();
    expect(cmd(world, A_LEAD, "clanTruceOffer", { clanId: B }).message).toMatch(/not at war/);
    war(world);
    expect(cmd(world, A_TWO, "clanTruceOffer", { clanId: B }).message).toMatch(/Leader or the Vice/);
  });
});

describe("bombarding a clan's works", () => {
  function armed(world: World): void {
    world.clans[B].buildings.storageLevel = 3;
    const p = world.players[A_TWO];
    p.army.siegeGear.trebuchets = 50;
    p.army.siegeEngineers = 5000;
  }

  it("is refused until their Beacon grace is spent", () => {
    const world = ready();
    armed(world);
    war(world);
    const early = cmd(world, A_TWO, "clanBombard", { clanId: B, which: "storage" });
    expect(early.ok).toBe(false);
    expect(early.message).toMatch(/Beacon still burns/);
    pass(world, 6);
    const late = cmd(world, A_TWO, "clanBombard", { clanId: B, which: "storage" });
    expect(late.ok, late.message).toBe(true);
    expect(world.clans[B].buildings.integrity.storage).toBeLessThan(1);
  });

  it("is refused outside a war, and for a work that does not exist", () => {
    const world = ready();
    armed(world);
    expect(cmd(world, A_TWO, "clanBombard", { clanId: B, which: "storage" }).message).toMatch(/not at war/);
    war(world);
    pass(world, 6);
    expect(cmd(world, A_TWO, "clanBombard", { clanId: B, which: "palace" }).message).toMatch(/No such clan work/);
    expect(cmd(world, A_TWO, "clanBombard", { clanId: B, which: "wonder" }).message).toMatch(/raised no Clan Wonder/);
  });

  it("hands their clan two revenges, to be delivered on any of yours", () => {
    const world = ready();
    armed(world);
    war(world);
    pass(world, 6);
    cmd(world, A_TWO, "clanBombard", { clanId: B, which: "storage" });
    cmd(world, A_TWO, "clanBombard", { clanId: B, which: "storage" });
    const tick = world.meta.tickNumber;
    expect(clanRevengeAgainst(world.clans[B], A, tick)?.strikes).toBe(2);
    expect(inbox(world, B_TWO)).toMatch(/holds 2 revenges/);

    // Stonewatch never fought Grimhold, and delivers the clan's revenge on it.
    const one = cmd(world, B_TWO, "attack", { targetId: A_LEAD, mode: "revenge" });
    expect(one.ok, one.message).toBe(true);
    expect(clanRevengeAgainst(world.clans[B], A, tick)?.strikes).toBe(1);
    const two = cmd(world, B_LEAD, "attack", { targetId: A_TWO, mode: "revenge" });
    expect(two.ok, two.message).toBe(true);
    expect(clanRevengeAgainst(world.clans[B], A, tick)).toBeUndefined();
    // The third finds nothing left to deliver.
    const three = cmd(world, B_LEAD, "attack", { targetId: A_LEAD, mode: "revenge" });
    expect(three.ok).toBe(false);
  });

  it("a ruler's own revenge is used before the clan's", () => {
    const world = ready();
    armed(world);
    war(world);
    pass(world, 6);
    cmd(world, A_TWO, "clanBombard", { clanId: B, which: "storage" });
    // Karak Dûn also raids Eldervale, who now holds a revenge of its own.
    expect(cmd(world, A_TWO, "attack", { targetId: B_LEAD, mode: "raid" }).ok).toBe(true);
    expect(cmd(world, B_LEAD, "attack", { targetId: A_TWO, mode: "revenge" }).ok).toBe(true);
    expect(clanRevengeAgainst(world.clans[B], A, world.meta.tickNumber)?.strikes).toBe(2);
  });
});

describe("the clan's shared reports and pinned notices", () => {
  it("a scout report is shared, read by the clan, opened to allies, and taken back", () => {
    const world = ready();
    expect(cmd(world, A_TWO, "covert", { targetId: LONER, op: "survey_gold", agents: 8, turns: 8 }).ok).toBe(true);
    const id = covertOf(world, A_TWO)[0].id;

    expect(cmd(world, A_TWO, "clanShareReport", { reportId: id, with: "clan" }).ok).toBe(true);
    expect(readableReports(world, world.players[A_LEAD]).map((r) => r.record.id)).toEqual([id]);
    ally(world);
    expect(readableReports(world, world.players[B_LEAD])).toHaveLength(0);

    expect(cmd(world, A_TWO, "clanShareReport", { reportId: id, with: "allies" }).ok).toBe(true);
    const seen = readableReports(world, world.players[B_LEAD]);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ fromAlly: true, clanName: "The Iron Pact" });
    // Nobody outside the two clans sees it.
    expect(readableReports(world, world.players[LONER])).toHaveLength(0);

    // Ending the alliance closes the ally's view at once.
    cmd(world, A_LEAD, "clanAllyEnd", { clanId: B });
    expect(readableReports(world, world.players[B_LEAD])).toHaveLength(0);

    expect(cmd(world, A_TWO, "clanUnshareReport", { reportId: id }).ok).toBe(true);
    expect(readableReports(world, world.players[A_LEAD])).toHaveLength(0);
  });

  it("only your own report can be shared", () => {
    const world = ready();
    cmd(world, A_TWO, "covert", { targetId: LONER, op: "survey_gold", agents: 8, turns: 8 });
    const id = covertOf(world, A_TWO)[0].id;
    expect(cmd(world, A_LEAD, "clanShareReport", { reportId: id, with: "clan" }).message).toMatch(/No such report/);
    expect(cmd(world, LONER, "clanShareReport", { reportId: id, with: "clan" }).message).toMatch(/no clan/);
  });

  it("a pinned message outlives the hall's memory of it", () => {
    const world = ready();
    pushMessage(world, { id: "m1", channel: `clan:${A}`, authorId: A_TWO, authorName: "Karak Dûn", body: "Hold the line.", tick: 10 });
    expect(cmd(world, A_TWO, "clanPin", { messageId: "m1" }).message).toMatch(/Leader or the Vice/);
    expect(cmd(world, A_LEAD, "clanPin", { messageId: "m1" }).ok).toBe(true);
    world.outbox = [];
    expect(world.clans[A].pins).toEqual([{ id: "m1", authorName: "Karak Dûn", body: "Hold the line.", tick: 10 }]);
    // A message from another clan's hall cannot be pinned here.
    pushMessage(world, { id: "m2", channel: `clan:${B}`, authorId: B_LEAD, authorName: "Eldervale", body: "x", tick: 11 });
    expect(cmd(world, A_LEAD, "clanPin", { messageId: "m2" }).ok).toBe(false);
    expect(cmd(world, A_LEAD, "clanUnpin", { pinId: "m1" }).ok).toBe(true);
    expect(world.clans[A].pins).toEqual([]);
  });
});

describe("founding and furling a banner", () => {
  it("founding takes the fee from the whole purse, loose gold first", () => {
    const world = ready();
    const p = world.players[LONER];
    p.gold = 20_000;
    p.bankedGold = 100_000;
    const r = cmd(world, LONER, "clanCreate", { name: "Free Company" });
    expect(r.ok, r.message).toBe(true);
    expect(world.players[LONER].gold).toBe(0);
    expect(world.players[LONER].bankedGold).toBe(100_000 - (CLAN_FOUNDING_GOLD - 20_000));
    const clan = world.clans[world.players[LONER].clanId!];
    expect(clan.buildings.hallLevel).toBe(1);
  });

  it("a banner with nobody under it is struck from the world and every book", () => {
    const world = ready();
    cmd(world, LONER, "clanCreate", { name: "Free Company" });
    const id = world.players[LONER].clanId!;
    expect(cmd(world, A_LEAD, "clanDeclareWar", { clanId: id }).ok).toBe(true);
    expect(world.clans[A].wars).toHaveLength(1);

    expect(cmd(world, LONER, "clanLeave").ok).toBe(true);
    expect(world.clans[id]).toBeUndefined();
    expect(world.clans[A].wars).toHaveLength(0);
    expect(world.players[LONER].clanId).toBeUndefined();
  });

  it("an unknown command is still refused", () => {
    const world = ready();
    expect(cmd(world, A_LEAD, "clanAbolishTaxes").message).toMatch(/Unknown command/);
  });
});
