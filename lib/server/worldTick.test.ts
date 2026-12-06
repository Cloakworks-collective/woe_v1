// What the world's clock must do, pinned so a refactor cannot quietly drop it.
// (One did: the daily reset and the price history went missing from
// runOneTick and no test noticed.)

import { describe, expect, it } from "vitest";
import { TICKS_PER_HOUR, TURNS_PER_DAY } from "../constants";
import { runOneTick, seedWorld } from "./world";
import { foundCast } from "../testing/players";

describe("the world tick", () => {
  it("pays settlers at dawn, once a day, on the global clock for a ruler who never moved theirs", () => {
    const world = foundCast(seedWorld());
    const p = Object.values(world.players)[0];
    p.buildings.hearthstead = 200; // beds to spare
    p.starving = false;
    p.resources.food = 5_000_000;
    p.nextRecruitAtTick = undefined;
    world.meta.tickNumber -= world.meta.tickNumber % TURNS_PER_DAY; // stand on a dawn

    const idle = () => world.players[p.id].idlePeasants;
    const before = idle();
    for (let i = 0; i < TURNS_PER_DAY - 1; i++) runOneTick(world);
    expect(idle()).toBe(before); // not yet
    runOneTick(world);
    expect(idle()).toBeGreaterThan(before);
    expect(world.players[p.id].lastRecruitAtTick).toBe(world.meta.tickNumber);
    expect(world.players[p.id].nextRecruitAtTick).toBe(world.meta.tickNumber + TURNS_PER_DAY);

    // And not again until a full day has passed.
    const after = idle();
    for (let i = 0; i < TURNS_PER_DAY - 1; i++) runOneTick(world);
    expect(idle()).toBe(after);
    runOneTick(world);
    expect(idle()).toBeGreaterThan(after);
  });

  it("records a market price for every good each hour", () => {
    const world = foundCast(seedWorld());
    world.priceHistory = undefined;
    world.meta.tickNumber -= world.meta.tickNumber % TICKS_PER_HOUR;
    for (let i = 0; i < TICKS_PER_HOUR * 3; i++) runOneTick(world);
    for (const r of ["food", "wood", "stone", "ore"] as const) {
      expect(world.priceHistory![r]).toHaveLength(3);
    }
  });
});
