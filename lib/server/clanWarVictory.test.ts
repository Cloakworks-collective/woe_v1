// Winning a clan war, through the front door: the tally a player's attack
// writes, what the winners take, what the losers pay, and the doors that stay
// shut until it is paid.

import { describe, expect, it } from "vitest";
import { applyOneCommand } from "./pipeline";
import { heldByReparations, settleClanPolitics, settleVictory } from "./clanWorld";
import { runOneTick, seedWorld } from "./world";
import type { World } from "./store";
import { foundCast } from "../testing/players";
import { TICKS_PER_HOUR, TURNS_PER_DAY, WAR } from "../constants";
import { liveReparations, newClan, reparationsEndAt, turnYield, warWith, type WarEnd } from "../engine";
import { inboxOf, battlesOf, chronicleOf } from "../testing/logs";

const H = TICKS_PER_HOUR;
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
    p.army.stamina = 100;
    p.gold = 2_000_000;
    p.bankedGold = 0;
    p.resources = { food: 500_000, wood: 500_000, stone: 500_000, ore: 500_000 };
  }
  const ash = newClan(B, "The Ash Banner", world.players[B_LEAD]);
  ash.members.push(B_TWO);
  ash.buildings.hallLevel = 4;
  for (const id of ash.members) {
    world.players[id].clanId = B;
    world.players[id].everJoinedClan = true;
  }
  world.clans[B] = ash;
  return world;
}

const cmd = (world: World, who: string, name: string, args: Record<string, unknown> = {}) =>
  applyOneCommand(world, who, name, args).result;
const inbox = (world: World, who: string) => (inboxOf(world, who)).map((i) => JSON.stringify(i.event)).join("\n");
const news = (world: World) => (chronicleOf(world)).map((c) => c.text).join("\n");

function war(world: World): void {
  const r = cmd(world, A_LEAD, "clanDeclareWar", { clanId: B });
  expect(r.ok, r.message).toBe(true);
}

/** Iron Pact wins outright, with the tally as given. */
function win(world: World, end: Partial<WarEnd> = {}): void {
  const tick = world.meta.tickNumber;
  const loserRates = warWith(world.clans[B], A)?.ratesAtStart ?? {};
  for (const [x, y] of [[A, B], [B, A]]) world.clans[x].wars = world.clans[x].wars.filter((w) => w.clanId !== y);
  settleVictory(world, world.clans[A], world.clans[B], { kills: 2400, losses: 400, loserRates, ...end }, tick);
}

describe("declaring a war writes down what every realm makes", () => {
  it("for the members of both clans, on their own books", () => {
    const world = ready();
    war(world);
    const ours = warWith(world.clans[A], B)!.ratesAtStart!;
    const theirs = warWith(world.clans[B], A)!.ratesAtStart!;
    expect(Object.keys(ours).sort()).toEqual([...world.clans[A].members].sort());
    expect(Object.keys(theirs).sort()).toEqual([B_LEAD, B_TWO].sort());
    expect(theirs[B_LEAD]).toEqual(turnYield(world.players[B_LEAD]));
  });
});

