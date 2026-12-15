// A replayed command must roll exactly what it rolled the first time: the
// world service replays its log after a crash, and the battle report filed on
// the first run must match the world the replay rebuilds.

import { describe, expect, it } from "vitest";
import { applyOneCommand } from "./pipeline";
import { seedWorld } from "./world";
import { cloneWorld, type World } from "./store";
import { foundCast } from "../testing/players";
import { TURNS_PER_DAY } from "../constants";
import { cmdUuid, deterministic } from "./determinism";

function ready(): World {
  const world = foundCast(seedWorld());
  world.meta.eraStartedAtTick = world.meta.tickNumber - 35 * TURNS_PER_DAY;
  for (const p of Object.values(world.players)) {
    p.shieldUntilTick = 0;
    p.onVacation = false;
    p.turnsAvailable = 400;
    p.army.stamina = 100;
  }
  return world;
}

const attack = (w: World, seed: number, at: number) =>
  deterministic(seed, at, () => applyOneCommand(w, "karakdun", "attack", { targetId: "stonewatch", mode: "raid" }).result);

describe("deterministic replay", () => {
  it("the same seed and clock give the same battle, report id and world", () => {
    const base = ready();
    const a = cloneWorld(base);
    const b = cloneWorld(base);
    const at = Date.now();
    const ra = attack(a, 12345, at);
    const rb = attack(b, 12345, at);
    expect(ra.ok, ra.message).toBe(true);
    expect(rb.battleId).toBe(ra.battleId);
    expect(JSON.stringify(b.players)).toBe(JSON.stringify(a.players));
    expect(JSON.stringify(b.outbox)).toBe(JSON.stringify(a.outbox));
  });

  it("a different seed rolls a different battle id", () => {
    const at = Date.now();
    const ra = attack(ready(), 1, at);
    const rb = attack(ready(), 2, at);
    expect(rb.battleId).not.toBe(ra.battleId);
  });

  it("puts the real clock and randomness back afterwards", () => {
    const realRandom = Math.random;
    const RealDate = Date;
    deterministic(7, 1000, () => {
      expect(Date.now()).toBe(1000);
      expect(new Date().getTime()).toBe(1000);
      expect(new Date(5).getTime()).toBe(5);
    });
    expect(Math.random).toBe(realRandom);
    expect(Date).toBe(RealDate);
    expect(Date.now()).toBeGreaterThan(1000);
  });

  it("cmdUuid is a valid v4 uuid, seeded inside and random outside", () => {
    const one = deterministic(9, 0, () => cmdUuid());
    const two = deterministic(9, 0, () => cmdUuid());
    expect(one).toBe(two);
    expect(one).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(cmdUuid()).not.toBe(cmdUuid());
  });
});
