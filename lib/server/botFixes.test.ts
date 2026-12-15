// The small fixes found while building the AI rulers.

import { describe, expect, it } from "vitest";
import { newEmpire, newClan } from "../engine";
import { invitePlayer, memberCap } from "../engine/clanOps";
import { restTroops } from "../engine/commands";
import { pruneClanOrders, seedWorld } from "./world";
import { TURNS_PER_DAY } from "../constants";

describe("rest pays like every other purchase", () => {
  it("takes food from the granary when the loose pile is short", () => {
    const p = newEmpire({ id: "a", name: "A", race: "human", joinedAtTick: 0 });
    p.army.stamina = 50;
    p.resources.food = 0;
    p.bankedResources = { food: 100_000, wood: 0, stone: 0, ore: 0 };
    const r = restTroops(p, 10);
    expect(r.player.army.stamina).toBe(60);
    expect(r.player.bankedResources!.food).toBeLessThan(100_000);
  });
});

describe("clan invitations count against the Hall", () => {
  it("refuses an invitation once members plus invitations fill the Hall", () => {
    const leader = newEmpire({ id: "lead", name: "Lead", race: "human", joinedAtTick: 0 });
    let clan = newClan("c", "Banner", leader);
    const cap = memberCap(clan);
    let i = 0;
    for (; clan.members.length + (clan.invites ?? []).length < cap; i++) {
      clan = invitePlayer(clan, "lead", newEmpire({ id: `p${i}`, name: `P${i}`, race: "human", joinedAtTick: 0 }), 0);
    }
    expect(() => invitePlayer(clan, "lead", newEmpire({ id: "late", name: "Late", race: "human", joinedAtTick: 0 }), 0)).toThrow(/room/);
  });
});

describe("expired clan orders are swept", () => {
  it("drops orders and asks a day after they lapse, keeps the rest", () => {
    const world = seedWorld();
    const leader = newEmpire({ id: "lead", name: "Lead", race: "human", joinedAtTick: 0 });
    const clan = newClan("c", "Banner", leader);
    const tick = 1000;
    clan.orders = [
      { expiresAtTick: tick + 10 },
      { expiresAtTick: tick - 5 },
      { expiresAtTick: tick - TURNS_PER_DAY - 1 },
    ] as never;
    clan.asks = [{ expiresAtTick: tick - TURNS_PER_DAY - 1 }] as never;
    world.clans.c = clan;
    pruneClanOrders(world, tick);
    expect((clan.orders as { expiresAtTick: number }[]).map((o) => o.expiresAtTick)).toEqual([tick + 10, tick - 5]);
    expect(clan.asks).toEqual([]);
  });
});
