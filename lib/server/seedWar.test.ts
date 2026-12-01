// The war-seeder's load-bearing assumption, pinned.
//
// `adminSeedWar` fills a world by pushing orders through `applyOneCommand` —
// the same path a player's click takes — rather than by writing battle reports
// and covert records by hand. That is deliberate: seeded data made by faking
// the outputs teaches you nothing about the outputs. But it means the seeder is
// only as good as its PREPARATION: every gate that would refuse a real player
// refuses the seeder too, so if it forgets to lift a shield, open the era, or
// grant spy turns, the script runs to completion and quietly produces nothing.
//
// These cases are the guard against exactly that silent-nothing failure.

import { describe, expect, it } from "vitest";
import { applyOneCommand } from "./pipeline";
import { ERA_PEACE_TICKS, seedWorld } from "./world";
import type { World } from "./store";

/** The same preparation `adminSeedWar` does, in miniature. */
function readyWorld(): World {
  const world = seedWorld();
  world.meta.eraStartedAtTick = world.meta.tickNumber - ERA_PEACE_TICKS - 1;
  for (const p of Object.values(world.players)) {
    p.shieldUntilTick = 0;
    p.onVacation = false;
    p.turnsAvailable = 400;
    p.spyTurnsAvailable = 200;
    p.army.stamina = 100;
    // Enough spies for a party at full strength against a 60-scout watch.
    p.army.spies = Math.max(p.army.spies, 200);
    p.army.scouts = Math.max(p.army.scouts, 60);
    p.buildings.shadow_guild = 10;
    p.buildings.rangers_lodge = 10;
  }
  return world;
}

const A = "bot-karakdun";
const B = "bot-eldervale";

describe("the war seeder's preparation", () => {
  it("an attack lands and is recorded as a battle", () => {
    const world = readyWorld();
    const r = applyOneCommand(world, A, "attack", { targetId: B, mode: "raid" });
    expect(r.result.ok, r.result.message).toBe(true);
    expect(world.battles.length).toBe(1);
    expect(world.battles[0].mode).toBe("raid");
  });

  it("every attack mode the seeder uses is accepted", () => {
    const world = readyWorld();
    for (const mode of ["raid", "siege", "bombard"] as const) {
      const r = applyOneCommand(world, A, "attack", { targetId: B, mode });
      expect(r.result.ok, `${mode}: ${r.result.message}`).toBe(true);
    }
    // Revenge needs a window, which the three blows above have now opened.
    const rev = applyOneCommand(world, B, "attack", { targetId: A, mode: "revenge" });
    expect(rev.result.ok, rev.result.message).toBe(true);
    expect(world.battles.map((b) => b.mode).sort()).toEqual(
      ["bombard", "raid", "revenge", "siege"].sort(),
    );
  });

  it("covert ops land and are FILED to the attacker's log", () => {
    const world = readyWorld();
    const r = applyOneCommand(world, A, "covert", {
      targetId: B,
      op: "survey_gold",
      agents: 8,
      turns: 8,
    });
    expect(r.result.ok, r.result.message).toBe(true);
    const log = world.players[A].covertLog ?? [];
    expect(log).toHaveLength(1);
    expect(log[0].opId).toBe("survey_gold");
    expect(log[0].targetName).toBe(world.players[B].name);
    expect(log[0].detail.length).toBeGreaterThan(0);
  });

  it("both arms file, newest first", () => {
    const world = readyWorld();
    applyOneCommand(world, A, "covert", { targetId: B, op: "survey_gold", agents: 8, turns: 8 });
    applyOneCommand(world, A, "covert", { targetId: B, op: "torch_stores", agents: 60, turns: 30 });
    const log = world.players[A].covertLog ?? [];
    expect(log).toHaveLength(2);
    expect(log[0].arm).toBe("spy"); // newest first
    expect(log[1].arm).toBe("scout");
    expect(log.every((r) => r.side === "sent")).toBe(true);
  });

  it("a spy mission files a second report, on the realm that suffered it", () => {
    const world = readyWorld();
    world.players[B].resources.food = 500_000;
    applyOneCommand(world, A, "covert", { targetId: B, op: "torch_stores", agents: 60, turns: 30 });
    const [mine] = world.players[A].covertLog ?? [];
    const [theirs] = world.players[B].covertLog ?? [];
    expect(theirs.side).toBe("suffered");
    expect(theirs.opId).toBe("torch_stores");
    expect(theirs.sent).toBe(0); // never how many came
    expect(theirs.id).not.toBe(mine.id);
    // The sender is named there only if a spy was caught.
    expect(theirs.targetName).toBe(mine.exposed ? world.players[A].name : "");
    expect(theirs.resourcesDestroyed).toBe(mine.resourcesDestroyed);
    // A scouting mission tells the target nothing at all.
    applyOneCommand(world, A, "covert", { targetId: B, op: "survey_gold", agents: 8, turns: 8 });
    expect(world.players[B].covertLog).toHaveLength(1);
  });

  it("a refusal files a report for the sender only", () => {
    const world = readyWorld();
    const r = applyOneCommand(world, A, "covert", { targetId: B, op: "torch_stores", agents: 60, turns: 4 });
    expect(r.result.ok).toBe(true);
    expect(r.result.message).toMatch(/\b30 turns\b/);
    expect(world.players[A].covertLog![0].outcome).toBe("refused");
    expect(world.players[B].covertLog ?? []).toHaveLength(0);
  });

  it("the era peace WOULD refuse everything — which is why the seeder opens it", () => {
    const world = readyWorld();
    world.meta.eraStartedAtTick = world.meta.tickNumber; // slam the peace shut
    const atk = applyOneCommand(world, A, "attack", { targetId: B, mode: "raid" });
    const spy = applyOneCommand(world, A, "covert", { targetId: B, op: "survey_gold", agents: 8, turns: 8 });
    expect(atk.result.ok).toBe(false);
    expect(spy.result.ok).toBe(false);
    expect(world.battles).toHaveLength(0);
    expect(world.players[A].covertLog ?? []).toHaveLength(0);
  });
});

