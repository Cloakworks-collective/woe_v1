// Member-to-member aid, hall silences and the chat throttle.
//
// All three exist to make a specific abuse expensive, so the tests are written
// as the abuse rather than as the happy path: funnel everything to one empire,
// shout the room down, come back a minute after a silence expires.

import { describe, expect, it } from "vitest";
import { CHAT_LIMITS, CLAN_MUTE_DAYS, CLAN_TAX, OUTSIDE_AID, TICKS_PER_HOUR, TURNS_PER_DAY } from "../constants";
import {
  chatLimitProblem,
  clanMuted,
  muteClanMember,
  recentStamps,
  recordChat,
  unmuteClanMember,
} from "./chatLimits";
import {
  eraDay,
  giftTax,
  giftToAlly,
  giftToMember,
  giftableNow,
  newClan,
  outsideDailyLimit,
  outsideEraLimit,
  outsideGiftTax,
  outsideReceivableNow,
  outsideSendableNow,
  receivableNow,
  withinAidBand,
} from "./clanOps";
import { AID_SCORE_BAND, AID_SEED_ALLOWANCE } from "../constants";
import { newEmpire } from "./newEmpire";
import type { Player } from "./types";

const empire = (id: string): Player => newEmpire({ id, name: id, race: "human" });

function pair(): { a: Player; b: Player; clan: ReturnType<typeof newClan> } {
  const a = empire("giver");
  const b = empire("taker");
  const clan = newClan("c1", "Banner", a);
  clan.members.push(b.id);
  return { a, b, clan };
}

const MIN = 60_000;

describe("clan aid — member to member", () => {
  it("moves goods and burns the tax, never rounding for the giver", () => {
    const { a, b, clan } = pair();
    a.gold = 1000;
    const before = a.gold + b.gold;

    const r = giftToMember(a, b, clan, "gold", 101);

    // Ceil on the burn: 50.5 becomes 51, so the giver never profits by a coin.
    expect(giftTax(clan)).toBe(CLAN_TAX.GIFT_BY_WONDER[0]);
    expect(r.taxed).toBe(51);
    expect(r.sent).toBe(101 - r.taxed);
    expect(r.sender.gold).toBe(1000 - 101);
    expect(r.recipient.gold).toBe(b.gold + r.sent);
    // Burned, not banked somewhere: the pair is poorer than it started.
    expect(r.sender.gold + r.recipient.gold).toBeLessThan(before);
  });

  it("makes a funnel cost real money — a hundred relayed gifts is not free", () => {
    const { a, b, clan } = pair();
    a.gold = 10_000;
    let sender = a;
    let recipient = b;
    let moved = 10_000;
    // Ten hops through the clan, as a ring of alts would do it.
    for (let i = 0; i < 10; i++) {
      const r = giftToMember({ ...sender, gold: moved }, { ...recipient, gold: 0 }, clan, "gold", moved);
      moved = r.sent;
      [sender, recipient] = [recipient, sender];
    }
    expect(moved).toBeLessThan(10_000 * 0.5 ** 10 + 1);
    expect(moved).toBeLessThan(15); // all but gone
  });

  it("refuses outsiders, self-gifts, fractions and money you do not have", () => {
    const { a, b, clan } = pair();
    a.gold = 100;
    const outsider = empire("stranger");

    expect(() => giftToMember(a, outsider, clan, "gold", 10)).toThrow();
    expect(() => giftToMember(a, a, clan, "gold", 10)).toThrow();
    expect(() => giftToMember(a, b, clan, "gold", 10.5)).toThrow();
    expect(() => giftToMember(a, b, clan, "gold", 0)).toThrow();
    expect(() => giftToMember(a, b, clan, "gold", -50)).toThrow();
    expect(() => giftToMember(a, b, clan, "gold", 101)).toThrow();
  });

  it("does not mutate the players handed to it", () => {
    const { a, b, clan } = pair();
    a.gold = 500;
    giftToMember(a, b, clan, "gold", 100);
    expect(a.gold).toBe(500);
    expect(b.gold).toBe(empire("taker").gold);
  });

  it("moves resources as well as coin", () => {
    const { a, b, clan } = pair();
    a.resources.wood = 200;
    const r = giftToMember(a, b, clan, "wood", 200);
    expect(r.sender.resources.wood).toBe(0);
    expect(r.recipient.resources.wood).toBe(b.resources.wood + 100);
  });

  it("loses less with each Wonder level: 50%, 35%, 20%, 5%", () => {
    const lands = [0, 1, 2, 3].map((level) => {
      const { a, b, clan } = pair();
      a.gold = 1000;
      clan.buildings.wonderLevel = level;
      return giftToMember(a, b, clan, "gold", 1000).sent;
    });
    expect(lands).toEqual([500, 650, 800, 950]);
  });

  it("loses more when the RECEIVER carries untrustworthy marks, never the giver", () => {
    const { a, b, clan } = pair();
    a.gold = 1000;
    clan.buildings.wonderLevel = 3;
    a.trustPoints = 10; // the giver's marks are nobody's loss here
    expect(giftToMember(a, b, clan, "gold", 1000).sent).toBe(950);
    b.trustPoints = 10;
    expect(giftToMember(a, b, clan, "gold", 1000).sent).toBe(850);
    b.trustPoints = 500; // capped at 30 points on top
    expect(giftToMember(a, b, clan, "gold", 1000).sent).toBe(650);
  });
});

