// RACE & RANKING: how each people's ladder score is built, and how they compare.
//
// Plays an age in the bot sandbox and, on chosen days, splits every empire's
// ranking score into its parts (battle line, sellswords, engineers,
// battlements, walls, research, people) and groups them by race. Also prints
// each race's static ranking multipliers, so a gap can be traced to its cause:
// a race that ranks high because its units are worth more on the ladder, or
// because its bots simply built more.
//
//   npx tsx scripts/raceRanking.ts [days=30] [bots=40] [seed=1] [races=elf,human,troll] [out.json]

import { writeFileSync } from "node:fs";
import { runSim } from "../bots/sim";
import { RACES, RACE_NAMES } from "../lib/constants";
import { rankingBreakdown, rankingScore, level } from "../lib/engine";
import type { Race } from "../lib/constants/races";

const args = process.argv.slice(2);
const days = Number(args[0] ?? 30);
const bots = Number(args[1] ?? 40);
const seed = Number(args[2] ?? 1);
const focus = (args[3] ?? "elf,human,troll").split(",") as Race[];
const out = args[4];
const SNAP_DAYS = new Set(days > 30 ? [15, 30, 45, days] : [10, 20, days]);
let wonReported = false;

type Row = { race: Race; name: string; score: number; parts: Record<string, number>; walls: number; regs: number };
const snaps: Record<number, Row[]> = {};

const pad = (s: string | number, w: number) => String(s).padStart(w);
const k = (x: number) => (Math.abs(x) >= 1000 ? `${(x / 1000).toFixed(1)}k` : `${Math.round(x)}`);

function report(day: number, rows: Row[]) {
  const labels = [...new Set(rows.flatMap((r) => Object.keys(r.parts)))];
  const all = [...new Set(rows.map((r) => r.race))].sort();
  console.log(`\n=== Day ${day} — ${rows.length} empires ===`);
  console.log(`${"race".padEnd(8)}${pad("n", 3)}${pad("avg score", 11)}${pad("best", 9)}  ` + labels.map((l) => pad(l.slice(0, 11), 12)).join(""));
  for (const race of all) {
    const rs = rows.filter((r) => r.race === race);
    const avg = (f: (r: Row) => number) => rs.reduce((a, r) => a + f(r), 0) / rs.length;
    const best = Math.max(...rs.map((r) => r.score));
    const mark = focus.includes(race) ? "*" : " ";
    console.log(
      `${(mark + race).padEnd(8)}${pad(rs.length, 3)}${pad(k(avg((r) => r.score)), 11)}${pad(k(best), 9)}  ` +
        labels.map((l) => pad(k(avg((r) => r.parts[l] ?? 0)), 12)).join(""),
    );
  }
  console.log("Top empire of each focus race (share of its score):");
  for (const race of focus) {
    const top = rows.filter((r) => r.race === race).sort((a, b) => b.score - a.score)[0];
    if (!top) { console.log(`  ${race}: none in this world`); continue; }
    const share = Object.entries(top.parts)
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([l, v]) => `${l} ${Math.round((v / top.score) * 100)}%`)
      .join(", ");
    const rank = rows.findIndex((r) => r === top) + 1;
    console.log(`  ${race.padEnd(6)} #${rank} ${top.name}: ${k(top.score)} — ${share} · walls L${top.walls}, ${top.regs} regulars`);
  }
}

async function main() {
  console.log("Race ranking multipliers (what a unit/wall/engine is worth on the ladder vs. a 1.0 race):");
  console.log(`${"race".padEnd(8)}${pad("footman", 9)}${pad("archer", 9)}${pad("cavalry", 9)}${pad("siege", 8)}${pad("walls", 8)}`);
  for (const r of Object.keys(RACES) as Race[]) {
    const m = RACES[r];
    const u = (arm: "footman" | "archer" | "cavalry") => (((m.attack + m.defence) / 2) * m.units[arm]).toFixed(2);
    console.log(`${((focus.includes(r) ? "*" : " ") + r).padEnd(8)}${pad(u("footman"), 9)}${pad(u("archer"), 9)}${pad(u("cavalry"), 9)}${pad(m.siege.toFixed(2), 8)}${pad(m.walls.toFixed(2), 8)}`);
  }

  let world: import("../lib/server/store").World | null = null;
  let lastDay = 0;
  const r = await runSim({
    bots, clans: 2, clanSize: 16, days, seed,
    onDay: (day, _tick, w) => {
      world = w;
      lastDay = day;
      const justWon = !!w.meta.winner && !wonReported;
      if (justWon) {
        wonReported = true;
        console.log(`\n*** ${w.meta.winner!.name} (${w.meta.winner!.kind}) WON the age on day ${day} ***`);
      }
      if (!SNAP_DAYS.has(day) && !justWon) return;
      const rows: Row[] = Object.values(w.players)
        .map((p) => ({
          race: p.race,
          name: p.name,
          score: rankingScore(p),
          parts: Object.fromEntries(rankingBreakdown(p, false).map((x) => [x.label, x.points])),
          walls: level(p, "walls"),
          regs: ["footmen", "archers", "cavalry"].reduce((a, key) => a + Object.values((p.army as never)[key] as Record<string, number>).reduce((s, v) => s + v, 0), 0),
        }))
        .sort((a, b) => b.score - a.score);
      snaps[day] = rows;
      report(day, rows);
    },
  });
  // The sim stops the instant an age is won, which is usually between two
  // daily snapshots: take the final standings from the world as it stopped.
  if (r.wonAtTick !== null && world) {
    const w = world as import("../lib/server/store").World;
    const win = w.meta.winner;
    const day = Math.round((r.days ?? lastDay) * 10) / 10;
    const winRace = win?.kind === "overlord" ? w.players[win.id]?.race : `clan`;
    console.log(`\n*** ${win?.name} (${win?.kind}${win?.kind === "overlord" ? `, ${winRace}` : ""}) WON the age on day ${day} ***`);
    const rows: Row[] = Object.values(w.players)
      .map((p) => ({
        race: p.race,
        name: p.name,
        score: rankingScore(p),
        parts: Object.fromEntries(rankingBreakdown(p, false).map((x) => [x.label, x.points])),
        walls: level(p, "walls"),
        regs: ["footmen", "archers", "cavalry"].reduce((a, key) => a + Object.values((p.army as never)[key] as Record<string, number>).reduce((s2, v) => s2 + v, 0), 0),
      }))
      .sort((a, b) => b.score - a.score);
    snaps[-1] = rows;
    (snaps as Record<string, unknown>).win = { name: win?.name, kind: win?.kind, race: winRace, day };
    report(day, rows);
  } else {
    console.log(`\nNo winner in ${days} days.`);
  }
  console.log(`\n(${Object.values(RACE_NAMES).length} races in play; * marks the races asked about.)`);
  if (out) writeFileSync(out, JSON.stringify(snaps, null, 1));
}

main().catch((e) => { console.error(e); process.exit(1); });
