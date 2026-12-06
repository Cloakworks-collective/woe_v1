import { describe, expect, it } from "vitest";
import { ARMY_FLOORS, WONDER_CLOCK_MIN_HEALTH, WONDER_MAX_LEVEL } from "../constants";
import { newClan, newEmpire, victoryHeadcount } from "../engine";
import { seedWorld, updateCrown } from "./world";
import type { World } from "./store";

// The clan clock has TWO gates. The population floor (everyone of its own,
// hired hands left out) proves the banner holds a realm; the Wonder proves it
// can build — the most expensive thing in the game, gated behind Clan Storage
// 10, so it cannot be rushed in an afternoon.
function worldWithClan(people: number, wonderLevel: number): World {
  const w = seedWorld();
  const leader = newEmpire({ id: "L", name: "Leader", race: "human" });
  leader.army.footmen = { light: 0, medium: 0, heavy: 0 };
  leader.idlePeasants = 0;
  leader.idlePeasants = Math.max(0, people - victoryHeadcount(leader));
  const clan = newClan("c1", "The Banner", leader);
  clan.buildings.wonderLevel = wonderLevel;
  leader.clanId = clan.id;
  leader.everJoinedClan = true;
  w.players = { L: leader };
  w.clans = { c1: clan };
  return w;
}

const accruing = (w: World) => {
  updateCrown(w, 0);
  updateCrown(w, 1_000);
  return w.meta.clanAccruing?.id ?? null;
};

describe("the clan victory clock", () => {
  it("does not start without a completed Wonder, however large the army", () => {
    for (const lvl of [0, 1, 2]) {
      const w = worldWithClan(ARMY_FLOORS.CLAN + 5_000, lvl);
      expect(accruing(w), `wonder ${lvl}`).toBeNull();
    }
  });

  it("starts once the Wonder is finished and the army floor is met", () => {
    const w = worldWithClan(ARMY_FLOORS.CLAN + 100, WONDER_MAX_LEVEL);
    expect(accruing(w)).toBe("c1");
  });

  it("stops when the Wonder is cracked below 70%, and resumes when it is mended", () => {
    const w = worldWithClan(ARMY_FLOORS.CLAN + 100, WONDER_MAX_LEVEL);
    expect(accruing(w)).toBe("c1");
    w.clans.c1.buildings.integrity.wonder = WONDER_CLOCK_MIN_HEALTH - 0.05;
    updateCrown(w, 2_000);
    expect(w.meta.clanAccruing?.id ?? null).toBeNull();
    // What was earned up to that moment is kept: the clock pauses, it does
    // not reset.
    expect(w.meta.clanClocksMs.c1).toBe(2_000);
    updateCrown(w, 9_000);
    expect(w.meta.clanClocksMs.c1).toBe(2_000); // nothing earned while cracked
    w.clans.c1.buildings.integrity.wonder = WONDER_CLOCK_MIN_HEALTH;
    updateCrown(w, 10_000);
    expect(w.meta.clanAccruing?.id).toBe("c1");
    expect(w.meta.clanClocksMs.c1).toBe(2_000);
  });

  it("still needs the people — a Wonder alone is not enough", () => {
    const w = worldWithClan(ARMY_FLOORS.CLAN - 1, WONDER_MAX_LEVEL);
    expect(accruing(w)).toBeNull();
  });

  it("counts every one of its own, but not hired hands", () => {
    const w = worldWithClan(ARMY_FLOORS.CLAN - 100, WONDER_MAX_LEVEL);
    w.players.L.army.mercenaries.footmen = { light: 5_000, medium: 0, heavy: 0 }; // sellswords: not its people
    expect(accruing(w)).toBeNull();
    w.players.L.army.spies += 50; // its own spies and scouts count
    w.players.L.army.scouts += 50;
    expect(accruing(w)).toBe("c1");
  });
});
