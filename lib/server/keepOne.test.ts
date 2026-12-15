// The keep-one choice: a guest who signs in to an account that already rules
// an empire this age keeps one of the two.

import { describe, expect, it } from "vitest";
import { applyOneCommand } from "./pipeline";
import { seedWorld } from "./world";
import { foundPlayer } from "../testing/players";

function twoRealms() {
  const world = seedWorld();
  const own = foundPlayer(world, "own", "Oldhold");
  own.accountId = "acct-real";
  const guest = foundPlayer(world, "guest", "Newhold");
  guest.accountId = "acct-guest";
  guest.guest = true;
  return world;
}

describe("keep-one choice", () => {
  it("dismissGuest removes the guest kingdom and queues its sign-in for the sweep", () => {
    const world = twoRealms();
    const r = applyOneCommand(world, "guest", "dismissGuest", {}).result;
    expect(r.ok, r.message).toBe(true);
    expect(world.players.guest).toBeUndefined();
    expect(world.meta.expiredGuestAccounts).toContain("acct-guest");
    expect(world.players.own.accountId).toBe("acct-real");
  });

  it("dismissGuest refuses a saved empire", () => {
    const world = twoRealms();
    expect(applyOneCommand(world, "own", "dismissGuest", {}).result.ok).toBe(false);
    expect(world.players.own).toBeDefined();
  });

  it("abdicate leaves the old empire unmanned, then the guest kingdom can be claimed", () => {
    const world = twoRealms();
    expect(applyOneCommand(world, "guest", "claimEmpire", { accountId: "acct-real" }).result.ok).toBe(false);
    expect(applyOneCommand(world, "own", "abdicate", {}).result.ok).toBe(true);
    expect(world.players.own.accountId).toBeUndefined();
    expect(world.players.own.abdicated).toBe(true);
    const r = applyOneCommand(world, "guest", "claimEmpire", { accountId: "acct-real" }).result;
    expect(r.ok, r.message).toBe(true);
    expect(world.players.guest.accountId).toBe("acct-real");
    expect(world.players.guest.guest).toBe(false);
  });
});
