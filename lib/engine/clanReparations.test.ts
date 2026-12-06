// What a beaten clan owes: measured against what it made when the war began,
// taken loose-first, and paid by whoever was there to lose it.

import { describe, expect, it } from "vitest";
import { TICKS_PER_HOUR, WAR } from "../constants";
import { departClan, joinClan, newClan } from "./clanOps";
import {
  liveReparations,
  losersOf,
  noteWarResult,
  noteWarYields,
  openReparation,
  payReparation,
  reparationDue,
  reparationsEndAt,
  reparationsOwedBy,
  reparationsPaidBy,
  turnYield,
} from "./clanReparations";
import { declareWar } from "./clanPolitics";
import { newEmpire } from "./newEmpire";
import { foodUpkeepPerTurn, taxIncomePerTurn } from "./tick";
import { productionRates } from "./reports";
import type { Player, TurnYield } from "./types";

const ruler = (id: string): Player => newEmpire({ id, name: id, race: "human" });
const NONE: TurnYield = { gold: 0, food: 0, wood: 0, stone: 0, ore: 0 };

describe("what a realm makes in a turn", () => {
  it("is its tax and its harvests, with food net of what is eaten", () => {
    const p = ruler("p");
    p.buildings.sawyers_mill = 3;
    p.workers.lumberjacks = 40;
    const y = turnYield(p);
    expect(y.gold).toBe(taxIncomePerTurn(p));
    expect(y.wood).toBe(productionRates(p).wood);
    expect(y.wood).toBeGreaterThan(0);
    expect(y.food).toBe(Math.max(0, productionRates(p).food - foodUpkeepPerTurn(p)));
  });

  it("a war writes it down for every member once, and a later look does not overwrite it", () => {
    const lead = ruler("al");
    lead.buildings.sawyers_mill = 3;
    lead.workers.lumberjacks = 40;
    const d = declareWar(newClan("a", "A", lead), newClan("b", "B", ruler("bl")), 100);
    noteWarYields(d.clan, [lead], "b");
    const first = d.clan.wars[0].ratesAtStart!.al;
    expect(first.wood).toBeGreaterThan(0);

    // He sends every lumberjack home. The book still says what he made.
    lead.workers.lumberjacks = 0;
    noteWarYields(d.clan, [lead]);
    expect(d.clan.wars[0].ratesAtStart!.al).toEqual(first);

    // A latecomer is written in at what he makes when he joins.
    const late = ruler("late");
    noteWarYields(d.clan, [late]);
    expect(d.clan.wars[0].ratesAtStart!.late).toEqual(turnYield(late));
  });
});

describe("one turn's due", () => {
  it("is the share of what was made this turn, or of what the realm was held to, whichever is more", () => {
    const held = { gold: 1000, food: 200, wood: 300, stone: 0, ore: 50 };
    // Yards standing idle: nothing made, and the due is unchanged.
    expect(reparationDue(NONE, held)).toEqual({ gold: 200, food: 40, wood: 60, stone: 0, ore: 10 });
    // A realm that has grown since pays on what it makes now.
    expect(reparationDue({ ...NONE, gold: 5000, stone: 99 }, held)).toMatchObject({ gold: 1000, stone: 19, wood: 60 });
    // A turn that ran at a loss owes nothing extra for it.
    expect(reparationDue({ ...NONE, food: -500 }, NONE).food).toBe(0);
    expect(WAR.TRIBUTE_RATE).toBe(0.2);
  });
});

