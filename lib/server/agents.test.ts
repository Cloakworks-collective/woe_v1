import { describe, expect, it } from "vitest";
import { AGENT_REPLIES_KEPT } from "./agentRules";
import { TURNS_PER_DAY } from "../constants";
import { CATALOG } from "./catalog";
import { applyOneCommand } from "./pipeline";
import { buildBriefing } from "./briefing";
import { seedWorld } from "./world";
import type { World } from "./store";

function found(world: World, id: string, name: string, extra: Record<string, unknown> = {}) {
  const r = applyOneCommand(world, id, "createEmpire", { name, race: "human", accountId: `acct-${id}`, ...extra });
  expect(r.result.ok).toBe(true);
  world.players[id].gold = 10_000_000;
  return world.players[id];
}
const run = (world: World, id: string, name: string, args: Record<string, unknown> = {}) =>
  applyOneCommand(world, id, name, args).result;

describe("AI rulers and clans", () => {
  it("marks an agent and keeps a free agent from founding or petitioning", () => {
    const w = seedWorld();
    found(w, "h1", "Human One");
    found(w, "b1", "Bot One", { agent: true });
    expect(w.players.b1.isAgent).toBe(true);
    expect(run(w, "b1", "clanCreate", { name: "Bot Banner" }).ok).toBe(false);
    expect(run(w, "h1", "clanCreate", { name: "Humans" }).ok).toBe(true);
    const clanId = w.players.h1.clanId!;
    expect(run(w, "b1", "clanRequestJoin", { clanId }).ok).toBe(false);
  });

  it("lets a human clan hold two agents and no more, with no seat", () => {
    const w = seedWorld();
    found(w, "h1", "Human One");
    for (const b of ["b1", "b2", "b3"]) found(w, b, `Bot ${b}`, { agent: true });
    run(w, "h1", "clanCreate", { name: "Humans" });
    const clanId = w.players.h1.clanId!;
    w.clans[clanId].buildings.hallLevel = 4;
    for (const b of ["b1", "b2"]) {
      expect(run(w, "h1", "clanInvite", { targetId: b }).ok).toBe(true);
      expect(run(w, b, "clanAcceptInvite", { clanId }).ok).toBe(true);
    }
    expect(run(w, "h1", "clanInvite", { targetId: "b3" }).ok).toBe(false);
    expect(run(w, "h1", "clanSetRole", { targetId: "b1", role: "vice" }).ok).toBe(false);
    expect(run(w, "h1", "clanTransferLead", { targetId: "b1" }).ok).toBe(false);
  });

  it("keeps a sworn bot for its bot clan, and the bot clan closed to humans", () => {
    const w = seedWorld();
    found(w, "h1", "Human One");
    found(w, "h2", "Human Two");
    found(w, "s1", "Sworn One", { agent: true, spokenFor: "iron" });
    found(w, "s2", "Sworn Two", { agent: true, spokenFor: "iron" });
    found(w, "f1", "Free One", { agent: true });
    run(w, "h1", "clanCreate", { name: "Humans" });
    expect(run(w, "h1", "clanInvite", { targetId: "s2" }).ok).toBe(false);
    expect(run(w, "s1", "clanCreate", { name: "Iron Legion" }).ok).toBe(true);
    const bot = w.clans[w.players.s1.clanId!];
    expect(bot.botClan).toBe(true);
    expect(run(w, "s1", "clanInvite", { targetId: "h2" }).ok).toBe(false);
    expect(run(w, "s1", "clanInvite", { targetId: "f1" }).ok).toBe(false);
    expect(run(w, "h2", "clanRequestJoin", { clanId: bot.id }).ok).toBe(false);
    expect(run(w, "s1", "clanInvite", { targetId: "s2" }).ok).toBe(true);
    expect(run(w, "s2", "clanAcceptInvite", { clanId: bot.id }).ok).toBe(true);
    expect(run(w, "s1", "clanSetRole", { targetId: "s2", role: "vice" }).ok).toBe(true);
  });

  it("carries orders, asks and invitations in the briefing", async () => {
    const w = seedWorld();
    found(w, "h1", "Human One");
    found(w, "b1", "Bot One", { agent: true });
    run(w, "h1", "clanCreate", { name: "Humans" });
    const clanId = w.players.h1.clanId!;
    run(w, "h1", "clanInvite", { targetId: "b1" });
    expect((await buildBriefing(w, w.players.b1)).invitations[0].clanId).toBe(clanId);
    run(w, "b1", "clanAcceptInvite", { clanId });
    const order = run(w, "h1", "clanOrder", { kind: "deposit", what: "gold", amount: 500, toId: "b1" });
    expect(order.ok).toBe(true);
    const brief = (await buildBriefing(w, w.players.b1));
    expect(brief.clan?.orders[0]).toMatchObject({ kind: "deposit", what: "gold", amount: 500, mine: true });
    expect(run(w, "b1", "clanOrderAnswer", { orderId: order.id, answer: "done" }).ok).toBe(true);
    expect(run(w, "b1", "clanAsk", { kind: "goods", what: "food", amount: 100 }).ok).toBe(true);
    expect((await buildBriefing(w, w.players.h1)).clan?.asks).toHaveLength(1);
    expect(run(w, "b1", "clanOrder", { kind: "note", text: "no" }).ok).toBe(false);
  });

  it("replays an agent's command by its idempotency key", () => {
    const w = seedWorld();
    found(w, "b1", "Bot One", { agent: true });
    const before = w.players.b1.gold;
    const a = run(w, "b1", "bank", { amount: 100, __idem: "k1" });
    const b = run(w, "b1", "bank", { amount: 100, __idem: "k1" });
    expect(a.ok).toBe(true);
    expect(b.replayed).toBe(true);
    expect(b.ok).toBe(true);
    expect(before - w.players.b1.gold).toBe(100);
    // Only the key and the outcome are kept, and only the last few.
    expect(w.players.b1.agentReplies).toEqual([{ key: "k1", ok: true }]);
    for (let i = 0; i < 30; i++) run(w, "b1", "bank", { amount: 1, __idem: `x${i}` });
    expect(w.players.b1.agentReplies!.length).toBe(AGENT_REPLIES_KEPT);
  });

  it("limits letters to an AI ruler and honours a block", async () => {
    const w = seedWorld();
    found(w, "h1", "Human One");
    found(w, "b1", "Bot One", { agent: true });
    const write = (body: string) => run(w, "h1", "chat", { channel: "dm:b1", body }).ok;
    // One at a time: the second waits for the answer.
    expect(write("hello")).toBe(true);
    expect(write("hello again")).toBe(false);
    expect(run(w, "b1", "chat", { channel: "dm:h1", body: "well met" }).ok).toBe(true);
    expect(write("a second letter")).toBe(true);
    expect(run(w, "b1", "chat", { channel: "dm:h1", body: "noted" }).ok).toBe(true);
    // Two a day, answered or not.
    expect(write("a third")).toBe(false);
    // A day later both limits have lapsed, even unanswered.
    w.meta.tickNumber += TURNS_PER_DAY;
    expect(write("next day")).toBe(true);
    expect(write("still waiting")).toBe(false);
    w.meta.tickNumber += TURNS_PER_DAY;
    expect(write("a day of silence")).toBe(true);
    expect(run(w, "h1", "blockRuler", { targetId: "b1" }).ok).toBe(true);
    expect(run(w, "b1", "chat", { channel: "dm:h1", body: "hi" }).ok).toBe(false);
    const letters = (await buildBriefing(w, w.players.b1)).letters;
    expect(letters[0].withId).toBe("h1");
    expect(letters[0].lastFromMe).toBe(false);
  });

  it("lists only commands the pipeline knows", () => {
    const w = seedWorld();
    found(w, "h1", "Human One");
    for (const c of CATALOG) {
      const r = run(w, "h1", c.name, {});
      expect(r.message ?? "", c.name).not.toMatch(/Unknown command/);
    }
  });
});

describe("founding an AI ruler", () => {
  it("is refused between ages, before any account is made", async () => {
    const { foundAgent } = await import("./agents");
    const { betweenAges } = await import("./world");
    const op = { id: "op-x", label: "x", botCap: 1, createdAt: "" };
    const r = await foundAgent(op, betweenAges(), { name: "Early Bot", race: "human" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.status).toBe(409);
  });
});
