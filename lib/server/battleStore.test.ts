import { describe, expect, it } from "vitest";
import { BATTLE_REPORT_DAYS, battleReportOnFile, loadBattle, pushBattle } from "./store";
import { seedWorld } from "./world";
import type { BattleReport } from "../engine";
import { battlesOf } from "../testing/logs";

/** A report with the two heavy limbs a real one carries. */
const report = (id: string): BattleReport =>
  ({
    id,
    tick: 100,
    attackerId: "a",
    attackerName: "A",
    defenderId: "d",
    defenderName: "D",
    mode: "raid",
    rounds: 1,
    victor: "attacker",
    attackerLosses: { footmen: 0, archers: 0, cavalry: 0, engineers: 0, mercenaries: 3, mercenariesDisbanded: 0 },
    defenderLosses: { footmen: 1, archers: 0, cavalry: 0, engineers: 0, mercenaries: 9, mercenariesDisbanded: 0 },
    regularsKilled: { attacker: 1, defender: 0 },
    civiliansDisplaced: 0,
    wallIntegrityDamage: 0,
    siegeGearLost: {},
    log: [
      { round: 1, phase: "archers", text: "The volleys go out across the open — 4 of theirs fall to arrows, 2 of ours." },
      { round: 1, phase: "aftermath", text: "The lines draw apart." },
    ],
    loot: { gold: 1_000, resources: { food: 0, wood: 0, stone: 0, ore: 0 } },
    staminaLoss: { attacker: 10, defender: 12 },
  }) as unknown as BattleReport;

describe("battle reports ride outside the world doc", () => {
  it("files a light entry for the lists and the full report for the report page", async () => {
    const world = seedWorld();
    const heavy = report("11111111-1111-1111-1111-111111111111");
    pushBattle(world, heavy);

    // The list entry has no prose and no muster roll — those two limbs are
    // why reports weigh kilobytes, and only the report page opens them.
    const filed = battlesOf(world)[0];
    expect(filed.id).toBe(heavy.id);
    expect(filed.log).toEqual([]);
    expect(filed.forces).toBeUndefined();
    // …but everything the chronicle and the ladder read is intact.
    expect(filed.victor).toBe("attacker");
    expect(filed.loot.gold).toBe(1_000);

    // The full report is filed by the same write, whole.
    const loaded = await loadBattle(world, heavy.id);
    expect(loaded?.log).toHaveLength(2);
  });

  it("what only the two commanders may see never rides in the list entry", () => {
    const world = seedWorld();
    const id = "33333333-3333-4333-8333-333333333333";
    pushBattle(world, { ...report(id), after: {} as never, steps: [] });
    expect(battlesOf(world)[0].after).toBeUndefined();
    expect(battlesOf(world)[0].steps).toBeUndefined();
  });

  it("refuses an id that could not have been ours", async () => {
    const world = seedWorld();
    const found = await loadBattle(world, "../../etc/passwd");
    expect(found).toBeUndefined();
  });
});

describe("a full report is kept for BATTLE_REPORT_DAYS", () => {
  it("can be opened up to BATTLE_REPORT_DAYS game days after the battle, and not after", async () => {
    const world = seedWorld();
    const id = "44444444-4444-4444-8444-444444444444";
    pushBattle(world, report(id));
    const fought = battlesOf(world)[0].tick;
    world.meta.tickNumber = fought + BATTLE_REPORT_DAYS * 144;
    expect(battleReportOnFile(world, fought)).toBe(true);
    expect(await loadBattle(world, id)).toBeDefined();
    world.meta.tickNumber += 1;
    expect(battleReportOnFile(world, fought)).toBe(false);
    expect(await loadBattle(world, id)).toBeUndefined();
  });
});
