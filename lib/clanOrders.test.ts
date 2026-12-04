import { describe, expect, it } from "vitest";
import {
  ORDER_MAX_HOURS,
  answersText,
  askFields,
  askText,
  expiryLabel,
  hoursToTick,
  mayAnswerOrder,
  openAsks,
  orderConcerns,
  orderFields,
  orderText,
  ordersToShow,
  standTicksFor,
  ticksUntil,
} from "./clanOrders";
import type { ClanAsk, ClanOrder } from "./engine/types";
import { applyOneCommand } from "./server/pipeline";
import { seedWorld } from "./server/world";

const NOW = 1000;
const names: Record<string, string> = { a: "Ada", b: "Bors", c: "Cyne", x: "Varn" };
const nameOf = (id: string) => names[id] ?? "?";

const order = (over: Partial<ClanOrder> = {}): ClanOrder => ({
  id: "o1",
  byId: "a",
  toId: "all",
  kind: "note",
  issuedAtTick: NOW,
  expiresAtTick: NOW + 144,
  answers: {},
  ...over,
});

const ask = (over: Partial<ClanAsk> = {}): ClanAsk => ({
  id: "q1",
  byId: "b",
  kind: "note",
  askedAtTick: NOW,
  expiresAtTick: NOW + 144,
  ...over,
});

describe("hours from now, as a tick", () => {
  it("counts six ticks to the hour", () => {
    expect(hoursToTick(NOW, 3)).toBe(NOW + 18);
    expect(hoursToTick(NOW, "1.5")).toBe(NOW + 9);
  });

  it("reads blank, zero, negative and nonsense as no set time", () => {
    for (const h of ["", "  ", 0, -2, "soon", undefined, null, NaN]) expect(hoursToTick(NOW, h)).toBe(0);
  });

  it("never lands on the present tick, and never past the longest an order stands", () => {
    expect(hoursToTick(NOW, 0.01)).toBe(NOW + 1);
    expect(hoursToTick(NOW, 500)).toBe(NOW + ORDER_MAX_HOURS * 6);
  });

  it("lengthens an order only when its hour lies beyond the default day", () => {
    expect(standTicksFor("")).toBe(0);
    expect(standTicksFor(5)).toBe(0);
    expect(standTicksFor(30)).toBe(30 * 6 + 6);
    expect(standTicksFor(72)).toBe(432);
  });
});

describe("time left", () => {
  it("says how far ahead a tick lies", () => {
    expect(ticksUntil(NOW + 2, NOW)).toBe("in 20m");
    expect(ticksUntil(NOW + 30, NOW)).toBe("in 5h");
    expect(ticksUntil(NOW + 144 * 3, NOW)).toBe("in 3d");
    expect(ticksUntil(NOW, NOW)).toBe("now");
  });

  it("marks a lapsed order as expired", () => {
    expect(expiryLabel(NOW + 30, NOW)).toBe("in 5h");
    expect(expiryLabel(NOW, NOW)).toBe("expired");
    expect(expiryLabel(NOW - 10, NOW)).toBe("expired");
  });
});

