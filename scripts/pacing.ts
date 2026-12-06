// THE PACING RUN: does an age end, and when?
//
// Plays an age in the bot sandbox (bots/sim.ts) and follows the race for the
// crown: when an empire reaches the Grand Overlord floor, when a clan reaches
// its floor with a finished Wonder, the hold clocks, and the world's size.
//
//   npx tsx scripts/pacing.ts [days=90] [bots=40] [clans=2] [clanSize=16] [seed=1] [out.json]
//
// Prints a line every ten game days and a summary at the end; writes the daily
// record to out.json when given.

import { writeFileSync } from "node:fs";
import { runSim } from "../bots/sim";
import { ARMY_FLOORS, HOLD_CLOCKS } from "../lib/constants";
import { rankingScore, regularTroops, victoryHeadcount, growthBreakdown } from "../lib/engine";
import { memoryLogCount } from "../lib/server/logs";
import { activeWorldId } from "../lib/server/store";

const [days = 90, bots = 40, clans = 2, clanSize = 16, seed = 1] = process.argv.slice(2, 7).map(Number);
const out = process.argv[7];
const H = 3_600_000;
const hours = (ms: number) => Math.round((ms / H) * 10) / 10;

async function main() {
  const peak: Record<string, { name: string; regs: number; day: number }> = {};
  const floorDay: Record<string, number> = {};
  const clanFloorDay: Record<string, number> = {};
  const wonderDay: Record<string, number> = {};
  const daily: unknown[] = [];

  const r = await runSim({
    bots, clans, clanSize, days, seed,
    onDay: (day, _tick, w) => {
      const ps = Object.values(w.players);
      for (const p of ps) {
        const g = victoryHeadcount(p);
        if (!peak[p.id] || g > peak[p.id].regs) peak[p.id] = { name: p.name, regs: g, day };
        if (g >= ARMY_FLOORS.INDIVIDUAL && !p.everJoinedClan && floorDay[p.name] === undefined) floorDay[p.name] = day;
      }
      const clanRows = Object.values(w.clans).map((c) => {
        const regs = c.members.reduce((a, id) => a + (w.players[id] ? victoryHeadcount(w.players[id]) : 0), 0);
        if (c.buildings.wonderLevel >= 3 && wonderDay[c.name] === undefined) wonderDay[c.name] = day;
        if (regs >= ARMY_FLOORS.CLAN && c.buildings.wonderLevel >= 3 && clanFloorDay[c.name] === undefined) clanFloorDay[c.name] = day;
        return { name: c.name, members: c.members.length, regs, hall: c.buildings.hallLevel, wonder: c.buildings.wonderLevel };
      });
      const top = ps
        .map((p) => ({ name: p.name, score: Math.round(rankingScore(p)), regs: regularTroops(p), pop: victoryHeadcount(p), clan: p.everJoinedClan ? "clan" : "lone", growth: growthBreakdown(p) }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 5);
      const m = w.meta;
      const clocks = Object.entries(m.overlordClocksMs ?? {}).map(([id, ms]) => ({ name: w.players[id]?.name ?? id, hours: hours(ms) }));
      const clanClocks = Object.entries(m.clanClocksMs ?? {}).map(([id, ms]) => ({ name: w.clans[id]?.name ?? id, hours: hours(ms) }));
      const kb = Math.round(JSON.stringify(w).length / 1024);
      const heap = Math.round(process.memoryUsage().heapUsed / 1048576);
      const logs = memoryLogCount(activeWorldId());
      daily.push({ day, kb, heap, logs, top, clans: clanRows, clocks, clanClocks, winner: m.winner ?? null });
      if (day % 10 === 0 || m.winner) {
        const t = top[0];
        console.error(
          `[day ${day}] world ${kb}KB · heap ${heap}MB · ${logs} log entries · clocks ${JSON.stringify(clocks)} clan clocks ${JSON.stringify(clanClocks)}\n` +
          `   top ${t?.name} (${t?.clan}): ${t?.pop} people (${t?.regs} soldiers), growth ${t?.growth.total}/day ` +
          `(safety ${t?.growth.safety}, prosperity ${t?.growth.prosperity}, walls ${t?.growth.walls})\n` +
          `   clans ${clanRows.map((c) => `${c.name}: ${c.members} members, ${c.regs} people, H${c.hall} W${c.wonder}`).join(" | ")}`,
        );
      }
    },
  });

  const peaks = Object.values(peak).sort((a, b) => b.regs - a.regs).slice(0, 5);
  const last = daily[daily.length - 1] as { clocks: { name: string; hours: number }[]; clanClocks: { name: string; hours: number }[]; winner: unknown };
  console.error(`\n=== ${r.wonAtTick !== null ? `WON at tick ${r.wonAtTick} (day ${Math.ceil(r.days)})` : `no winner in ${days} days`} ===`);
  console.error(`Winner: ${JSON.stringify(last.winner)}`);
  console.error(`Floors: Grand Overlord ${ARMY_FLOORS.INDIVIDUAL} people (never clanned); clan ${ARMY_FLOORS.CLAN} people + Wonder 3; hold ${HOLD_CLOCKS.CUMULATIVE_HOURS}h (${HOLD_CLOCKS.STREAK_HOURS}h in a row)`);
  console.error(`Reached the Grand Overlord floor: ${JSON.stringify(floorDay)}`);
  console.error(`Clans past their floor: ${JSON.stringify(clanFloorDay)} · Wonder 3 on day: ${JSON.stringify(wonderDay)}`);
  console.error(`Hold clocks at the end: ${JSON.stringify(last.clocks)} · clan: ${JSON.stringify(last.clanClocks)}`);
  console.error(`Most people any empire held: ${JSON.stringify(peaks)}`);
  console.error(`Starved at any point: ${r.starved} · wars declared: ${r.warsDeclared} · session errors: ${r.sessionErrors.length}`);
  if (out) writeFileSync(out, JSON.stringify({ result: { wonAtTick: r.wonAtTick, days: r.days, top: r.top, clans: r.clans, war: r.war.overall }, floorDay, clanFloorDay, wonderDay, peaks, daily }, null, 1));
}

main();