// ── Aid that crosses between allied clans ───────────────────────────────────

describe("aid to a member of an allied clan", () => {
  function allies() {
    const a = empire("giver");
    const b = empire("taker");
    const theirs = newClan("c2", "Friends", b);
    a.gold = 5_000_000;
    a.resources.wood = 5_000_000;
    return { a, b, theirs };
  }

  it("counts the era's days from one", () => {
    expect(eraDay(0, 0)).toBe(1);
    expect(eraDay(TURNS_PER_DAY * 10, 0)).toBe(10);
    expect(eraDay(1000 + TURNS_PER_DAY * 30 + 5, 1000)).toBe(30);
  });

  it("the daily limit grows with the era, and gold's is double", () => {
    expect(outsideDailyLimit("wood", 10)).toBe(50_000);
    expect(outsideDailyLimit("wood", 30)).toBe(150_000);
    expect(outsideDailyLimit("gold", 10)).toBe(100_000);
    expect(outsideEraLimit("wood")).toBe(OUTSIDE_AID.ERA_TOTAL);
    expect(outsideEraLimit("gold")).toBe(2 * OUTSIDE_AID.ERA_TOTAL);
  });

  it("loses half on the way, whatever Wonder either clan has", () => {
    const { a, b, theirs } = allies();
    theirs.buildings.wonderLevel = 3;
    const r = giftToAlly(a, b, theirs, "gold", 1000, 10);
    expect(r.taxed).toBe(500);
    expect(r.sent).toBe(500);
    expect(r.sender.gold).toBe(a.gold - 1000);
    expect(r.recipient.gold).toBe(b.gold + 500);
  });

  it("the receiver's marks AND their clan's both add to the loss, up to the cap", () => {
    const { b, theirs } = allies();
    expect(outsideGiftTax(b, theirs)).toBeCloseTo(0.5);
    b.trustPoints = 4;
    theirs.trustPoints = 3;
    expect(outsideGiftTax(b, theirs)).toBeCloseTo(0.57);
    theirs.trustPoints = 100;
    expect(outsideGiftTax(b, theirs)).toBeCloseTo(0.8);
  });

  it("one sender cannot pass the day's limit, to one ruler or to many", () => {
    const { a, b, theirs } = allies();
    const day = 10;
    const first = giftToAlly(a, b, theirs, "wood", 30_000, day);
    expect(outsideSendableNow(first.sender, "wood", day)).toBe(20_000);
    const other = empire("another");
    expect(() => giftToAlly(first.sender, other, theirs, "wood", 20_001, day)).toThrow(/today/);
    const second = giftToAlly(first.sender, other, theirs, "wood", 20_000, day);
    expect(outsideSendableNow(second.sender, "wood", day)).toBe(0);
    // Gold is a separate budget, and tomorrow is a new one.
    expect(outsideSendableNow(second.sender, "gold", day)).toBe(100_000);
    expect(outsideSendableNow(second.sender, "wood", day + 1)).toBe(55_000);
  });

  it("nobody may be sent more than the era total from outside, whoever sends it", () => {
    const { a, b, theirs } = allies();
    b.outsideAid = { received: { wood: OUTSIDE_AID.ERA_TOTAL - 1000 }, sentDay: 0, sent: {} };
    expect(outsideReceivableNow(b, "wood")).toBe(1000);
    expect(() => giftToAlly(a, b, theirs, "wood", 1001, 90)).toThrow(/this era/);
    // The limit counts what was SENT, before the tax.
    const r = giftToAlly(a, b, theirs, "wood", 1000, 90);
    expect(r.sent).toBe(500);
    expect(outsideReceivableNow(r.recipient, "wood")).toBe(0);
    // A second helper finds the same door shut.
    const helper = empire("second-helper");
    helper.resources.wood = 10_000;
    expect(() => giftToAlly(helper, r.recipient, theirs, "wood", 1, 90)).toThrow(/this era/);
  });

  it("still needs loose goods, whole amounts and empires of like size", () => {
    const { a, b, theirs } = allies();
    expect(() => giftToAlly(a, b, theirs, "gold", 10.5, 10)).toThrow();
    expect(() => giftToAlly(a, b, theirs, "gold", 0, 10)).toThrow();
    a.resources.food = 5;
    expect(() => giftToAlly(a, b, theirs, "food", 6, 10)).toThrow(/loose food/);
    a.army.footmen.light = 5000;
    expect(() => giftToAlly(a, b, theirs, "gold", 100, 10)).toThrow(/ranking score/);
  });

  it("does not mutate the players handed to it", () => {
    const { a, b, theirs } = allies();
    const gold = a.gold;
    giftToAlly(a, b, theirs, "gold", 1000, 10);
    expect(a.gold).toBe(gold);
    expect(a.outsideAid).toBeUndefined();
    expect(b.outsideAid).toBeUndefined();
  });
});

