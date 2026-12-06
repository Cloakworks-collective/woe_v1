import { describe, expect, it } from "vitest";
import {
  CHURN,
  CLAN_STORAGE,
  CLAN_TAX,
  HALL,
  TRUST,
  WAR,
  TICKS_PER_HOUR,
  WONDER_CLOCK_MIN_HEALTH,
  clanStorageHolds,
  clanWorkCost,
} from "../constants";
import {
  beaconWatch,
  buildClanBuilding,
  canJoin,
  departClan,
  depositToClan,
  giftTax,
  joinClan,
  memberCap,
  newClan,
  normalizeClan,
  officerSeats,
  researchDiscount,
  storageCap,
  withdrawFromClan,
  withdrawTax,
  withdrawableNow,
  wonderDiscount,
  wonderHoldsClock,
} from "./clanOps";
import { declareWar, recordWarKills } from "./clanPolitics";
import { newEmpire } from "./newEmpire";
import { processTurnTick } from "./tick";
import { researchCost, researchOrdinalCost } from "../constants/research";
import type { Clan, Player } from "./types";

function member(id: string): Player {
  const p = newEmpire({ id, name: id, race: "human" });
  p.gold = 500000;
  p.resources.wood = 200000;
  p.resources.stone = 200000;
  p.resources.ore = 200000;
  return p;
}

function clanWith(leader: Player): Clan {
  const c = newClan("c1", "Iron Pact", leader);
  leader.clanId = c.id;
  c.buildings.storageLevel = 2;
  return c;
}

describe("the Clan Hall sets the size of the clan", () => {
  it("holds 4, 8, 12 and 16 members, and seats 0 to 3 Officers", () => {
    expect(HALL.map((h) => h.memberCap)).toEqual([4, 8, 12, 16]);
    expect(HALL.map((h) => h.officers)).toEqual([0, 1, 2, 3]);
    const clan = clanWith(member("lead"));
    expect(memberCap(clan)).toBe(4);
    expect(officerSeats(clan)).toBe(0);
    clan.buildings.hallLevel = 4;
    expect(memberCap(clan)).toBe(16);
    expect(officerSeats(clan)).toBe(3);
  });

  it("a new clan cannot take a fifth member", () => {
    let clan = clanWith(member("lead"));
    for (const id of ["a", "b", "c"]) clan = joinClan(member(id), clan, 1).clan;
    expect(canJoin(member("e"), clan, 1)).toMatch(/full/i);
  });
});

describe("what Clan Storage holds", () => {
  it("holds 250K a level, twice that from level 6, and always twice as much gold", () => {
    expect(clanStorageHolds(1, "wood")).toBe(250_000);
    expect(clanStorageHolds(5, "wood")).toBe(1_250_000);
    expect(clanStorageHolds(6, "wood")).toBe(3_000_000);
    expect(clanStorageHolds(10, "wood")).toBe(5_000_000);
    expect(clanStorageHolds(1, "gold")).toBe(500_000);
    expect(clanStorageHolds(10, "gold")).toBe(10_000_000);
    expect(clanStorageHolds(0, "gold")).toBe(0);
  });

  it("is deep enough to pay for every work it is asked to", () => {
    // The dearest things a clan buys must fit in the pool at the Storage level
    // they can first be bought at.
    const top = CLAN_STORAGE.MAX_LEVEL;
    const wonder = clanWorkCost("wonder", 3)!;
    expect(clanStorageHolds(top, "gold")).toBeGreaterThanOrEqual(wonder.gold);
    expect(clanStorageHolds(top, "wood")).toBeGreaterThanOrEqual(wonder.each);
    const hall = clanWorkCost("hall", 4)!;
    expect(clanStorageHolds(top, "gold")).toBeGreaterThanOrEqual(hall.gold);
  });

  it("refuses a deposit past what it holds, and holds less when cracked", () => {
    const leader = member("lead");
    const clan = clanWith(leader);
    clan.storage.wood = storageCap(clan, "wood") - 10;
    expect(() => depositToClan(leader, clan, "wood", 11)).toThrowError(/full/);
    expect(depositToClan(leader, clan, "wood", 10).clan.storage.wood).toBe(500_000);

    clan.buildings.integrity.storage = 0.5;
    expect(storageCap(clan, "wood")).toBe(250_000);
    // What is inside stays; nothing more goes in.
    expect(clan.storage.wood).toBe(499_990);
    expect(() => depositToClan(leader, clan, "wood", 1)).toThrowError(/full/);
  });
});

