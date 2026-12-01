// Truces and the revenges that hold one up (spec/clans.md).
//
//   offered → queued (while a revenge is owed) → hard (24h) → soft (to 72h) → peace
//
// The tests walk that line, and then every way off it: a refusal, a queue that
// never clears, and a blow in the open half.

import { describe, expect, it } from "vitest";
import {
  ALLIANCE,
  CLAN_REVENGES_PER_BOMBARD,
  REVENGE_WINDOW_HOURS,
  TICKS_PER_HOUR,
  TRUCE,
  TURNS_PER_DAY,
  WAR,
} from "../constants";
import { newClan } from "./clanOps";
import {
  acceptTruce,
  breakTruce,
  clanRevengeAgainst,
  declareWar,
  dropTruceOffer,
  grantClanRevenge,
  holdsRevenge,
  mayDeliverClanRevenge,
  offerAlliance,
  offerTruce,
  recordWarKills,
  revengesOwedBetween,
  settleTruce,
  spendClanRevenge,
  strikeBar,
  truceBetween,
  truceStage,
  truceStageEndsAt,
  warIsHot,
  warWith,
} from "./clanPolitics";
import { newEmpire } from "./newEmpire";
import type { Clan, Player } from "./types";

const H = TICKS_PER_HOUR;
const REVENGE = REVENGE_WINDOW_HOURS * H;
const empire = (id: string): Player => newEmpire({ id, name: id, race: "human" });

/** Two clans at war since tick 1000, long past any Beacon grace by 2000. */
function atWar(): { a: Clan; b: Clan } {
  const a = newClan("A", "Iron Pact", empire("A-lead"));
  const b = newClan("B", "Ash Banner", empire("B-lead"));
  a.members.push("a2");
  b.members.push("b2");
  const d = declareWar(a, b, 1000);
  return { a: d.clan, b: d.target };
}

/** The same two, with a truce running since `at`. */
function atTruce(at = 2000): { a: Clan; b: Clan } {
  const { a, b } = atWar();
  const offered = offerTruce(a, b, "A-lead", at, false);
  const r = acceptTruce(offered.other, offered.clan, "B-lead", at, false);
  return { a: r.other, b: r.clan };
}

describe("a truce — offering and answering", () => {
  it("only clans at war can make one", () => {
    const a = newClan("A", "A", empire("A-lead"));
    const b = newClan("B", "B", empire("B-lead"));
    expect(() => offerTruce(a, b, "A-lead", 10, false)).toThrow(/not at war/);
  });

  it("only the Leader or the Vice may offer, accept or refuse", () => {
    const { a, b } = atWar();
    expect(() => offerTruce(a, b, "a2", 2000, false)).toThrow(/Leader or the Vice/);
    const offered = offerTruce(a, b, "A-lead", 2000, false);
    expect(() => acceptTruce(offered.other, offered.clan, "b2", 2000, false)).toThrow(/Leader or the Vice/);
    expect(() => dropTruceOffer(offered.other, offered.clan, "b2")).toThrow(/Leader or the Vice/);
  });

  it("an offer changes nothing until it is answered, and is on both books", () => {
    const { a, b } = atWar();
    const r = offerTruce(a, b, "A-lead", 2000, false);
    expect(r.state).toBe("offered");
    expect(truceStage(r.clan, r.other, 2000)).toBe("offered");
    expect(truceStage(r.other, r.clan, 2000)).toBe("offered");
    expect(truceBetween(r.other, r.clan)?.byClanId).toBe("A");
    // Blows land as they did.
    expect(strikeBar(r.clan, r.other, 2000, false)).toEqual({ breaksTruce: false });
  });

  it("you cannot accept your own offer, or offer twice", () => {
    const { a, b } = atWar();
    const r = offerTruce(a, b, "A-lead", 2000, false);
    expect(() => acceptTruce(r.clan, r.other, "A-lead", 2001, false)).toThrow(/no truce/);
    expect(() => offerTruce(r.clan, r.other, "A-lead", 2001, false)).toThrow(/already stands/);
  });

  it("offering back to a clan that has offered you is accepting", () => {
    const { a, b } = atWar();
    const first = offerTruce(a, b, "A-lead", 2000, false);
    const second = offerTruce(first.other, first.clan, "B-lead", 2001, false);
    expect(second.state).toBe("on");
  });

  it("an offer can be refused by them or taken back by you, and offered again", () => {
    const { a, b } = atWar();
    const r = offerTruce(a, b, "A-lead", 2000, false);
    const refused = dropTruceOffer(r.other, r.clan, "B-lead");
    expect(truceStage(refused.clan, refused.other, 2000)).toBe("none");
    const takenBack = dropTruceOffer(r.clan, r.other, "A-lead");
    expect(truceBetween(takenBack.clan, takenBack.other)).toBeUndefined();
    expect(offerTruce(takenBack.clan, takenBack.other, "A-lead", 2001, false).state).toBe("offered");
    // An agreed truce is not an offer: it cannot be dropped, only broken.
    const { a: x, b: y } = atTruce();
    expect(() => dropTruceOffer(x, y, "A-lead")).toThrow(/No truce is on offer/);
  });
});