describe("hall silences", () => {
  it("silences for the offered spans and then lifts itself", () => {
    const { b, clan } = pair();
    const days = CLAN_MUTE_DAYS[1];
    const muted = muteClanMember(clan, b.id, days, 1000);

    expect(clanMuted(muted, b.id, 1000)).toBe(true);
    expect(clanMuted(muted, b.id, 1000 + days * 24 * TICKS_PER_HOUR - 1)).toBe(true);
    // Expiry needs no sweep — it is a comparison, so a dead world cannot leave
    // someone silenced forever.
    expect(clanMuted(muted, b.id, 1000 + days * 24 * TICKS_PER_HOUR)).toBe(false);
  });

  it("only hands out the spans on offer", () => {
    const { b, clan } = pair();
    expect(() => muteClanMember(clan, b.id, 30, 0)).toThrow();
    expect(() => muteClanMember(clan, b.id, 0, 0)).toThrow();
  });

  it("lifts early, and leaves everyone else alone", () => {
    const { a, b, clan } = pair();
    const muted = muteClanMember(muteClanMember(clan, b.id, 1, 0), a.id, 1, 0);
    const lifted = unmuteClanMember(muted, b.id);
    expect(clanMuted(lifted, b.id, 10)).toBe(false);
    expect(clanMuted(lifted, a.id, 10)).toBe(true);
    // The input clan is untouched — these run inside a CAS retry.
    expect(clanMuted(muted, b.id, 10)).toBe(true);
  });
});