describe("clan storage — the 3× rule and the levy", () => {
  it("withdrawals cap at 3× what was given, counted on what leaves the pool", () => {
    const leader = member("lead");
    const clan = clanWith(leader);
    const given = depositToClan(leader, clan, "gold", 1000);
    expect(withdrawableNow(given.clan, "lead", "gold")).toBe(3000);
    // The ledger allows 3k, the pool holds 1k.
    expect(() => withdrawFromClan(given.player, given.clan, "gold", 2000)).toThrowError(/dry/);
    const taken = withdrawFromClan(given.player, given.clan, "gold", 800);
    expect(withdrawableNow(taken.clan, "lead", "gold")).toBe(2200);
  });

  it("a withdrawal loses a fifth on the way, and the loss is burned", () => {
    const leader = member("lead");
    const given = depositToClan(leader, clanWith(leader), "gold", 1000);
    const before = given.player.gold;
    const r = withdrawFromClan(given.player, given.clan, "gold", 1000);
    expect(CLAN_TAX.WITHDRAW).toBe(0.2);
    expect(r.taxed).toBe(200);
    expect(r.received).toBe(800);
    expect(r.player.gold).toBe(before + 800);
    expect(r.clan.storage.gold).toBe(0); // the levy does not stay in the pool
  });

  it("each Wonder level takes two points off the levy; a cracked Wonder takes off less", () => {
    const clan = clanWith(member("lead"));
    expect(withdrawTax(clan)).toBeCloseTo(0.2);
    clan.buildings.wonderLevel = 3;
    expect(withdrawTax(clan)).toBeCloseTo(0.14);
    clan.buildings.integrity.wonder = 0.5;
    expect(withdrawTax(clan)).toBeCloseTo(0.17);
  });

  it("a ruler's own untrustworthy marks add to the levy, up to the cap", () => {
    const leader = member("lead");
    leader.trustPoints = 4;
    const given = depositToClan(leader, clanWith(leader), "gold", 1000);
    expect(withdrawFromClan(given.player, given.clan, "gold", 1000).taxed).toBe(240);
    given.player.trustPoints = 99;
    expect(withdrawFromClan(given.player, given.clan, "gold", 1000).taxed).toBe(Math.round((0.2 + TRUST.TAX_CAP) * 1000));
  });

  it("leeches who never give can never take", () => {
    const clan = clanWith(member("lead"));
    clan.storage.gold = 100000;
    expect(withdrawableNow(clan, "lead", "gold")).toBe(0);
  });
});

describe("membership churn", () => {
  it("leaving forfeits deposits, starts the 48h cooldown, counts to 2/era", () => {
    const leader = member("lead");
    const joined = joinClan(member("j1"), clanWith(leader), 100);
    const gave = depositToClan(joined.player, joined.clan, "gold", 10000);
    const dep = departClan(gave.player, gave.clan, 200);
    expect(dep.player.clanDepartures).toBe(1);
    expect(dep.player.clanJoinableAtTick).toBe(200 + 288); // 48h × 6 ticks
    expect(dep.clan.storage.gold).toBe(10000); // resources stay
    expect(dep.clan.memberLedger["j1"]).toBeUndefined(); // ledger wiped
    // Cooldown blocks immediate rejoin…
    expect(canJoin(dep.player, dep.clan, 300)).toMatch(/cooldown/i);
    // …and rejoining later starts the deposit counter at zero.
    const rejoined = joinClan(dep.player, dep.clan, 500);
    expect(withdrawableNow(rejoined.clan, "j1", "gold")).toBe(0);
  });

  it("two departures bars the gates for the era", () => {
    const p = member("hopper");
    p.clanDepartures = 2;
    expect(canJoin(p, clanWith(member("lead")), 99999)).toContain(
      `Departed ${CHURN.MAX_DEPARTURES_PER_ERA} times`,
    );
  });

  it("the reports a member shared leave with them", () => {
    const leader = member("lead");
    const joined = joinClan(member("j1"), clanWith(leader), 100);
    const rec = { id: "r1", tick: 100, arm: "scout", opId: "survey_gold", opName: "Survey Gold", targetId: "x", targetName: "x", sent: 5, intercepted: 0, exposed: false, detail: "", turnsSpent: 5 } as const;
    joined.clan.sharedReports = [
      { record: { ...rec }, byId: "j1", byName: "j1", withAllies: false },
      { record: { ...rec, id: "r2" }, byId: "lead", byName: "lead", withAllies: false },
    ];
    const dep = departClan(joined.player, joined.clan, 200);
    expect(dep.clan.sharedReports!.map((r) => r.record.id)).toEqual(["r2"]);
  });
});

