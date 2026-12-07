// RACE & THE CLOCK WINDOW: who ranks when ranking matters.
//
// Rank decides nothing until a victory clock is running. This plays an age in
// the bot sandbox and reports only that window: from the turn the first hold
// clock starts until the age is won (or the run ends). For each race it
// measures the hours its empires held #1, its average place over the window,
// its score parts, and how many heavy Wall Engines (Tower Catapults,
// Springalds) it owned and could man.
//
//   npx tsx scripts/raceClockWindow.ts [days=60] [bots=40] [seed=1] [out.json]

import { writeFileSync } from "node:fs";
import { runSim } from "../bots/sim";
import { RACES, SIEGE_COUNTERS, TICKS_PER_HOUR } from "../lib/constants";
import { level, rankingBreakdown, rankingScore, type Player } from "../lib/engine";
import type { Race } from "../lib/constants/races";
import type { World } from "../lib/server/store";

const [days = 60, bots = 40, seed = 1] = process.argv.slice(2, 5).map(Number);
const out = process.argv[5];
const RACE_LIST = Object.keys(RACES) as Race[];
const SNAP_EVERY = 12 * TICKS_PER_HOUR; // standings every 12 game hours in the window

const heavy = (p: Player) => {
  const c = p.army.siegeCounters ?? ({} as Record<string, number>);
  const cat = c.counter_engine ?? 0;
  const spr = c.springalds ?? 0;
  // Crew the big engines first, as the scorer does: engineers own + hired.
  let crew = (p.army.siegeEngineers ?? 0) + (p.army.mercenaries?.engineers ?? 0);
  const mCat = Math.min(cat, Math.floor(crew / SIEGE_COUNTERS.counter_engine.crew));
  crew -= mCat * SIEGE_COUNTERS.counter_engine.crew;
  const mSpr = Math.min(spr, Math.floor(crew / SIEGE_COUNTERS.springalds.crew));
  return { owned: cat + spr, manned: mCat + mSpr };
};

const ranked = (w: World) =>
  Object.values(w.players)
    .map((p) => ({ p, score: rankingScore(p) }))
    .sort((a, b) => b.score - a.score);