describe("chat throttle", () => {
  const speak = (p: Player, at: number) => {
    const stop = chatLimitProblem(p, at);
    if (stop) return stop;
    recordChat(p, at);
    return null;
  };

  it("lets a normal conversation through", () => {
    const p = empire("talker");
    // Three in five minutes is the burst cap — spaced out, this is fine.
    expect(speak(p, 0)).toBeNull();
    expect(speak(p, 3 * MIN)).toBeNull();
    expect(speak(p, 6 * MIN)).toBeNull();
    expect(speak(p, 9 * MIN)).toBeNull();
  });

  it("stops a burst, and forgives it once the window slides", () => {
    const p = empire("shouter");
    for (let i = 0; i < CHAT_LIMITS.BURST.messages; i++) expect(speak(p, i * 1000)).toBeNull();
    expect(speak(p, CHAT_LIMITS.BURST.messages * 1000)).toBeTruthy();
    // Just past the oldest stamp's window, one slot frees up.
    expect(speak(p, CHAT_LIMITS.BURST.minutes * MIN + 1)).toBeNull();
  });

  it("holds the hourly and daily ceilings against a paced spammer", () => {
    const p = empire("pacer");
    // Two minutes apart clears the burst rule forever, which is exactly the
    // hole the hourly cap exists to close.
    let at = 0;
    let sent = 0;
    for (let i = 0; i < 30; i++) {
      // 30 tries × 2 min = 58 minutes, all inside one hourly window.
      if (speak(p, at) === null) sent++;
      at += 2 * MIN;
    }
    expect(sent).toBe(CHAT_LIMITS.HOURLY.messages);
    // The window SLIDES rather than resetting on the hour — once the earliest
    // stamps age out, they speak again without a special case anywhere.
    expect(speak(p, CHAT_LIMITS.HOURLY.minutes * MIN + 1)).toBeNull();

    // Across a day, the daily cap is the binding one: ten minutes apart is
    // only six an hour, so nothing else can stop them.
    const q = empire("marathon");
    at = 0;
    sent = 0;
    for (let i = 0; i < 140; i++) {
      if (speak(q, at) === null) sent++;
      at += 10 * MIN;
    }
    expect(sent).toBe(CHAT_LIMITS.DAILY.messages);
  });

  it("keeps the stamp list bounded — it lives on the player forever", () => {
    const p = empire("longwinded");
    let at = 0;
    for (let i = 0; i < 500; i++) {
      speak(p, at);
      at += 20 * MIN;
    }
    // Anything older than the longest window is dead weight in the world blob.
    expect(recentStamps(p, at).length).toBeLessThanOrEqual(CHAT_LIMITS.DAILY.messages);
    expect((p.chatStamps ?? []).length).toBeLessThanOrEqual(CHAT_LIMITS.DAILY.messages);
  });
});

// ── The two rules that stop aid being a funnel ──────────────────────────────
// Both exist for the same abuse: a second account founded only to feed a first.

describe("clan aid — the ±30% score band", () => {
  it("refuses aid to an empire far below your weight — the feeder-alt case", () => {
    const { a, b, clan } = pair();
    a.gold = 100_000;
    // A real main against a day-old alt: 20 footmen against none is already
    // well outside the band.
    a.army.footmen.heavy = 400;
    expect(withinAidBand(a, b)).toBe(false);
    expect(() => giftToMember(a, b, clan, "gold", 1_000)).toThrow(/ranking score/i);
  });

  it("refuses it in the other direction too — no bankrolling a minnow", () => {
    const { a, b, clan } = pair();
    b.army.footmen.heavy = 400; // the RECIPIENT is the giant now
    b.gold = 0;
    a.gold = 100_000;
    expect(withinAidBand(a, b)).toBe(false);
    expect(() => giftToMember(a, b, clan, "gold", 1_000)).toThrow(/ranking score/i);
  });

  it("allows it between empires of comparable standing", () => {
    const { a, b, clan } = pair();
    a.gold = 10_000;
    expect(withinAidBand(a, b)).toBe(true);
    expect(giftToMember(a, b, clan, "gold", 1_000).sent).toBeGreaterThan(0);
  });

  it("is symmetric — the band cannot depend on who asks", () => {
    const { a, b } = pair();
    a.army.footmen.heavy = 50;
    expect(withinAidBand(a, b)).toBe(withinAidBand(b, a));
  });

  it("uses the configured width", () => {
    expect(AID_SCORE_BAND).toBeGreaterThan(0);
    expect(AID_SCORE_BAND).toBeLessThan(1);
  });
});