describe("clan buildings", () => {
  it("only leadership builds, and Storage pays first", () => {
    const leader = member("lead");
    let clan = clanWith(leader);
    clan.storage = { gold: 400000, food: 0, wood: 200000, stone: 200000, ore: 200000 };
    expect(() => buildClanBuilding(clan, member("nobody"), "storage")).toThrowError(/leadership/);
    clan = buildClanBuilding(clan, leader, "storage").clan; // L3: 300k gold + 150k each
    expect(clan.buildings.storageLevel).toBe(3);
    expect(clan.storage.gold).toBe(100000);
  });

  it("the Wonder demands Clan Storage first", () => {
    const leader = member("lead");
    const clan = clanWith(leader);
    clan.storage.gold = 10_000_000;
    clan.storage.wood = clan.storage.stone = clan.storage.ore = 10_000_000;
    expect(() => buildClanBuilding(clan, leader, "wonder")).toThrowError(/requires Clan Storage 4/);
  });

  it("a cracked work must be mended before it is raised", () => {
    const leader = member("lead");
    const clan = clanWith(leader);
    clan.storage = { gold: 10_000_000, food: 0, wood: 10_000_000, stone: 10_000_000, ore: 10_000_000 };
    clan.buildings.integrity.storage = 0.9;
    expect(() => buildClanBuilding(clan, leader, "storage")).toThrowError(/Repair it/);
  });

  it("no work is raised past its zenith", () => {
    const leader = member("lead");
    const clan = clanWith(leader);
    clan.buildings.beaconLevel = 3;
    expect(() => buildClanBuilding(clan, leader, "beacon")).toThrowError(/zenith/);
  });
});

describe("what the Wonder and the Beacon give, and lose when cracked", () => {
  it("the Wonder: war costs, research, and the gift levy", () => {
    const clan = clanWith(member("lead"));
    expect(wonderDiscount(clan)).toBe(0);
    expect(researchDiscount(clan)).toBe(0);
    expect(giftTax(clan)).toBeCloseTo(0.5);
    clan.buildings.wonderLevel = 3;
    expect(wonderDiscount(clan)).toBeCloseTo(0.3);
    expect(researchDiscount(clan)).toBeCloseTo(0.06);
    expect(giftTax(clan)).toBeCloseTo(0.05);
    clan.buildings.integrity.wonder = 0.5;
    expect(wonderDiscount(clan)).toBeCloseTo(0.15);
    expect(researchDiscount(clan)).toBeCloseTo(0.03);
    expect(giftTax(clan)).toBeCloseTo(0.275); // halfway back to 50%
    expect(researchDiscount(undefined)).toBe(0);
  });

  it("the Wonder holds the victory clock only when complete and standing at 70%", () => {
    const clan = clanWith(member("lead"));
    clan.buildings.wonderLevel = 2;
    expect(wonderHoldsClock(clan)).toBe(false);
    clan.buildings.wonderLevel = 3;
    expect(wonderHoldsClock(clan)).toBe(true);
    clan.buildings.integrity.wonder = WONDER_CLOCK_MIN_HEALTH;
    expect(wonderHoldsClock(clan)).toBe(true);
    clan.buildings.integrity.wonder = WONDER_CLOCK_MIN_HEALTH - 0.01;
    expect(wonderHoldsClock(clan)).toBe(false);
  });

  it("the Beacon widens every member's watch by a tenth a level", () => {
    const clan = clanWith(member("lead"));
    expect(beaconWatch(clan)).toBe(0);
    clan.buildings.beaconLevel = 3;
    expect(beaconWatch(clan)).toBeCloseTo(0.3);
    clan.buildings.integrity.beacon = 0.5;
    expect(beaconWatch(clan)).toBeCloseTo(0.15);
    expect(beaconWatch(undefined)).toBe(0);
  });
});

describe("the Wonder's research discount reaches the scholars", () => {
  it("a level costs less, rounded up, and so is reached sooner", () => {
    expect(researchCost(1, 0)).toBe(researchOrdinalCost(1));
    expect(researchCost(5, 0.06)).toBe(Math.ceil(researchOrdinalCost(5) * 0.94));
    expect(researchCost(5, 0.06)).toBeLessThan(researchOrdinalCost(5));

    const scholar = (discount: number) => {
      const p = member("scholar");
      p.research.activeField = "masonry";
      // Banked to just short of the full price, and past the discounted one.
      p.research.banked.masonry = researchCost(1, 0.06);
      return processTurnTick(p, { currentTick: 10, researchDiscount: discount }).player.research.levels.masonry ?? 0;
    };
    expect(scholar(0)).toBe(0);
    expect(scholar(0.06)).toBe(1);
  });
});