describe("an order in words", () => {
  it("describes each kind", () => {
    expect(orderText(order({ kind: "deposit", what: "gold", amount: 5000 }), nameOf, NOW)).toBe(
      "Deposit 5,000 gold into Clan Storage",
    );
    expect(orderText(order({ kind: "build", what: "hall" }), nameOf, NOW)).toBe("Take a build turn on the Clan Hall");
    expect(orderText(order({ kind: "scout", targetId: "x" }), nameOf, NOW)).toBe("Scout Varn");
    expect(orderText(order({ kind: "strike", targetId: "x", atTick: NOW + 18 }), nameOf, NOW)).toBe("Strike Varn, in 3h");
    expect(orderText(order({ kind: "support", targetId: "x" }), nameOf, NOW)).toBe("Support the strike on Varn");
    expect(orderText(order({ kind: "posture", what: "stand_down" }), nameOf, NOW)).toBe("Posture: stand down");
    expect(orderText(order({ kind: "note" }), nameOf, NOW)).toBe("Note");
  });

  it("copes with an order missing its parts, and a strike whose hour has gone", () => {
    expect(orderText(order({ kind: "deposit" }), nameOf, NOW)).toBe("Deposit goods into Clan Storage");
    expect(orderText(order({ kind: "scout" }), nameOf, NOW)).toBe("Scout a target to be named");
    expect(orderText(order({ kind: "posture", what: "hold the line" }), nameOf, NOW)).toBe("Posture: hold the line");
    expect(orderText(order({ kind: "strike", targetId: "x", atTick: NOW - 1 }), nameOf, NOW)).toBe(
      "Strike Varn, time passed",
    );
  });

  it("lists who answered what", () => {
    expect(answersText(order(), nameOf)).toBe("No answer yet");
    expect(answersText(order({ answers: { b: "accepted", c: "done" } }), nameOf)).toBe("Bors accepted · Cyne done");
  });

  it("describes a request", () => {
    expect(askText(ask({ kind: "goods", what: "food", amount: 2000 }), nameOf)).toBe("Asks for 2,000 food");
    expect(askText(ask({ kind: "scout", targetId: "x" }), nameOf)).toBe("Asks for a scout of Varn");
    expect(askText(ask({ kind: "support", targetId: "x" }), nameOf)).toBe("Asks for support against Varn");
  });
});

describe("the fields each kind needs", () => {
  it("asks only for what the kind uses", () => {
    expect(orderFields("deposit")).toEqual(["what", "amount"]);
    expect(orderFields("build")).toEqual(["what"]);
    expect(orderFields("scout")).toEqual(["target"]);
    expect(orderFields("strike")).toEqual(["target", "when"]);
    expect(orderFields("support")).toEqual(["target", "when"]);
    expect(orderFields("posture")).toEqual(["what"]);
    expect(orderFields("note")).toEqual([]);
    expect(askFields("goods")).toEqual(["what", "amount"]);
    expect(askFields("scout")).toEqual(["target"]);
    expect(askFields("note")).toEqual([]);
  });
});

describe("who sees and answers an order", () => {
  const toBors = order({ id: "to-b", toId: "b" });
  const toAll = order({ id: "to-all" });

  it("shows a member the orders to them, to everyone, or given by them", () => {
    expect(orderConcerns(toBors, "b", false)).toBe(true);
    expect(orderConcerns(toBors, "c", false)).toBe(false);
    expect(orderConcerns(toAll, "c", false)).toBe(true);
    expect(orderConcerns(toBors, "a", false)).toBe(true);
    expect(orderConcerns(toBors, "c", true)).toBe(true);
  });

  it("lets only those addressed answer, and nobody once it has expired", () => {
    expect(mayAnswerOrder(toBors, "b", NOW)).toBe(true);
    expect(mayAnswerOrder(toBors, "c", NOW)).toBe(false);
    expect(mayAnswerOrder(toAll, "c", NOW)).toBe(true);
    expect(mayAnswerOrder(toAll, "a", NOW)).toBe(false);
    expect(mayAnswerOrder(order({ toId: "b", expiresAtTick: NOW }), "b", NOW)).toBe(false);
  });

  it("lists standing orders first, then those lapsed within a day, and drops older ones", () => {
    const lapsed = order({ id: "lapsed", expiresAtTick: NOW - 10 });
    const old = order({ id: "old", expiresAtTick: NOW - 200 });
    const shown = ordersToShow([lapsed, toBors, old, toAll], "c", false, NOW);
    expect(shown.map((o) => o.id)).toEqual(["to-all", "lapsed"]);
    expect(ordersToShow(undefined, "c", true, NOW)).toEqual([]);
  });

  it("keeps only requests that are neither closed nor lapsed", () => {
    const list = [ask({ id: "open" }), ask({ id: "closed", closed: true }), ask({ id: "late", expiresAtTick: NOW })];
    expect(openAsks(list, NOW).map((a) => a.id)).toEqual(["open"]);
    expect(openAsks(undefined, NOW)).toEqual([]);
  });
});

