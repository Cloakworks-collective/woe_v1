// Shared reports and pinned notices (spec/clans.md).

import { describe, expect, it } from "vitest";
import { CLAN_PINS, CLAN_REPORTS_KEPT, COVERT_LOG_DAYS, TURNS_PER_DAY } from "../constants";
import { newClan, setMemberRole } from "./clanOps";
import {
  clanReports,
  pinMessage,
  reportsForAllies,
  shareReport,
  shareable,
  sharedAs,
  unpinMessage,
  unshareReport,
} from "./clanReports";
import { newEmpire } from "./newEmpire";
import type { Clan, CovertRecord, Player } from "./types";

const KEPT = COVERT_LOG_DAYS * TURNS_PER_DAY;

/** Each ruler's reports, as the server would read them from the log table. */
let desk: Record<string, CovertRecord[]> = {};
const find = (p: Player, id: string) => (desk[p.id] ?? []).find((r) => r.id === id);

const report = (id: string, tick: number, over: Partial<CovertRecord> = {}): CovertRecord => ({
  id,
  tick,
  arm: "scout",
  opId: "survey_gold",
  opName: "Survey Gold",
  targetId: "target",
  targetName: "Target",
  sent: 10,
  intercepted: 0,
  exposed: false,
  detail: "They hold gold.",
  outcome: "report",
  side: "sent",
  turnsSpent: 5,
  ...over,
});

function setup(): { clan: Clan; p: Player } {
  desk = {};
  const p = newEmpire({ id: "lead", name: "Lead", race: "human" });
  const clan = newClan("c1", "Iron Pact", p);
  p.clanId = clan.id;
  clan.members.push("m2");
  return { clan, p };
}