describe("the covert command carries a turn offer", () => {
  it("passes extra turns through, and takes no more than three times the least", () => {
    const world = readyWorld();
    const before = world.players[A].spyTurnsAvailable;
    applyOneCommand(world, A, "covert", {
      targetId: B, op: "torch_stores", agents: 60, turns: 200,
    });
    // 60 spies on a level 1 mission want 30 turns; patience stops at 90.
    expect(before - world.players[A].spyTurnsAvailable).toBe(90);
  });

  it("refuses garbage in the turns field rather than corrupting the ledger", () => {
    const world = readyWorld();
    const before = world.players[A].spyTurnsAvailable;
    // NaN used to sail through Math.max and every comparison, leaving
    // spyTurnsAvailable = NaN in the stored world — after which every covert
    // op failed forever. The worst kind of bug: permanent, silent, from a
    // text box.
    const { result } = applyOneCommand(world, A, "covert", {
      targetId: B, op: "torch_stores", agents: 60, turns: "abc",
    });
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/number/i);
    expect(world.players[A].spyTurnsAvailable).toBe(before);
    expect(Number.isFinite(world.players[A].spyTurnsAvailable)).toBe(true);
  });

  it("and must be named: the ruler says how long they may take", () => {
    const world = readyWorld();
    const before = world.players[A].spyTurnsAvailable;
    for (const op of ["torch_stores", "survey_gold"]) {
      const { result } = applyOneCommand(world, A, "covert", { targetId: B, op, agents: 60 });
      expect(result.ok, op).toBe(false);
      expect(result.message, op).toMatch(/how many spy turns/i);
    }
    expect(world.players[A].spyTurnsAvailable).toBe(before);
  });
});