describe("paying", () => {
  it("comes from loose goods first, then the vault, and into the winner's Storage even when it is full", () => {
    const winner = newClan("w", "Winners", ruler("wl"));
    const loser = newClan("l", "Losers", ruler("ll"));
    const payer = ruler("ll");
    payer.gold = 100;
    payer.bankedGold = 1000;
    payer.resources.wood = 500;
    winner.storage.gold = 9_999_999; // far past what Storage 0 holds
    const r = openReparation(winner, loser, { ll: NONE }, 1000);

    const paid = payReparation(payer, winner, r, { ...NONE, gold: 300, wood: 200 });
    expect(paid).toMatchObject({ gold: 300, wood: 200 });
    expect(payer.gold).toBe(0);
    expect(payer.bankedGold).toBe(800);
    expect(payer.resources.wood).toBe(300);
    expect(winner.storage.gold).toBe(9_999_999 + 300);
    expect(winner.storage.wood).toBe(200);
    expect(r.collected).toMatchObject({ gold: 300, wood: 200 });
  });

  it("takes no more than there is", () => {
    const winner = newClan("w", "Winners", ruler("wl"));
    const payer = ruler("ll");
    payer.gold = 40;
    payer.bankedGold = 0;
    payer.resources.stone = 0;
    const r = openReparation(winner, newClan("l", "Losers", payer), { ll: NONE }, 1000);
    expect(payReparation(payer, winner, r, { ...NONE, gold: 300, stone: 50 })).toMatchObject({ gold: 40, stone: 0 });
    expect(payer.gold).toBe(0);
  });

  it("runs for a day, and two defeats each run their own", () => {
    const loser = newClan("l", "Losers", ruler("ll"));
    const one = newClan("w1", "First", ruler("w1l"));
    const two = newClan("w2", "Second", ruler("w2l"));
    openReparation(one, loser, { ll: NONE }, 1000);
    openReparation(two, loser, { ll: NONE }, 1050);
    const clans = { l: loser, w1: one, w2: two };

    expect(reparationsOwedBy(clans, "l", 1100).map((x) => x.to.id)).toEqual(["w1", "w2"]);
    expect(reparationsPaidBy(clans, "ll", 1100)).toHaveLength(2);
    expect(reparationsEndAt(clans, "l", 1100)).toBe(1050 + WAR.TRIBUTE_HOURS * TICKS_PER_HOUR);
    // The first is over; the second still holds the gate shut.
    expect(liveReparations(one, 1000 + WAR.TRIBUTE_HOURS * TICKS_PER_HOUR)).toEqual([]);
    expect(reparationsEndAt(clans, "l", 1000 + WAR.TRIBUTE_HOURS * TICKS_PER_HOUR)).toBe(1050 + WAR.TRIBUTE_HOURS * TICKS_PER_HOUR);
    expect(reparationsEndAt(clans, "l", 1050 + WAR.TRIBUTE_HOURS * TICKS_PER_HOUR)).toBeUndefined();
    expect(reparationsPaidBy(clans, "nobody", 1100)).toEqual([]);
  });
});

describe("who answers for a defeat", () => {
  it("the members, and whoever left in the day before it", () => {
    const lead = ruler("ll");
    let clan = newClan("l", "Losers", lead);
    clan.buildings.hallLevel = 4;
    const early = ruler("early");
    const late = ruler("late");
    clan = joinClan(early, clan, 0).clan;
    clan = joinClan(late, clan, 0).clan;
    const lookback = WAR.LOSER_LOOKBACK_HOURS * TICKS_PER_HOUR;

    clan = departClan({ ...early, clanId: "l" }, clan, 1000).clan;
    clan = departClan({ ...late, clanId: "l" }, clan, 1000 + lookback).clan;
    // Defeat a day and a turn after the first left, a turn after the second.
    const at = 1000 + lookback + 1;
    expect(losersOf(clan, at).sort()).toEqual(["late", "ll"]);
    // Exactly a day before still counts; a turn more does not.
    expect(losersOf(clan, 1000 + lookback).sort()).toEqual(["early", "late", "ll"]);
  });
});

describe("the roll of wars won and lost", () => {
  it("is kept newest first, and only so many", () => {
    const clan = newClan("a", "A", ruler("al"));
    for (let i = 0; i < WAR.HISTORY_KEPT + 3; i++) {
      noteWarResult(clan, { clanId: `c${i}`, clanName: `C${i}`, won: true, atTick: i, kills: 1, losses: 0, experienceTaken: 0, experienceEach: 0 });
    }
    expect(clan.warHistory).toHaveLength(WAR.HISTORY_KEPT);
    expect(clan.warHistory![0].clanId).toBe(`c${WAR.HISTORY_KEPT + 2}`);
  });
});