describe("a truce — the first day, the open days, and peace", () => {
  it("for the first 24 hours no blow can land", () => {
    const { a, b } = atTruce(2000);
    expect(TRUCE.HARD_HOURS).toBe(24);
    expect(truceStage(a, b, 2000)).toBe("hard");
    expect(truceStage(a, b, 2000 + 24 * H - 1)).toBe("hard");
    const bar = strikeBar(a, b, 2000 + 5 * H, false);
    expect(bar.refuse).toMatch(/No blow can land for another 19 hours/);
    // A revenge between two rulers does not get through either.
    expect(strikeBar(a, b, 2000 + 5 * H, true).refuse).toMatch(/truce holds/);
    expect(strikeBar(b, a, 2000 + 5 * H, false).refuse).toMatch(/truce holds/);
    expect(truceStageEndsAt(a, b, 2000)).toBe(2000 + 24 * H);
  });

  it("from hour 24 to hour 72 a blow can land, and it breaks the truce", () => {
    const { a, b } = atTruce(2000);
    expect(truceStage(a, b, 2000 + 24 * H)).toBe("soft");
    expect(strikeBar(a, b, 2000 + 24 * H, false)).toEqual({ breaksTruce: true });
    expect(strikeBar(b, a, 2000 + 71 * H, false)).toEqual({ breaksTruce: true });
    expect(truceStageEndsAt(a, b, 2000 + 30 * H)).toBe(2000 + 72 * H);
  });

  it("unbroken for 72 hours, the war is over with no victor", () => {
    const { a, b } = atTruce(2000);
    expect(settleTruce(a, b, 2000 + 72 * H - 1, false).turn).toBeUndefined();
    const at = 2000 + 72 * H;
    const r = settleTruce(a, b, at, false);
    expect(r.turn).toBe("peace");
    expect(r.a.wars).toEqual([]);
    expect(r.b.wars).toEqual([]);
    expect(r.a.warRecord).toEqual({ wins: 0, losses: 0 });
    expect(r.b.warRecord).toEqual({ wins: 0, losses: 0 });
    expect(r.a.clockFrozenUntilTick).toBeUndefined();
    expect(r.a.reparations).toBeUndefined();
    // The same two doors shut as after any war.
    expect(() => declareWar(r.a, r.b, at + WAR.NO_REDECLARE_HOURS * H - 1)).toThrow(/too lately/);
    expect(declareWar(r.a, r.b, at + WAR.NO_REDECLARE_HOURS * H).clan.wars).toHaveLength(1);
    expect(() => offerAlliance(r.a, r.b, "A-lead", at + ALLIANCE.AFTER_WAR_DAYS * TURNS_PER_DAY - 1)).toThrow(/too lately/);
  });

  it("the kill tally is kept through a truce that ends in peace, and nobody wins by it", () => {
    let { a, b } = atWar();
    ({ ours: a, theirs: b } = recordWarKills(a, b, 150, 1500));
    const offered = offerTruce(a, b, "A-lead", 2000, false);
    const on = acceptTruce(offered.other, offered.clan, "B-lead", 2000, false);
    expect(warWith(on.other, "B")!.regularKills).toBe(150);
    const r = settleTruce(on.other, on.clan, 2000 + 72 * H, false);
    expect(r.a.warRecord.wins).toBe(0);
  });
});