describe("the tally a battle writes", () => {
  it("scores only the attacker's clan, and the blow that puts it far enough ahead wins the war", () => {
    const world = ready();
    war(world);
    // The war is old and hot, and Iron Pact stands one kill short.
    for (const [x, y] of [[A, B], [B, A]]) {
      const w = warWith(world.clans[x], y)!;
      w.declaredAtTick = world.meta.tickNumber - 10 * TURNS_PER_DAY;
    }
    warWith(world.clans[A], B)!.regularKills = WAR.NET_REGULAR_KILLS_TO_WIN - 1;
    warWith(world.clans[B], A)!.regularLosses = WAR.NET_REGULAR_KILLS_TO_WIN - 1;
    // Stonewatch is given a host that will stand and bleed.
    const victim = world.players[B_TWO];
    const striker = world.players[A_TWO];
    victim.army.footmen.heavy = Math.round(
      (striker.army.footmen.heavy + striker.army.footmen.medium + striker.army.footmen.light) * 0.9 + 400,
    );
    victim.buildings.walls = 0;

    const r = cmd(world, A_TWO, "attack", { targetId: B_TWO, mode: "raid" });
    expect(r.ok, r.message).toBe(true);
    const battle = battlesOf(world)[battlesOf(world).length - 1];
    const killed = battle.defenderLosses.footmen + battle.defenderLosses.archers + battle.defenderLosses.cavalry;
    expect(killed).toBeGreaterThan(0);

    expect(world.clans[A].wars).toEqual([]);
    expect(world.clans[A].warRecord.wins).toBe(1);
    expect(world.clans[A].warHistory![0]).toMatchObject({ clanId: B, won: true, losses: 0 });
    expect(world.clans[A].warHistory![0].kills).toBeGreaterThanOrEqual(WAR.NET_REGULAR_KILLS_TO_WIN);
    expect(liveReparations(world.clans[A], world.meta.tickNumber)).toHaveLength(1);
    expect(news(world)).toMatch(/WINS THE WAR against The Ash Banner/);
  });

  it("the defender's kills are on nobody's tally", () => {
    const world = ready();
    war(world);
    for (const [x, y] of [[A, B], [B, A]]) warWith(world.clans[x], y)!.declaredAtTick = world.meta.tickNumber - 10 * TURNS_PER_DAY;
    const victim = world.players[B_TWO];
    const striker = world.players[A_TWO];
    victim.army.footmen.heavy = Math.round(
      (striker.army.footmen.heavy + striker.army.footmen.medium + striker.army.footmen.light) * 0.9 + 400,
    );
    victim.buildings.walls = 0;
    expect(cmd(world, A_TWO, "attack", { targetId: B_TWO, mode: "raid" }).ok).toBe(true);
    const battle = battlesOf(world)[battlesOf(world).length - 1];
    expect(battle.attackerLosses.footmen + battle.attackerLosses.archers + battle.attackerLosses.cavalry).toBeGreaterThan(0);
    // Iron Pact lost men in its own attack. That is not Ash's score.
    expect(warWith(world.clans[B], A)!.regularKills).toBe(0);
    expect(warWith(world.clans[A], B)!.regularLosses).toBe(0);
    expect(warWith(world.clans[A], B)!.regularKills).toBe(warWith(world.clans[B], A)!.regularLosses);
  });
});

describe("what the winners take", () => {
  it("5% of every loser's experience, added up and split equally among the winners", () => {
    const world = ready();
    war(world);
    world.players[B_LEAD].army.experiencePoints = 1_000_000;
    world.players[B_TWO].army.experiencePoints = 400_000;
    const winners = world.clans[A].members;
    for (const id of winners) world.players[id].army.experiencePoints = 100;
    win(world);

    expect(world.players[B_LEAD].army.experiencePoints).toBe(950_000);
    expect(world.players[B_TWO].army.experiencePoints).toBe(380_000);
    const each = Math.floor(70_000 / winners.length);
    for (const id of winners) expect(world.players[id].army.experiencePoints).toBe(100 + each);
    expect(world.clans[A].warHistory![0]).toMatchObject({ won: true, kills: 2400, losses: 400, experienceTaken: 70_000, experienceEach: each });
    expect(world.clans[B].warHistory![0]).toMatchObject({ won: false, clanId: A, kills: 400, losses: 2400 });
  });

  it("is world news, and every member on both sides is told", () => {
    const world = ready();
    war(world);
    win(world);
    expect(news(world)).toMatch(/Iron Pact.*WINS THE WAR against The Ash Banner, 2,400 regulars killed to 400/);
    for (const id of world.clans[A].members) expect(inbox(world, id)).toMatch(/Victory!/);
    for (const id of [B_LEAD, B_TWO]) expect(inbox(world, id)).toMatch(/Defeat\./);
    expect(JSON.parse(inbox(world, B_LEAD).split("\n").pop()!).type).toBe("clanWar");
  });

  it("someone who left the losing clan the day before still pays; someone who left earlier does not", () => {
    const world = ready();
    war(world);
    const gone = world.players[B_TWO];
    gone.army.experiencePoints = 400_000;
    expect(cmd(world, B_TWO, "clanLeave").ok).toBe(true);
    world.meta.tickNumber += WAR.LOSER_LOOKBACK_HOURS * H;
    win(world);
    expect(world.players[B_TWO].army.experiencePoints).toBe(380_000);
    expect(heldByReparations(world, B_TWO, world.meta.tickNumber)).toBe(true);
    expect(inbox(world, B_TWO)).toMatch(/Defeat\./);

    const again = ready();
    war(again);
    again.players[B_TWO].army.experiencePoints = 400_000;
    cmd(again, B_TWO, "clanLeave");
    again.meta.tickNumber += WAR.LOSER_LOOKBACK_HOURS * H + 1;
    win(again);
    expect(again.players[B_TWO].army.experiencePoints).toBe(400_000);
    expect(heldByReparations(again, B_TWO, again.meta.tickNumber)).toBe(false);
  });
});