async function main() {
  let windowStart: number | null = null;
  const hoursAtTop: Record<string, number> = Object.fromEntries(RACE_LIST.map((r) => [r, 0]));
  const placeSum: Record<string, number> = Object.fromEntries(RACE_LIST.map((r) => [r, 0]));
  const placeN: Record<string, number> = Object.fromEntries(RACE_LIST.map((r) => [r, 0]));
  const clanTopHours: Record<string, number> = {};
  const snaps: { hour: number; rows: { race: Race; name: string; score: number; parts: Record<string, number>; walls: number; heavy: { owned: number; manned: number } }[] }[] = [];
  let last: World | null = null;
  let lastTurn = 0;

  const r = await runSim({
    bots, clans: 2, clanSize: 16, days, seed,
    onTick: (turn, _tick, w) => {
      last = w;
      lastTurn = turn;
      const m = w.meta;
      const clockOn = !!(m.overlordAccruing || m.clanAccruing) || Object.keys(m.overlordClocksMs ?? {}).length > 0 || Object.keys(m.clanClocksMs ?? {}).length > 0;
      if (windowStart === null && clockOn) {
        windowStart = turn;
        console.log(`\n>>> First victory clock started on day ${(turn / (24 * TICKS_PER_HOUR)).toFixed(1)} — the window opens.`);
      }
      if (windowStart === null) return;
      const lad = ranked(w);
      // Each turn is 1/TICKS_PER_HOUR hours at the top.
      if (lad[0]) hoursAtTop[lad[0].p.race] += 1 / TICKS_PER_HOUR;
      lad.forEach((x, i) => { placeSum[x.p.race] += i + 1; placeN[x.p.race] += 1; });
      if (m.clanAccruing) {
        const name = w.clans[m.clanAccruing.id]?.name ?? m.clanAccruing.id;
        clanTopHours[name] = (clanTopHours[name] ?? 0) + 1 / TICKS_PER_HOUR;
      }
      if ((turn - windowStart) % SNAP_EVERY === 0) {
        snaps.push({
          hour: (turn - windowStart) / TICKS_PER_HOUR,
          rows: lad.map(({ p, score }) => ({
            race: p.race, name: p.name, score,
            parts: Object.fromEntries(rankingBreakdown(p, false).map((x) => [x.label, x.points])),
            walls: level(p, "walls"), heavy: heavy(p),
          })),
        });
      }
    },
  });

  const day = (t: number) => (t / (24 * TICKS_PER_HOUR)).toFixed(1);
  const w = last as World | null;
  const win = w?.meta.winner;
  console.log(win ? `\n*** ${win.name} (${win.kind}) WON on day ${day(lastTurn)} ***` : `\nNo winner in ${days} days.`);
  if (windowStart === null || !w) { console.log("No victory clock ever started."); return; }
  const windowHours = (lastTurn - windowStart) / TICKS_PER_HOUR;
  console.log(`Clock window: day ${day(windowStart)} → day ${day(lastTurn)} (${windowHours.toFixed(1)} hours)`);
  if (Object.keys(clanTopHours).length) console.log(`Clan clock held (hours accruing): ${JSON.stringify(Object.fromEntries(Object.entries(clanTopHours).map(([k, v]) => [k, +v.toFixed(1)])))}`);

  const end = ranked(w);
  console.log(`\nrace     n  hrs at #1  avg place  avg score   walls  battle   research  battlements  wallLvl  heavy owned/manned`);
  const summary: Record<string, unknown> = {};
  for (const race of RACE_LIST) {
    const rs = end.filter((x) => x.p.race === race);
    if (!rs.length) continue;
    const avg = (f: (x: (typeof rs)[number]) => number) => rs.reduce((a, x) => a + f(x), 0) / rs.length;
    const part = (label: string) => avg((x) => rankingBreakdown(x.p, false).find((b) => b.label === label)?.points ?? 0);
    const hv = rs.map((x) => heavy(x.p));
    const row = {
      n: rs.length,
      hoursAtTop: +hoursAtTop[race].toFixed(1),
      avgPlace: +(placeSum[race] / Math.max(1, placeN[race])).toFixed(1),
      avgScore: Math.round(avg((x) => x.score)),
      walls: Math.round(part("Walls")), battle: Math.round(part("Battle line")), research: Math.round(part("Research")), battlements: Math.round(part("Battlements")),
      wallLvl: +avg((x) => level(x.p, "walls")).toFixed(1),
      heavyOwned: hv.reduce((a, h) => a + h.owned, 0), heavyManned: hv.reduce((a, h) => a + h.manned, 0),
    };
    summary[race] = row;
    console.log(
      `${race.padEnd(7)}${String(row.n).padStart(3)}${String(row.hoursAtTop).padStart(11)}${String(row.avgPlace).padStart(11)}${String(row.avgScore).padStart(11)}` +
      `${String(row.walls).padStart(8)}${String(row.battle).padStart(8)}${String(row.research).padStart(11)}${String(row.battlements).padStart(13)}${String(row.wallLvl).padStart(9)}   ${row.heavyOwned}/${row.heavyManned}`,
    );
  }
  console.log(`\nTop 5 at the end: ${end.slice(0, 5).map((x) => `${x.p.name} (${x.p.race}) ${Math.round(x.score)}`).join(" · ")}`);
  if (out) writeFileSync(out, JSON.stringify({ seed, winner: win ?? null, windowStartDay: +day(windowStart), endDay: +day(lastTurn), windowHours, clanTopHours, summary, snaps }, null, 1));
  void r;
}

main().catch((e) => { console.error(e); process.exit(1); });