describe("a truce — waiting on the last revenges", () => {
  function queued(at = 2000): { a: Clan; b: Clan } {
    const { a, b } = atWar();
    const offered = offerTruce(a, b, "A-lead", at, true);
    const r = acceptTruce(offered.other, offered.clan, "B-lead", at, true);
    expect(r.state).toBe("queued");
    return { a: r.other, b: r.clan };
  }

  it("it queues when a revenge is owed, and no new fight may start", () => {
    const { a, b } = queued();
    expect(truceStage(a, b, 2000)).toBe("queued");
    expect(strikeBar(a, b, 2001, false).refuse).toMatch(/waits on the last revenges/);
  });

  it("rulers with a revenge between them may go on striking each other", () => {
    const { a, b } = queued();
    expect(strikeBar(a, b, 2001, true)).toEqual({ breaksTruce: false });
    expect(strikeBar(b, a, 2001, true)).toEqual({ breaksTruce: false });
  });

  it("it begins the moment the last revenge is spent, and the day is counted from then", () => {
    const { a, b } = queued(2000);
    expect(settleTruce(a, b, 2050, true).turn).toBeUndefined();
    const r = settleTruce(a, b, 2060, false);
    expect(r.turn).toBe("started");
    expect(truceStage(r.a, r.b, 2060)).toBe("hard");
    expect(truceStage(r.a, r.b, 2060 + 24 * H - 1)).toBe("hard");
    expect(truceStage(r.a, r.b, 2060 + 24 * H)).toBe("soft");
    expect(truceBetween(r.b, r.a)?.atTick).toBe(2060);
  });

  it("a queue that has not cleared in 72 hours lapses, and the war goes on", () => {
    const { a, b } = queued(2000);
    const still = 2000 + TRUCE.QUEUE_HOURS * H;
    expect(settleTruce(a, b, still - 1, true).turn).toBeUndefined();
    const r = settleTruce(a, b, still, true);
    expect(r.turn).toBe("lapsed");
    expect(truceStage(r.a, r.b, still)).toBe("none");
    expect(r.a.wars).toHaveLength(1);
    // The quiet clock restarts, so the war does not lapse on the spot.
    expect(warWith(r.a, "B")!.lastBloodTick).toBe(still);
    expect(warWith(r.b, "A")!.lastBloodTick).toBe(still);
    // Nobody broke anything: a new truce may be offered at once.
    expect(offerTruce(r.a, r.b, "A-lead", still, false).state).toBe("offered");
  });

  it("an offer nobody has answered is left alone by the clock", () => {
    const { a, b } = atWar();
    const offered = offerTruce(a, b, "A-lead", 2000, false);
    expect(settleTruce(offered.clan, offered.other, 999_999, false).turn).toBeUndefined();
  });
});

describe("a truce — broken", () => {
  it("the war resumes: the breaker is marked, loses its grace, and the other's starts afresh", () => {
    const { a, b } = atTruce(2000);
    b.buildings.beaconLevel = 1; // 12 hours of grace
    a.buildings.beaconLevel = 3; // 24 hours, thrown away
    const at = 2000 + 30 * H;
    const r = breakTruce(a, b, at);
    expect(truceStage(r.breaker, r.other, at)).toBe("none");
    expect(r.breaker.trustPoints).toBe(1);
    expect(r.other.trustPoints).toBeUndefined();
    // Blows against the breaker's members land at war rates at once…
    expect(warIsHot(r.other, r.breaker, at)).toBe(true);
    // …while the other side gets its own grace again, from now.
    expect(warIsHot(r.breaker, r.other, at)).toBe(false);
    expect(warIsHot(r.breaker, r.other, at + 12 * H - 1)).toBe(false);
    expect(warIsHot(r.breaker, r.other, at + 12 * H)).toBe(true);
    // The quiet clock restarts too.
    expect(warWith(r.breaker, "B")!.lastBloodTick).toBe(at);
  });

  it("no new truce in that war for a week, from either side", () => {
    const { a, b } = atTruce(2000);
    const at = 2000 + 30 * H;
    const r = breakTruce(a, b, at);
    const week = TRUCE.AFTER_BREAK_DAYS * TURNS_PER_DAY;
    expect(() => offerTruce(r.breaker, r.other, "A-lead", at + week - 1, false)).toThrow(/truce was broken/);
    expect(() => offerTruce(r.other, r.breaker, "B-lead", at + week - 1, false)).toThrow(/truce was broken/);
    expect(offerTruce(r.other, r.breaker, "B-lead", at + week, false).state).toBe("offered");
  });

  it("marks add up, one a break", () => {
    const { a, b } = atTruce(2000);
    a.trustPoints = 2;
    expect(breakTruce(a, b, 2000 + 30 * H).breaker.trustPoints).toBe(3);
  });

  it("does not mutate the clans handed to it", () => {
    const { a, b } = atTruce(2000);
    breakTruce(a, b, 2000 + 30 * H);
    expect(truceStage(a, b, 2000 + 30 * H)).toBe("soft");
    expect(a.trustPoints).toBeUndefined();
  });
});

