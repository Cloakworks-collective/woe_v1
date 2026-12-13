// A battle is filed once. Lists read it light, and both sides' notices are
// read off it rather than filed beside it.

import { describe, expect, it } from "vitest";
import { applyOneCommand } from "./pipeline";
import { seedWorld } from "./world";
import { mergeInbox, type World } from "./store";
import { foundCast } from "../testing/players";
import { battlesOf, inboxOf } from "../testing/logs";
import { TURNS_PER_DAY } from "../constants";
import type { LogRow } from "./logs";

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

describe("battle logs", () => {
  it("an attack files one row, and no notices", () => {
    const world = ready();
    world.outbox = [];
    const r = applyOneCommand(world, "karakdun", "attack", { targetId: "stonewatch", mode: "raid" }).result;
    expect(r.ok, r.message).toBe(true);
    const kinds = world.outbox!.map((row) => row.kind);
    expect(kinds.filter((k) => k.startsWith("battle"))).toEqual(["battle_full"]);
    expect(kinds).not.toContain("inbox");
  });

  it("lists read it light: no prose, no muster rolls, nothing commanders-only", () => {
    const world = ready();
    applyOneCommand(world, "karakdun", "attack", { targetId: "stonewatch", mode: "raid" });
    const [b] = battlesOf(world, "stonewatch");
    expect(b.attackerId).toBe("karakdun");
    expect(b.log).toEqual([]);
    expect(b.forces).toBeUndefined();
    expect(b.after).toBeUndefined();
    expect(b.steps).toBeUndefined();
  });

  it("each side reads its own notice off the battle", () => {
    const world = ready();
    const r = applyOneCommand(world, "karakdun", "attack", { targetId: "stonewatch", mode: "raid" }).result;
    const [mine] = inboxOf(world, "karakdun");
    const [theirs] = inboxOf(world, "stonewatch");
    expect(mine.event).toMatchObject({ type: "battleResult", battleId: r.battleId, mode: "raid", targetName: world.players.stonewatch.name });
    expect(theirs.event).toMatchObject({ type: "attacked", battleId: r.battleId, byId: "karakdun", byName: world.players.karakdun.name });
    expect(mine.at).toBeTruthy();
  });

  it("a notice filed the old way is not shown twice", () => {
    const report = { id: "b1", attackerId: "a", attackerName: "A", defenderId: "d", defenderName: "D", mode: "raid", victor: "attacker" };
    const battle: LogRow = { id: "battle_full:b1", kind: "battle_full", keys: ["a", "d"], tick: 5, n: 10, at: "t", doc: report };
    const old: LogRow = { id: "inbox:n11", kind: "inbox", keys: ["d"], tick: 5, n: 11, at: "t", doc: { tick: 5, event: { type: "attacked", byId: "a", byName: "A", mode: "raid", battleId: "b1" } } };
    const other: LogRow = { id: "inbox:n12", kind: "inbox", keys: ["d"], tick: 6, n: 12, at: "t", doc: { tick: 6, event: { type: "crownClock" } } };
    const items = mergeInbox("d", [other, old], [battle]);
    expect(items.map((i) => i.event.type)).toEqual(["crownClock", "attacked"]);
  });
});
