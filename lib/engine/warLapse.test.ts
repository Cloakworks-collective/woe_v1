import { describe, expect, it } from "vitest";
import { TICKS_PER_HOUR, WAR } from "../constants";
import { declareWar, lapseStaleWar, recordWarKills } from "./clanPolitics";
import { newClan } from "./clanOps";
import { newEmpire } from "./newEmpire";
import type { Clan } from "./types";

const STALE = WAR.STALE_HOURS * TICKS_PER_HOUR;

function pair(): { a: Clan; b: Clan } {
  const a = newClan("a", "Iron Pact", newEmpire({ id: "la", name: "la", race: "human" }));
  const b = newClan("b", "Ash Banner", newEmpire({ id: "lb", name: "lb", race: "orc" }));
  const d = declareWar(a, b, 1000); // one declaration now arms BOTH sides
  return { a: d.clan, b: d.target };
}

describe("a war nobody fights ends in peace", () => {
  it("holds while the quiet is shorter than the stale window", () => {
    const { a, b } = pair();
    const r = lapseStaleWar(a, b, 1000 + STALE - 1);
    expect(r.lapsed).toBe(false);
    expect(r.a.wars).toHaveLength(1);
  });

  it("ends with NO winner when no blood was ever drawn", () => {
    const { a, b } = pair();
    const r = lapseStaleWar(a, b, 1000 + STALE);

    expect(r.lapsed).toBe(true);
    expect(r.a.wars).toHaveLength(0);
    expect(r.b.wars).toHaveLength(0);
    // Nothing on either record, and no truce to serve.
    expect(r.a.warRecord).toEqual({ wins: 0, losses: 0 });
    expect(r.b.warRecord).toEqual({ wins: 0, losses: 0 });
    expect(r.b.clockFrozenUntilTick).toBeUndefined();
  });

  it("ends with no winner even when one side is far ahead: nothing on either record, no frozen clocks", () => {
    let { a, b } = pair();
    ({ ours: a, theirs: b } = recordWarKills(a, b, WAR.NET_REGULAR_KILLS_TO_WIN - 1, 1100));
    const r = lapseStaleWar(a, b, 1100 + STALE);
    expect(r.lapsed).toBe(true);
    expect(r.a.warRecord).toEqual({ wins: 0, losses: 0 });
    expect(r.b.warRecord).toEqual({ wins: 0, losses: 0 });
    expect(r.b.clockFrozenUntilTick).toBeUndefined();
    expect(r.a.reparations).toBeUndefined();
    // Even a war nobody won shuts the same two doors behind it.
    expect(r.a.noWarUntilTick.b).toBe(1100 + STALE + WAR.NO_REDECLARE_HOURS * TICKS_PER_HOUR);
    expect(r.a.noAllianceUntilTick!.b).toBeGreaterThan(r.a.noWarUntilTick.b);
  });

  it("a truce, agreed or running, is not quiet of that kind", () => {
    const { a, b } = pair();
    for (const state of ["queued", "on"] as const) {
      for (const c of [a, b]) c.wars[0].truce = { state, byClanId: "a", atTick: 1000 };
      expect(lapseStaleWar(a, b, 1000 + STALE * 3).lapsed).toBe(false);
    }
    // An offer nobody has answered stops nothing.
    for (const c of [a, b]) c.wars[0].truce = { state: "offered", byClanId: "a", atTick: 1000 };
    expect(lapseStaleWar(a, b, 1000 + STALE).lapsed).toBe(true);
  });

  it("fresh blood restarts the clock", () => {
    let { a, b } = pair();
    const late = 1000 + STALE - 10;
    ({ ours: a, theirs: b } = recordWarKills(a, b, 5, late));
    // The declaration is now ancient, but the fighting is recent.
    expect(lapseStaleWar(a, b, 1000 + STALE + 5).lapsed).toBe(false);
    expect(lapseStaleWar(a, b, late + STALE).lapsed).toBe(true);
  });

  it("is a no-op for clans that are not at war", () => {
    const a = newClan("a", "Iron Pact", newEmpire({ id: "la", name: "la", race: "human" }));
    const b = newClan("b", "Ash Banner", newEmpire({ id: "lb", name: "lb", race: "orc" }));
    expect(lapseStaleWar(a, b, 999_999).lapsed).toBe(false);
  });
});