describe("clan aid — the 3× ledger, both directions", () => {
  it("seeds a fresh clan so the first gift is possible at all", () => {
    const { a, b, clan } = pair();
    expect(giftableNow(clan, a.id, "gold")).toBe(AID_SEED_ALLOWANCE);
    expect(receivableNow(clan, b.id, "gold")).toBe(AID_SEED_ALLOWANCE);
  });

  it("stops a giver who has never taken anything in, past the seed", () => {
    const { a, b, clan } = pair();
    a.gold = AID_SEED_ALLOWANCE * 4;
    // Spend the whole seed in one gift…
    const r = giftToMember(a, b, clan, "gold", AID_SEED_ALLOWANCE);
    expect(giftableNow(r.clan, a.id, "gold")).toBe(0);
    // …and the next coin is refused: they have given, never received.
    const sender = { ...r.sender };
    expect(() => giftToMember(sender, r.recipient, r.clan, "gold", 1)).toThrow(/3×/);
  });

  it("stops a recipient being propped up beyond three times their keep", () => {
    const { a, b, clan } = pair();
    a.gold = 1_000_000;
    // Give the sender room by crediting them as a taker, so only the
    // RECIPIENT's cap can be the thing that bites.
    clan.memberLedger[a.id] = {
      deposited: { gold: 0, food: 0, wood: 0, stone: 0, ore: 0 },
      withdrawn: { gold: 1_000_000, food: 0, wood: 0, stone: 0, ore: 0 },
    };
    const room = receivableNow(clan, b.id, "gold");
    expect(room).toBe(AID_SEED_ALLOWANCE);
    // Half of a gift is burned on the way, so three times the room lands as
    // one and a half times it: more than they may be given.
    expect(() => giftToMember(a, b, clan, "gold", room * 3)).toThrow(/3×/);
  });

  it("writes both sides to the SAME book the vault uses", () => {
    const { a, b, clan } = pair();
    a.gold = 5_000;
    const r = giftToMember(a, b, clan, "gold", 1_000);
    // Giving reads as putting in; receiving as taking out — whichever door.
    expect(r.clan.memberLedger[a.id].deposited.gold).toBe(1_000);
    expect(r.clan.memberLedger[b.id].withdrawn.gold).toBe(r.sent);
  });

  it("charges the recipient only what LANDED, not the burned tax", () => {
    const { a, b, clan } = pair();
    a.gold = 5_000;
    const r = giftToMember(a, b, clan, "gold", 1_000);
    expect(r.taxed).toBe(500);
    expect(r.clan.memberLedger[b.id].withdrawn.gold).toBe(1_000 - r.taxed);
  });

  it("keeps each resource on its own budget", () => {
    const { a, b, clan } = pair();
    a.gold = 100_000;
    a.resources.wood = 100_000;
    const r = giftToMember(a, b, clan, "gold", AID_SEED_ALLOWANCE);
    expect(giftableNow(r.clan, a.id, "gold")).toBe(0);
    expect(giftableNow(r.clan, a.id, "wood")).toBe(AID_SEED_ALLOWANCE);
  });
});