describe("revenges between rulers and between clans", () => {
  it("a ruler holds a revenge on whoever struck them, for the window, until it is used", () => {
    const victim = empire("v");
    const striker = empire("s");
    victim.recentAttackers = [{ playerId: "s", tick: 1000 }];
    expect(holdsRevenge(victim, striker, 1000 + REVENGE)).toBe(true);
    expect(holdsRevenge(victim, striker, 1000 + REVENGE + 1)).toBe(false);
    expect(holdsRevenge(striker, victim, 1001)).toBe(false);
    victim.revengeUsed = ["s"];
    expect(holdsRevenge(victim, striker, 1001)).toBe(false);
  });

  it("a bombarded clan holds two revenges, for whoever was a member when the stones fell", () => {
    const { a } = atWar();
    grantClanRevenge(a, "B", 3000);
    expect(CLAN_REVENGES_PER_BOMBARD).toBe(2);
    expect(clanRevengeAgainst(a, "B", 3000)?.strikes).toBe(2);
    expect(mayDeliverClanRevenge(a, "B", "a2", 3000)).toBe(true);
    a.members.push("latecomer");
    expect(mayDeliverClanRevenge(a, "B", "latecomer", 3001)).toBe(false);
    expect(mayDeliverClanRevenge(a, "C", "a2", 3001)).toBe(false);
    expect(clanRevengeAgainst(a, "B", 3000 + REVENGE + 1)).toBeUndefined();
  });

  it("never holds more than two against one banner, however often it is bombarded", () => {
    const { a } = atWar();
    grantClanRevenge(a, "B", 3000);
    grantClanRevenge(a, "B", 3010);
    grantClanRevenge(a, "B", 3020);
    expect(clanRevengeAgainst(a, "B", 3020)?.strikes).toBe(2);
    // The window runs from the latest bombardment.
    expect(clanRevengeAgainst(a, "B", 3020 + REVENGE)?.strikes).toBe(2);
  });

  it("each one delivered is spent, and the second is the last", () => {
    const { a } = atWar();
    grantClanRevenge(a, "B", 3000);
    spendClanRevenge(a, "B");
    expect(clanRevengeAgainst(a, "B", 3001)?.strikes).toBe(1);
    spendClanRevenge(a, "B");
    expect(clanRevengeAgainst(a, "B", 3001)).toBeUndefined();
    spendClanRevenge(a, "B"); // harmless when there is none
  });

  it("revenges against different banners are held apart", () => {
    const { a } = atWar();
    grantClanRevenge(a, "B", 3000);
    grantClanRevenge(a, "C", 3000);
    spendClanRevenge(a, "B");
    expect(clanRevengeAgainst(a, "C", 3001)?.strikes).toBe(2);
  });

  it("knows when anything is still owed between two clans, either way", () => {
    const { a, b } = atWar();
    const players: Record<string, Player> = {};
    for (const id of [...a.members, ...b.members]) players[id] = empire(id);
    expect(revengesOwedBetween(a, b, players, 3000)).toBe(false);

    players["b2"].recentAttackers = [{ playerId: "a2", tick: 2990 }];
    expect(revengesOwedBetween(a, b, players, 3000)).toBe(true);
    expect(revengesOwedBetween(b, a, players, 3000)).toBe(true);
    expect(revengesOwedBetween(a, b, players, 2990 + REVENGE + 1)).toBe(false);

    // A revenge on somebody outside the other clan is not between them.
    players["b2"].recentAttackers = [{ playerId: "stranger", tick: 2990 }];
    expect(revengesOwedBetween(a, b, players, 3000)).toBe(false);

    // A clan's revenge for a bombarded work counts like any other.
    grantClanRevenge(b, "A", 2995);
    expect(revengesOwedBetween(a, b, players, 3000)).toBe(true);
    spendClanRevenge(b, "A");
    spendClanRevenge(b, "A");
    expect(revengesOwedBetween(a, b, players, 3000)).toBe(false);
  });
});