describe("clan war", () => {
  const WIN = WAR.NET_REGULAR_KILLS_TO_WIN;

  it("the first clan far enough ahead in ATTACKING kills wins: the record, frozen clocks, and peace for a while", () => {
    const d = declareWar(newClan("a", "Attackers", member("al")), newClan("b", "Defenders", member("bl")), 4000);
    let r = recordWarKills(d.clan, d.target, WIN - 1, 5000);
    expect(r.won).toBeUndefined();
    r = recordWarKills(r.ours, r.theirs, 1, 5100);
    expect(r.won).toMatchObject({ kills: WIN, losses: 0 });
    expect(r.ours.warRecord.wins).toBe(1);
    expect(r.theirs.warRecord.losses).toBe(1);
    const rest = WAR.NO_REDECLARE_HOURS * TICKS_PER_HOUR;
    expect(r.theirs.clockFrozenUntilTick).toBe(5100 + rest);
    // Neither may declare on the other again yet.
    expect(() => declareWar(r.ours, r.theirs, 5200)).toThrowError(/too lately/);
    expect(() => declareWar(r.theirs, r.ours, 5200)).toThrowError(/too lately/);
    expect(declareWar(r.ours, r.theirs, 5100 + rest).clan.wars).toHaveLength(1);
  });

  it("each clan scores only what it kills in its own attacks, and the lead is the difference", () => {
    const d = declareWar(newClan("a", "Attackers", member("al")), newClan("b", "Defenders", member("bl")), 4000);
    // A attacks and kills 1,500. B attacks back and kills 600.
    let r = recordWarKills(d.clan, d.target, 1500, 5000);
    const back = recordWarKills(r.theirs, r.ours, 600, 5010);
    expect(back.theirs.wars[0]).toMatchObject({ regularKills: 1500, regularLosses: 600 });
    expect(back.ours.wars[0]).toMatchObject({ regularKills: 600, regularLosses: 1500 });
    // A is 900 ahead. 1,099 more is one short; the next one wins it.
    r = recordWarKills(back.theirs, back.ours, WIN - 901, 5020);
    expect(r.won).toBeUndefined();
    r = recordWarKills(r.ours, r.theirs, 1, 5030);
    expect(r.won).toEqual({ kills: 1500 + WIN - 900, losses: 600, loserRates: {} });
  });

  it("a clan that is only ever attacked scores nothing, however many die at its walls", () => {
    const d = declareWar(newClan("a", "Attackers", member("al")), newClan("b", "Defenders", member("bl")), 4000);
    // A throws itself at B's walls and kills nobody.
    const r = recordWarKills(d.clan, d.target, 0, 5000);
    expect(r.won).toBeUndefined();
    expect(r.theirs.wars[0]).toMatchObject({ regularKills: 0, regularLosses: 0 });
  });

  it("the winner is told what each loser's realm made when the war began", () => {
    const d = declareWar(newClan("a", "Attackers", member("al")), newClan("b", "Defenders", member("bl")), 4000);
    d.target.wars[0].ratesAtStart = { bl: { gold: 9, food: 1, wood: 2, stone: 3, ore: 4 } };
    expect(recordWarKills(d.clan, d.target, WIN, 5000).won?.loserRates.bl.gold).toBe(9);
  });
});

describe("a war that is on one side's book only", () => {
  it("is written to the other side when the first blow lands, not refused", () => {
    const a = newClan("a", "Attackers", member("al"));
    const b = newClan("b", "Defenders", member("bl"));
    a.wars.push({ clanId: "b", regularKills: 0, regularLosses: 0 }); // an old save
    const r = recordWarKills(a, b, 10, 500);
    expect(r.theirs.wars).toHaveLength(1);
    expect(r.theirs.wars[0]).toMatchObject({ clanId: "a", regularKills: 0, regularLosses: 10 });
    expect(() => recordWarKills(b, newClan("c", "Others", member("cl")), 1, 500)).toThrowError(/Not at war/);
  });
});

describe("a clan saved under the old rules", () => {
  it("is brought into the new shape on load", () => {
    const clan = clanWith(member("lead")) as Clan & Record<string, unknown>;
    delete (clan as Record<string, unknown>).noWarUntilTick;
    clan.truceWithUntilTick = { b: 900 };
    clan.pendingRevenge = { againstClanId: "b", memberSnapshot: ["lead"], expiresAtTick: 700 };
    normalizeClan(clan);
    expect(clan.noWarUntilTick).toEqual({ b: 900 });
    expect(clan.truceWithUntilTick).toBeUndefined();
    expect(clan.clanRevenges).toEqual({ b: { memberSnapshot: ["lead"], expiresAtTick: 700, strikes: 1 } });
    expect(clan.pendingRevenge).toBeUndefined();
    normalizeClan(clan); // and again, harmlessly
    expect(clan.noWarUntilTick).toEqual({ b: 900 });
  });
});