// What the form posts is a FormData: every value a string. These run the real
// commands with exactly those strings, so a field name or a value the server
// would not take fails here and not in a player's hands.
describe("the form's fields, through the real commands", () => {
  function clanOfThree() {
    const w = seedWorld();
    const run = (id: string, name: string, args: Record<string, unknown> = {}) =>
      applyOneCommand(w, id, name, args).result;
    const found = (id: string, name: string, extra: Record<string, unknown> = {}) => {
      expect(run(id, "createEmpire", { name, race: "human", accountId: `acct-${id}`, ...extra }).ok).toBe(true);
      w.players[id].gold = 10_000_000;
    };
    found("h1", "Human One");
    found("h2", "Human Two");
    for (const b of ["b1", "b2", "b3"]) found(b, `Bot ${b}`, { agent: true });
    expect(run("h1", "clanCreate", { name: "Humans" }).ok).toBe(true);
    const clanId = w.players.h1.clanId!;
    w.clans[clanId].buildings.hallLevel = 4;
    for (const id of ["b1", "b2"]) {
      expect(run("h1", "clanInvite", { targetId: id }).ok).toBe(true);
      expect(run(id, "clanAcceptInvite", { clanId }).ok).toBe(true);
    }
    return { w, run, clan: w.clans[clanId] };
  }

  it("gives a timed strike that is still standing at its hour", () => {
    const { w, run, clan } = clanOfThree();
    const tick = w.meta.tickNumber;
    const r = run("h1", "clanOrder", {
      toId: "b1",
      kind: "strike",
      targetId: "h2",
      atTick: String(hoursToTick(tick, "30")),
      forTicks: String(standTicksFor("30")),
      text: "Hit the walls first",
    });
    expect(r.ok).toBe(true);
    const o = clan.orders![0];
    expect(o).toMatchObject({ toId: "b1", kind: "strike", targetId: "h2", atTick: tick + 180, text: "Hit the walls first" });
    expect(o.expiresAtTick).toBeGreaterThan(o.atTick!);
    expect(orderText(o, (id) => w.players[id]?.name ?? "?", tick)).toBe("Strike Human Two, in 30h");
  });

  it("records an answer, a withdrawal, a request and its closing", () => {
    const { run, clan } = clanOfThree();
    const given = run("h1", "clanOrder", { toId: "all", kind: "deposit", what: "gold", amount: "500", text: "" });
    expect(run("b1", "clanOrderAnswer", { orderId: given.id, answer: "accepted" }).ok).toBe(true);
    expect(clan.orders![0].answers).toEqual({ b1: "accepted" });
    expect(run("b1", "clanOrderCancel", { orderId: given.id }).ok).toBe(false);
    expect(run("h1", "clanOrderCancel", { orderId: given.id }).ok).toBe(true);
    expect(clan.orders).toHaveLength(0);

    const asked = run("b1", "clanAsk", { kind: "goods", what: "food", amount: "2000" });
    expect(asked.ok).toBe(true);
    expect(run("h1", "clanAskAnswer", { askId: asked.id }).ok).toBe(true);
    expect(clan.asks![0]).toMatchObject({ answeredBy: ["h1"] });
    expect(clan.asks![0].closed).toBeFalsy();
    expect(run("b1", "clanAskAnswer", { askId: asked.id }).ok).toBe(true);
    expect(clan.asks![0].closed).toBe(true);
  });

  it("tells the inviter why a third AI ruler is refused", () => {
    const { run } = clanOfThree();
    const r = run("h1", "clanInvite", { targetId: "b3" });
    expect(r.ok).toBe(false);
    expect(r.message).toBe("A clan may hold at most 2 AI rulers.");
  });

  it("blocks and unblocks a ruler's letters", () => {
    const { w, run } = clanOfThree();
    expect(run("h1", "blockRuler", { targetId: "b1" }).ok).toBe(true);
    expect(w.players.h1.blockedIds).toEqual(["b1"]);
    expect(run("h1", "unblockRuler", { targetId: "b1" }).ok).toBe(true);
    expect(w.players.h1.blockedIds).toEqual([]);
  });
});