describe("reparations", () => {
  it("each turn a loser pays a fifth of what the realm makes into the winner's Storage, and the winners pay nothing", () => {
    const world = ready();
    war(world);
    win(world);
    const storageBefore = { ...world.clans[A].storage };
    const winnerGold = world.players[A_LEAD].gold;
    const payer = world.players[B_LEAD];
    const held = liveReparations(world.clans[A], world.meta.tickNumber)[0].payers[B_LEAD];
    expect(held.gold).toBeGreaterThan(0);

    runOneTick(world);
    const r = liveReparations(world.clans[A], world.meta.tickNumber)[0];
    expect(r.collected.gold).toBeGreaterThanOrEqual(Math.floor(held.gold * WAR.TRIBUTE_RATE));
    expect(world.clans[A].storage.gold - storageBefore.gold).toBe(r.collected.gold);
    expect(world.players[A_LEAD].gold).toBeGreaterThanOrEqual(winnerGold);
    expect(world.players[payer.id].gold).toBeLessThan(2_000_000 + held.gold);
  });

  it("idling every worker and zeroing the tax after the war begins saves nothing", () => {
    const honest = ready();
    war(honest);
    win(honest);
    runOneTick(honest);

    const dodger = ready();
    war(dodger);
    const p = dodger.players[B_LEAD];
    for (const role of Object.keys(p.workers) as (keyof typeof p.workers)[]) {
      p.idlePeasants += p.workers[role];
      p.workers[role] = 0;
    }
    p.taxRate = 0;
    win(dodger);
    runOneTick(dodger);

    const paid = (w: World) => liveReparations(w.clans[A], w.meta.tickNumber)[0].collected;
    expect(paid(honest).gold).toBeGreaterThan(0);
    // He made nothing this turn, and was held to what he made when it began.
    expect(paid(dodger).gold).toBeGreaterThanOrEqual(
      Math.floor(liveReparations(dodger.clans[A], dodger.meta.tickNumber)[0].payers[B_LEAD].gold * WAR.TRIBUTE_RATE),
    );
    expect(paid(dodger).gold).toBeGreaterThan(0);
  });

  it("ends after a day, and both clans are told what was paid", () => {
    const world = ready();
    war(world);
    win(world);
    runOneTick(world);
    world.meta.tickNumber += WAR.TRIBUTE_HOURS * TICKS_PER_HOUR;
    settleClanPolitics(world, world.meta.tickNumber);
    expect(world.clans[A].reparations).toEqual([]);
    expect(reparationsEndAt(world.clans, B, world.meta.tickNumber)).toBeUndefined();
    expect(inbox(world, A_LEAD)).toMatch(/reparations of The Ash Banner to .* are paid: .*gold/);
    expect(inbox(world, B_LEAD)).toMatch(/are paid/);
  });
});

