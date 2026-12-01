// Alliances (spec/clans.md).
//
// An alliance is a wall: members of allied clans cannot strike each other at
// all. So these tests are about when one can be made, how many a clan can hold,
// and the day it takes to stop binding once it is ended.

import { describe, expect, it } from "vitest";
import { ALLIANCE, TICKS_PER_HOUR, TURNS_PER_DAY, WAR } from "../constants";
import { newClan, setMemberRole } from "./clanOps";
import {
  acceptAlliance,
  allianceEndsAt,
  allianceOfferFrom,
  areAllied,
  bond,
  declareWar,
  declineAlliance,
  endAlliance,
  lapseStaleWar,
  offerAlliance,
  settleAlliances,
  strikeBar,
  swornPeace,
} from "./clanPolitics";
import { newEmpire } from "./newEmpire";
import type { Clan, Player } from "./types";

const empire = (id: string): Player => newEmpire({ id, name: id, race: "human" });
const clanOf = (id: string, name = id): Clan => newClan(id, name, empire(`${id}-lead`));
const NOTICE = ALLIANCE.ENDING_HOURS * TICKS_PER_HOUR;

function twoClans(): { a: Clan; b: Clan } {
  const a = clanOf("A", "Iron Pact");
  const b = clanOf("B", "Gold Company");
  a.members.push("a-grunt");
  a.buildings.hallLevel = 2;
  return { a, b };
}

/** Two clans, allied at tick 100. */
function allied(): { a: Clan; b: Clan } {
  const { a, b } = twoClans();
  const offered = offerAlliance(a, b, "A-lead", 100);
  const sealed = acceptAlliance(offered.target, offered.clan, "B-lead", 100);
  return { a: sealed.target, b: sealed.clan };
}

describe("alliances — offering and sealing", () => {
  it("an offer lands on the other banner, and binds nobody yet", () => {
    const { a, b } = twoClans();
    const r = offerAlliance(a, b, "A-lead", 100);
    expect(allianceOfferFrom(r.target, a.id)).toBe(true);
    expect(allianceOfferFrom(r.clan, b.id)).toBe(false);
    expect(bond(r.clan, r.target, 100)).toBe("none");
  });

  it("accepting writes both lists, so the pact is never half-signed", () => {
    const { a, b } = allied();
    expect(a.friendly).toEqual(["B"]);
    expect(b.friendly).toEqual(["A"]);
    expect(areAllied(a, b, 100)).toBe(true);
    expect(areAllied(b, a, 100)).toBe(true);
    expect(b.allianceOffers).toEqual([]);
  });

  it("a half-written pact reads as none", () => {
    const { a, b } = twoClans();
    a.friendly.push(b.id); // only one side
    expect(bond(a, b, 0)).toBe("none");
    expect(swornPeace(a, b, 0)).toBe(false);
  });

  it("offering to a clan that has already offered you seals it at once", () => {
    const { a, b } = twoClans();
    const first = offerAlliance(a, b, "A-lead", 100);
    const second = offerAlliance(first.target, first.clan, "B-lead", 101);
    expect(areAllied(second.clan, second.target, 101)).toBe(true);
  });

  it("only the Leader or the Vice may offer, accept, decline or end", () => {
    const { a, b } = twoClans();
    const withOfficer = setMemberRole(a, "A-lead", "a-grunt", "officer");
    expect(() => offerAlliance(withOfficer, b, "a-grunt", 100)).toThrow(/Leader or the Vice/);
    const withVice = setMemberRole(a, "A-lead", "a-grunt", "vice");
    expect(allianceOfferFrom(offerAlliance(withVice, b, "a-grunt", 100).target, "A")).toBe(true);
    const offered = offerAlliance(a, b, "A-lead", 100);
    expect(() => acceptAlliance(offered.target, offered.clan, "nobody", 100)).toThrow(/Leader or the Vice/);
    expect(() => declineAlliance(offered.target, "A", "nobody")).toThrow(/Leader or the Vice/);
    const pact = allied();
    expect(() => endAlliance(pact.a, pact.b, "a-grunt", 200)).toThrow(/Leader or the Vice/);
  });

  it("declining clears the offer and keeps no grudge", () => {
    const { a, b } = twoClans();
    const offered = offerAlliance(a, b, "A-lead", 100);
    const declined = declineAlliance(offered.target, "A", "B-lead");
    expect(allianceOfferFrom(declined, "A")).toBe(false);
    expect(allianceOfferFrom(offerAlliance(offered.clan, declined, "A-lead", 101).target, "A")).toBe(true);
  });

  it("refuses yourself, a duplicate offer, and an offer nobody made", () => {
    const { a, b } = twoClans();
    expect(() => offerAlliance(a, a, "A-lead", 100)).toThrow(/yourself/);
    const offered = offerAlliance(a, b, "A-lead", 100);
    expect(() => offerAlliance(offered.clan, offered.target, "A-lead", 101)).toThrow(/already stands/);
    expect(() => acceptAlliance(a, b, "A-lead", 100)).toThrow(/no offer/);
    const pact = allied();
    expect(() => offerAlliance(pact.a, pact.b, "A-lead", 102)).toThrow(/already allied/i);
  });
});

