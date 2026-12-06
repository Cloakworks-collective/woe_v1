// The Royal Charter end to end: commands through the pipeline (as a client
// would send them), the world tick that runs the Steward, and an age's rules.
// The engine tests (steward.test.ts, tick.test.ts) cover each piece alone.

import fs from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_RULES, applyRules, resetRules } from "../constants/rules";
import { foundPlayer } from "../testing/players";
import { applyOneCommand } from "./pipeline";
import type { World } from "./store";
import { runOneTick, seedWorld } from "./world";

const tmp = `/tmp/woe-charter-test-${process.pid}`;

beforeEach(() => {
  vi.resetModules();
  fs.rmSync(tmp, { recursive: true, force: true });
  vi.spyOn(process, "cwd").mockReturnValue(tmp);
});

afterEach(() => {
  resetRules();
  vi.restoreAllMocks();
});

function world(premium: boolean): World {
  const w = seedWorld();
  w.players = {};
  w.clans = {};
  const p = foundPlayer(w, "K", "Kingsreach");
  p.accountId = "acc-k";
  p.premium = premium;
  p.gold = 10_000_000;
  for (const r of ["food", "wood", "stone", "ore"] as const) p.resources[r] = 5_000_000;
  p.buildings.collegium = Math.max(1, p.buildings.collegium ?? 0);
  return w;
}

const run = (w: World, name: string, args: Record<string, unknown> = {}) =>
  applyOneCommand(w, "K", name, args).result;

describe("the Royal Charter, through the pipeline and the world tick", () => {
  it("refuses every Steward command to an empire without it", () => {
    const w = world(false);
    for (const [cmd, args] of [
      ["queueBuild", { id: "grange" }],
      ["queueResearch", { field: "masonry" }],
      ["orderAdd", { whenKind: "gold", whenAmount: 1, thenKind: "setTax", thenRate: 0.3 }],
    ] as const) {
      const r = run(w, cmd, args);
      expect(r.ok, cmd).toBe(false);
      expect(r.message, cmd).toMatch(/Royal Charter/);
    }
  });

  it("build queue: queued buildings are raised by the tick, in order", () => {
    const w = world(true);
    const before = w.players.K.buildings.grange ?? 0;
    expect(run(w, "queueBuild", { id: "grange" }).ok).toBe(true);
    expect(run(w, "queueBuild", { id: "grange" }).ok).toBe(true);
    runOneTick(w);
    runOneTick(w);
    expect(w.players.K.buildings.grange).toBe(before + 2);
    expect(w.players.K.buildQueue ?? []).toEqual([]);
  });

  it("research queue: the Steward directs the scholars", () => {
    const w = world(true);
    expect(run(w, "queueResearch", { field: "masonry" }).ok).toBe(true);
    runOneTick(w);
    expect(w.players.K.research.activeField).toBe("masonry");
  });

  it("standing order: 'once gold ≥ X, set tax' fires on the tick", () => {
    const w = world(true);
    const r = run(w, "orderAdd", { whenKind: "gold", whenAmount: 1, thenKind: "setTax", thenRate: 0.31 });
    expect(r.ok, r.message).toBe(true);
    expect(w.players.K.standingOrders?.length).toBe(1);
    runOneTick(w);
    expect(w.players.K.taxRate).toBeCloseTo(0.31);
    expect(w.players.K.standingOrders ?? []).toEqual([]);
  });

  it("auto-banking: loose goods move into the stores each tick", () => {
    const w = world(true);
    w.players.K.bankedResources = { food: 0, wood: 0, stone: 0, ore: 0 };
    runOneTick(w);
    expect(w.players.K.bankedResources!.wood).toBeGreaterThan(0);
  });

  it("free empires are not auto-banked", () => {
    const w = world(false);
    w.players.K.bankedResources = { food: 0, wood: 0, stone: 0, ore: 0 };
    runOneTick(w);
    expect(w.players.K.bankedResources!.wood).toBe(0);
  });

  it("an age's rules set the queue caps", () => {
    applyRules({ ...DEFAULT_RULES, WORK_QUEUE_CAP: 1, STEWARD_QUEUE_CAP: 1 }, "charter-caps");
    const w = world(true);
    expect(run(w, "queueBuild", { id: "grange" }).ok).toBe(true);
    expect(run(w, "queueBuild", { id: "sawyers_mill" }).ok).toBe(false);
    expect(run(w, "orderAdd", { whenKind: "gold", whenAmount: 1, thenKind: "setTax", thenRate: 0.3 }).ok).toBe(true);
    expect(run(w, "orderAdd", { whenKind: "gold", whenAmount: 2, thenKind: "setTax", thenRate: 0.3 }).ok).toBe(false);
  });
});