describe("until the reparations are paid", () => {
  it("nobody leaves: the leaving waits, can be called off, and otherwise happens when they end", () => {
    const world = ready();
    war(world);
    win(world);
    const r = cmd(world, B_TWO, "clanLeave");
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/nobody may leave until they are paid/);
    expect(world.players[B_TWO].clanId).toBe(B);
    expect(world.clans[B].pendingExits).toEqual([{ id: B_TWO }]);

    expect(cmd(world, B_TWO, "clanStay").message).toMatch(/You will stay/);
    expect(world.clans[B].pendingExits).toEqual([]);

    cmd(world, B_TWO, "clanLeave");
    world.meta.tickNumber += WAR.TRIBUTE_HOURS * TICKS_PER_HOUR;
    settleClanPolitics(world, world.meta.tickNumber);
    expect(world.players[B_TWO].clanId).toBeUndefined();
    expect(world.clans[B].members).toEqual([B_LEAD]);
  });

  it("nobody is removed: the removal waits too, and leadership may call it off", () => {
    const world = ready();
    war(world);
    win(world);
    const r = cmd(world, B_LEAD, "clanKick", { targetId: B_TWO });
    expect(r.message).toMatch(/will be removed in about/);
    expect(world.players[B_TWO].clanId).toBe(B);
    // The one being removed cannot call it off himself.
    expect(cmd(world, B_TWO, "clanStay").ok).toBe(false);
    expect(cmd(world, B_LEAD, "clanStay", { targetId: B_TWO }).ok).toBe(true);
    expect(world.clans[B].pendingExits).toEqual([]);

    cmd(world, B_LEAD, "clanKick", { targetId: B_TWO });
    world.meta.tickNumber += WAR.TRIBUTE_HOURS * TICKS_PER_HOUR;
    settleClanPolitics(world, world.meta.tickNumber);
    expect(world.players[B_TWO].clanId).toBeUndefined();
    expect(inbox(world, B_TWO)).toMatch(/removed from The Ash Banner/);
  });

  it("nobody joins, by petition or by invitation", () => {
    const world = ready();
    war(world);
    win(world);
    const petition = cmd(world, LONER, "clanRequestJoin", { clanId: B });
    expect(petition.ok).toBe(false);
    expect(petition.message).toMatch(/paying war reparations/);
    expect(cmd(world, B_LEAD, "clanInvite", { targetId: LONER }).ok).toBe(true);
    expect(cmd(world, LONER, "clanAcceptInvite", { clanId: B }).message).toMatch(/paying war reparations/);

    world.meta.tickNumber += WAR.TRIBUTE_HOURS * TICKS_PER_HOUR;
    const late = cmd(world, LONER, "clanAcceptInvite", { clanId: B });
    expect(late.ok, late.message).toBe(true);
  });

  it("a payer's vacation waits, and begins when the last of it is paid", () => {
    const world = ready();
    war(world);
    win(world);
    const r = cmd(world, B_LEAD, "vacation", { away: "1" });
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/paying war reparations/);
    expect(world.players[B_LEAD].onVacation).toBe(false);
    expect(world.players[B_LEAD].vacationQueued).toBe(true);
    // A winner may go as he pleases.
    expect(cmd(world, A_LEAD, "vacation", { away: "1" }).message).not.toMatch(/reparations/);

    world.meta.tickNumber += WAR.TRIBUTE_HOURS * TICKS_PER_HOUR;
    runOneTick(world);
    expect(world.players[B_LEAD].onVacation).toBe(true);
  });

  it("a member who joins a clan at war is written onto its books", () => {
    const world = ready();
    war(world);
    expect(cmd(world, B_LEAD, "clanInvite", { targetId: LONER }).ok).toBe(true);
    const joined = cmd(world, LONER, "clanAcceptInvite", { clanId: B });
    expect(joined.ok, joined.message).toBe(true);
    expect(warWith(world.clans[B], A)!.ratesAtStart![LONER]).toEqual(turnYield(world.players[LONER]));
  });
});

describe("a war that goes quiet", () => {
  it("ends in peace: no winner, no record, no reparations, and the world is told", () => {
    const world = ready();
    war(world);
    warWith(world.clans[A], B)!.regularKills = 1500;
    warWith(world.clans[B], A)!.regularLosses = 1500;
    world.meta.tickNumber += WAR.STALE_HOURS * H;
    settleClanPolitics(world, world.meta.tickNumber);
    expect(world.clans[A].wars).toEqual([]);
    expect(world.clans[A].warRecord).toEqual({ wins: 0, losses: 0 });
    expect(world.clans[B].warRecord).toEqual({ wins: 0, losses: 0 });
    expect(world.clans[A].warHistory).toBeUndefined();
    expect(world.clans[B].clockFrozenUntilTick).toBeUndefined();
    expect(liveReparations(world.clans[A], world.meta.tickNumber)).toEqual([]);
    expect(news(world)).toMatch(/The war is over, with no victor/);
    expect(inbox(world, B_TWO)).toMatch(/no victor/);
  });
});