describe("sharing a report with the clan", () => {
  it("files a copy, under the name of whoever sent the mission", () => {
    const { clan, p } = setup();
    desk[p.id] = [report("r1", 1000)];
    const next = shareReport(clan, p, find(p, "r1"), false, 1001);
    expect(clanReports(next, 1001)).toHaveLength(1);
    expect(next.sharedReports![0]).toMatchObject({ byId: "lead", byName: "Lead", withAllies: false });
    // A copy: what the owner's desk does next does not change what was shared.
    desk[p.id][0].detail = "changed";
    expect(next.sharedReports![0].record.detail).toBe("They hold gold.");
    expect(clan.sharedReports).toBeUndefined(); // the input is untouched
  });

  it("shares with the clan alone, or with its allies as well", () => {
    const { clan, p } = setup();
    desk[p.id] = [report("r1", 1000), report("r2", 1000)];
    let next = shareReport(clan, p, find(p, "r1"), false, 1001);
    next = shareReport(next, p, find(p, "r2"), true, 1001);
    expect(sharedAs(next, "r1", 1001)).toBe("clan");
    expect(sharedAs(next, "r2", 1001)).toBe("allies");
    expect(sharedAs(next, "r3", 1001)).toBeNull();
    expect(reportsForAllies(next, 1001).map((r) => r.record.id)).toEqual(["r2"]);
  });

  it("sharing again changes who may read it, without a second copy", () => {
    const { clan, p } = setup();
    desk[p.id] = [report("r1", 1000)];
    let next = shareReport(clan, p, find(p, "r1"), false, 1001);
    next = shareReport(next, p, find(p, "r1"), true, 1002);
    expect(next.sharedReports).toHaveLength(1);
    expect(sharedAs(next, "r1", 1002)).toBe("allies");
  });

  it("only your own mission, and only one that came back with something", () => {
    const { clan, p } = setup();
    desk[p.id] = [
      report("mine", 1000),
      report("refused", 1000, { outcome: "refused" }),
      report("failed", 1000, { outcome: "failed" }),
      report("suffered", 1000, { side: "suffered", arm: "spy" }),
      report("spy", 1000, { arm: "spy", outcome: "done" }),
    ];
    expect(shareable(desk[p.id][0])).toBe(true);
    expect(shareable(desk[p.id][4])).toBe(true);
    for (const id of ["refused", "failed", "suffered"]) {
      expect(() => shareReport(clan, p, find(p, id), false, 1001)).toThrow(/Only a report of your own mission/);
    }
    expect(() => shareReport(clan, p, find(p, "nope"), false, 1001)).toThrow(/No such report/);
    const stranger = newEmpire({ id: "x", name: "x", race: "human" });
    desk[stranger.id] = [report("theirs", 1000)];
    expect(() => shareReport(clan, stranger, find(stranger, "theirs"), false, 1001)).toThrow(/Not a member/);
  });

  it("is kept as long as the report itself, from when it was filed", () => {
    const { clan, p } = setup();
    desk[p.id] = [report("r1", 1000)];
    const next = shareReport(clan, p, find(p, "r1"), true, 1100);
    expect(clanReports(next, 1000 + KEPT)).toHaveLength(1);
    expect(clanReports(next, 1000 + KEPT + 1)).toHaveLength(0);
    expect(reportsForAllies(next, 1000 + KEPT + 1)).toHaveLength(0);
    expect(sharedAs(next, "r1", 1000 + KEPT + 1)).toBeNull();
    // A report that has aged off the desk cannot be shared at all.
    expect(() => shareReport(clan, p, find(p, "r1"), false, 1000 + KEPT + 1)).toThrow(/No such report/);
  });

  it("keeps the newest fifty and lets the oldest go", () => {
    const { clan, p } = setup();
    expect(CLAN_REPORTS_KEPT).toBe(50);
    desk[p.id] = Array.from({ length: 60 }, (_, i) => report(`r${i}`, 1000 + i));
    let next = clan;
    for (let i = 0; i < 60; i++) next = shareReport(next, p, find(p, `r${i}`), false, 1100);
    const kept = clanReports(next, 1100);
    expect(kept).toHaveLength(50);
    expect(kept[0].record.id).toBe("r59"); // newest first
    expect(kept.at(-1)!.record.id).toBe("r10");
  });

  it("can be taken back, by the one who shared it", () => {
    const { clan, p } = setup();
    desk[p.id] = [report("r1", 1000)];
    const shared = shareReport(clan, p, find(p, "r1"), false, 1001);
    expect(() => unshareReport(shared, "m2", "r1")).toThrow(/shared no such report/);
    expect(clanReports(unshareReport(shared, "lead", "r1"), 1001)).toHaveLength(0);
    expect(() => unshareReport(clan, "lead", "r1")).toThrow(/shared no such report/);
  });
});

describe("pinned notices", () => {
  const pin = (id: string) => ({ id, authorName: "Lead", body: `notice ${id}`, tick: 100 });

  it("the clan keeps two; a third takes down the oldest", () => {
    const { clan } = setup();
    expect(CLAN_PINS).toBe(2);
    let next = pinMessage(clan, "lead", pin("a"));
    next = pinMessage(next, "lead", pin("b"));
    next = pinMessage(next, "lead", pin("c"));
    expect(next.pins!.map((p) => p.id)).toEqual(["c", "b"]);
  });

  it("pinning the same message again does not double it", () => {
    const { clan } = setup();
    let next = pinMessage(clan, "lead", pin("a"));
    next = pinMessage(next, "lead", pin("b"));
    next = pinMessage(next, "lead", pin("a"));
    expect(next.pins!.map((p) => p.id)).toEqual(["a", "b"]);
  });

  it("is the Leader's and the Vice's alone, to put up and to take down", () => {
    const { clan } = setup();
    clan.buildings.hallLevel = 2;
    clan.members.push("m3");
    let withSeats = setMemberRole(clan, "lead", "m2", "vice");
    withSeats = setMemberRole(withSeats, "lead", "m3", "officer");
    expect(() => pinMessage(withSeats, "m3", pin("a"))).toThrow(/Leader or the Vice/);
    const pinned = pinMessage(withSeats, "m2", pin("a"));
    expect(() => unpinMessage(pinned, "m3", "a")).toThrow(/Leader or the Vice/);
    expect(unpinMessage(pinned, "lead", "a").pins).toEqual([]);
  });
});