describe("alliances — when one cannot be made", () => {
  it("a clan holds two, and no more", () => {
    expect(ALLIANCE.MAX).toBe(2);
    let hub = clanOf("hub");
    for (const id of ["x", "y"]) {
      const o = offerAlliance(hub, clanOf(id), "hub-lead", 10);
      hub = acceptAlliance(o.target, o.clan, `${id}-lead`, 10).target;
    }
    expect(hub.friendly).toHaveLength(2);
    // The third is refused whichever side asks.
    expect(() => offerAlliance(hub, clanOf("z"), "hub-lead", 11)).toThrow(/already holds 2/);
    expect(() => offerAlliance(clanOf("z"), hub, "z-lead", 11)).toThrow(/already holds 2/);
  });

  it("an alliance still running out counts against the two until it is gone", () => {
    let hub = clanOf("hub");
    const others: Record<string, Clan> = {};
    for (const id of ["x", "y"]) {
      const o = offerAlliance(hub, clanOf(id), "hub-lead", 10);
      const sealed = acceptAlliance(o.target, o.clan, `${id}-lead`, 10);
      hub = sealed.target;
      others[id] = sealed.clan;
    }
    hub = endAlliance(hub, others.x, "hub-lead", 100).clan;
    expect(() => offerAlliance(hub, clanOf("z"), "hub-lead", 100 + NOTICE - 1)).toThrow(/already holds 2/);
    expect(allianceOfferFrom(offerAlliance(hub, clanOf("z"), "hub-lead", 100 + NOTICE).target, "hub")).toBe(true);
  });

  it("not with a clan you are at war with", () => {
    const { a, b } = twoClans();
    const war = declareWar(a, b, 100);
    expect(() => offerAlliance(war.clan, war.target, "A-lead", 101)).toThrow(/at war/);
  });

  it("not within a week of a war between the two", () => {
    const { a, b } = twoClans();
    const war = declareWar(a, b, 100);
    const ended = lapseStaleWar(war.clan, war.target, 100 + WAR.STALE_HOURS * TICKS_PER_HOUR);
    const at = 100 + WAR.STALE_HOURS * TICKS_PER_HOUR;
    const week = ALLIANCE.AFTER_WAR_DAYS * TURNS_PER_DAY;
    expect(() => offerAlliance(ended.a, ended.b, "A-lead", at + week - 1)).toThrow(/fought them too lately/);
    expect(() => offerAlliance(ended.b, ended.a, "B-lead", at + week - 1)).toThrow(/fought them too lately/);
    expect(allianceOfferFrom(offerAlliance(ended.a, ended.b, "A-lead", at + week).target, "A")).toBe(true);
  });

  it("not while a revenge is owed between their members, at offer or at acceptance", () => {
    const { a, b } = twoClans();
    expect(() => offerAlliance(a, b, "A-lead", 100, true)).toThrow(/Revenges are still owed/);
    const offered = offerAlliance(a, b, "A-lead", 100, false);
    expect(() => acceptAlliance(offered.target, offered.clan, "B-lead", 101, true)).toThrow(/Revenges are still owed/);
    expect(areAllied(...pairOf(acceptAlliance(offered.target, offered.clan, "B-lead", 101, false)), 101)).toBe(true);
  });
});

const pairOf = (r: { clan: Clan; target: Clan }): [Clan, Clan] => [r.clan, r.target];

