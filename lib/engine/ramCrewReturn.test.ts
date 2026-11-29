import { describe, expect, it } from "vitest";
import { RAM_CREW } from "../constants";
import { resolveBattle } from "./index";
import { newEmpire } from "./newEmpire";
import { seededRng } from "./rng";
import { fullGearIntegrity } from "./types";

/**
 * A rank that is ENTIRELY on the beams must still exist when the wall breaks.
 *
 * buildSide used to skip any group with nobody left in the line, so when the
 * ram crew took a whole rank there was no group for returnRamCrew to put them
 * back into — and applyLosses, told the crew had rejoined, did not add them
 * either. The men were not killed; they were dropped.
 */
describe("ram crews rejoining at a breach", () => {
  it("does not lose a rank that was wholly committed to the rams", () => {
    const rams = 10;
    const crew = rams * RAM_CREW.TROOPS_PER_RAM;

    const a = newEmpire({ id: "a", name: "a", race: "human", isBot: true });
    a.buildings = { ...a.buildings, muster_hall: 900, hearthstead: 700, war_foundry: 10 };
    a.army.footmen = { light: 0, medium: 0, heavy: 600 };
    // Exactly one crew's worth of hired medium footmen: the whole rank pushes.
    a.army.mercenaries.footmen = { light: 0, medium: crew, heavy: 40 };
    a.army.siegeGear = { ropes: 0, ladders: 0, siege_towers: 0, rams, ballistae: 0, trebuchets: 0 };
    a.army.siegeGearIntegrity = fullGearIntegrity();
    a.army.siegeEngineers = 400;
    a.army.stamina = 100;

    const d = newEmpire({ id: "d", name: "d", race: "human", isBot: true });
    d.buildings = { ...d.buildings, muster_hall: 900, hearthstead: 700, walls: 1 };
    d.wallIntegrity = 0.52; // one push from the breach
    d.army.footmen = { light: 0, medium: 0, heavy: 700 }; // too many to yield
    d.army.stamina = 100;

    const out = resolveBattle(a, d, "siege", { rng: seededRng(7), battleId: "t", tick: 1 });

    // The scenario only means something if the wall actually broke.
    expect(out.defender.wallIntegrity).toBeLessThanOrEqual(0.5);
    // Some die in the assault; the rank must not be wiped by bookkeeping.
    expect(out.attacker.army.mercenaries.footmen.medium).toBeGreaterThan(crew / 2);
  });
});