describe("alliances — allies cannot strike each other", () => {
  it("the blow is refused, both ways", () => {
    const { a, b } = allied();
    expect(strikeBar(a, b, 200, false).refuse).toMatch(/your ally/);
    expect(strikeBar(b, a, 200, false).refuse).toMatch(/your ally/);
    // Not even a revenge held from before gets through.
    expect(strikeBar(a, b, 200, true).refuse).toMatch(/your ally/);
  });

  it("war cannot be declared on an ally", () => {
    const { a, b } = allied();
    expect(() => declareWar(a, b, 200)).toThrow(/End the alliance/);
    expect(() => declareWar(b, a, 200)).toThrow(/End the alliance/);
  });

  it("clans that are neither allied nor at truce may strike freely", () => {
    const { a, b } = twoClans();
    expect(strikeBar(a, b, 200, false)).toEqual({ breaksTruce: false });
    expect(strikeBar(a, undefined, 200, false)).toEqual({ breaksTruce: false });
    expect(strikeBar(undefined, b, 200, false)).toEqual({ breaksTruce: false });
  });
});

describe("alliances — ending one takes a day", () => {
  it("what is shared stops at once; the bar on striking holds for the notice", () => {
    const { a, b } = allied();
    const ended = endAlliance(a, b, "A-lead", 500);
    expect(ended.endsAtTick).toBe(500 + NOTICE);
    expect(allianceEndsAt(ended.clan, ended.target)).toBe(500 + NOTICE);
    // Not allied for reports and aid…
    expect(areAllied(ended.clan, ended.target, 500)).toBe(false);
    // …but still sworn not to strike, from either side.
    expect(bond(ended.clan, ended.target, 500 + NOTICE - 1)).toBe("ending");
    expect(strikeBar(ended.clan, ended.target, 500 + NOTICE - 1, false).refuse).toMatch(/is ending/);
    expect(strikeBar(ended.target, ended.clan, 500 + NOTICE - 1, false).refuse).toMatch(/is ending/);
    expect(() => declareWar(ended.clan, ended.target, 500 + NOTICE - 1)).toThrow(/End the alliance/);
    // When the notice is spent, nothing binds them.
    expect(bond(ended.clan, ended.target, 500 + NOTICE)).toBe("none");
    expect(strikeBar(ended.clan, ended.target, 500 + NOTICE, false).refuse).toBeUndefined();
    expect(declareWar(ended.clan, ended.target, 500 + NOTICE).clan.wars).toHaveLength(1);
  });

  it("either side may end it; it cannot be ended twice or re-offered mid-notice", () => {
    const { a, b } = allied();
    const ended = endAlliance(b, a, "B-lead", 500);
    expect(() => endAlliance(ended.target, ended.clan, "A-lead", 501)).toThrow(/already ending/);
    expect(() => offerAlliance(ended.target, ended.clan, "A-lead", 501)).toThrow(/not yet run out/);
    const { a: x, b: y } = twoClans();
    expect(() => endAlliance(x, y, "A-lead", 500)).toThrow(/not allied/i);
  });

  it("the sweep clears a spent alliance from both books, and only then", () => {
    const { a, b } = allied();
    const ended = endAlliance(a, b, "A-lead", 500);
    expect(settleAlliances(ended.clan, 500 + NOTICE - 1)).toEqual([]);
    expect(ended.clan.friendly).toEqual(["B"]);
    expect(settleAlliances(ended.clan, 500 + NOTICE)).toEqual(["B"]);
    expect(settleAlliances(ended.target, 500 + NOTICE)).toEqual(["A"]);
    expect(ended.clan.friendly).toEqual([]);
    expect(ended.target.friendly).toEqual([]);
    expect(ended.clan.allianceEndsAtTick).toEqual({});
  });

  it("a pact sealed again starts clean", () => {
    const { a, b } = allied();
    const ended = endAlliance(a, b, "A-lead", 500);
    const at = 500 + NOTICE;
    settleAlliances(ended.clan, at);
    settleAlliances(ended.target, at);
    const offered = offerAlliance(ended.clan, ended.target, "A-lead", at);
    const sealed = acceptAlliance(offered.target, offered.clan, "B-lead", at);
    expect(bond(sealed.clan, sealed.target, at + 10_000)).toBe("allied");
  });

  it("does not mutate the clans handed to it", () => {
    const { a, b } = allied();
    endAlliance(a, b, "A-lead", 500);
    expect(a.allianceEndsAtTick).toBeUndefined();
    expect(bond(a, b, 500)).toBe("allied");
  });
});
