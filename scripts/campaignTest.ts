/**
 * The whole campaign, not one battle: grind a defender until they lay down
 * arms, then cash the revenge.
 *
 *     npx tsx scripts/campaignTest.ts
 *
 * THE ASYMMETRY (same as cushionTest): the ATTACKER is at their keyboard, so
 * between strikes they rest to full stamina, re-hire the screen to its mustered
 * shape and put the siege train back in order. The DEFENDER does none of it —
 * no fresh sellswords, no rest, no wall or battery repair.
 *
 * A campaign is strikes in a fixed pattern until the first YIELD (or MAX_STRIKES),
 * then ONE revenge, which never yields. Three patterns:
 *
 *   raid+castle   alternate raid, castle attack, raid, …
 *   castles       castle attacks only
 *   castles*      castles only, and the DEFENDER re-hires to the cap just
 *                 before the revenge lands (the attacker always does)
 *
 * Everything else is held level so composition and race are the only variables:
 * 700 regulars (all heavy) + sellswords at the cap on both sides, no research,
 * no veterancy, defender behind level-5 walls with a standard battery and the
 * sortie order standing, attacker with a standard siege train.
 */
import { MERCENARIES, SIEGE_GEAR, STAMINA } from "../lib/constants";
import { resolveBattle, type Player } from "../lib/engine";
import { newEmpire } from "../lib/engine/newEmpire";
import { seededRng } from "../lib/engine/rng";
import { fullCounterIntegrity, fullGearIntegrity } from "../lib/engine/types";

type Arm = "footmen" | "archers" | "cavalry";
type T3 = [number, number, number];
type Race = Player["race"];
const ARMS: Arm[] = ["footmen", "archers", "cavalry"];

const REGULARS = 700;
const WALLS = 5;
const SEEDS = 12;
const MAX_STRIKES = 40;
const SCREEN: T3 = [0, 0.8, 0.2]; // light / medium / heavy share of the hired

interface Spec { label: string; race: Race; mix: T3 } // mix = foot / bow / horse

const train = (size: number) => {
  const per = size / 100;
  return {
    trebuchets: Math.round(per * 3), rams: Math.round(per * 2), ballistae: Math.round(per * 2),
    siege_towers: Math.round(per * 1), ladders: Math.round(per * 2), ropes: Math.round(per * 2),
  };
};
const battery = (size: number) => {
  const per = size / 100;
  return {
    billhooks: Math.round(per), forkpoles: Math.round(per), fire_pots: Math.round(per),
    boiling_oil: Math.round(per), hoardings: Math.round(per), counter_engine: Math.round(per * 1.5), springalds: 0,
  };
};
const crewNeeded = (g: ReturnType<typeof train>) =>
  (Object.keys(g) as (keyof typeof g)[]).reduce((n, t) => n + g[t] * SIEGE_GEAR[t].crew, 0);

function host(id: string, s: Spec): Player {
  const p = newEmpire({ id, name: id, race: s.race, isBot: true });
  p.buildings = {
    ...p.buildings, muster_hall: 900, hearthstead: 700,
    drill_yard: 3, fletchers_range: 3, knights_stables: 3, war_foundry: 10, walls: 0,
  };
  ARMS.forEach((a, i) => {
    const r = Math.round(REGULARS * s.mix[i]);
    p.army[a] = { light: 0, medium: 0, heavy: r };
    const sc = Math.floor(r * MERCENARIES.CAP_RATIO);
    const l = Math.round(sc * SCREEN[0]), m = Math.round(sc * SCREEN[1]);
    p.army.mercenaries[a] = { light: l, medium: m, heavy: sc - l - m };
  });
  p.army.stamina = STAMINA.MAX;
  p.resources = { food: 9e6, wood: 9e6, stone: 9e6, ore: 9e6 };
  p.gold = 500_000;
  p.turnsAvailable = 400;
  p.shieldUntilTick = 0;
  return p;
}

function besieger(s: Spec): Player {
  const p = host("attacker", s);
  const g = train(REGULARS);
  p.army.siegeGear = { ...g };
  p.army.siegeGearIntegrity = fullGearIntegrity();
  p.army.siegeEngineers = crewNeeded(g);
  p.army.mercenaries.engineers = Math.round(crewNeeded(g) * 0.3);
  p.army.sortieEnabled = false;
  return p;
}

function holder(s: Spec): Player {
  const p = host("defender", s);
  p.buildings = { ...p.buildings, walls: WALLS };
  p.wallIntegrity = 1;
  p.army.siegeCounters = { ...battery(REGULARS) };
  p.army.siegeCounterIntegrity = fullCounterIntegrity();
  p.army.siegeEngineers = 400;
  p.army.mercenaries.engineers = 120;
  p.army.siegeGear = { ropes: 0, ladders: 0, siege_towers: 0, rams: 0, ballistae: 0, trebuchets: 0 };
  p.army.siegeGearIntegrity = fullGearIntegrity();
  p.army.sortieEnabled = true;
  return p;
}

const reg = (p: Player) => ARMS.reduce((n, a) => n + p.army[a].light + p.army[a].medium + p.army[a].heavy, 0);
const merc = (p: Player) =>
  ARMS.reduce((n, a) => n + p.army.mercenaries[a].light + p.army.mercenaries[a].medium + p.army.mercenaries[a].heavy, 0);

/** Re-hire the screen to the cap the SURVIVING regulars allow, in the mustered
 *  shape. Returns heads bought. */
function rescreen(p: Player): number {
  let bought = 0;
  for (const a of ARMS) {
    const r = p.army[a].light + p.army[a].medium + p.army[a].heavy;
    const want = Math.floor(r * MERCENARIES.CAP_RATIO);
    const m = p.army.mercenaries[a];
    const have = m.light + m.medium + m.heavy;
    if (want <= have) continue;
    const l = Math.round(want * SCREEN[0]), md = Math.round(want * SCREEN[1]);
    p.army.mercenaries[a] = { light: l, medium: md, heavy: want - l - md };
    bought += want - have;
  }
  return bought;
}

/** What an attacker does between strikes: rest, re-hire, mend the train. */
function refit(p: Player, fresh: Player): number {
  p.army.stamina = STAMINA.MAX;
  p.turnsAvailable = 400;
  p.army.siegeGear = { ...fresh.army.siegeGear };
  p.army.siegeGearIntegrity = fullGearIntegrity();
  p.army.siegeEngineers = fresh.army.siegeEngineers;
  p.army.mercenaries.engineers = fresh.army.mercenaries.engineers;
  return rescreen(p);
}

type Pattern = "raid+castle" | "castles" | "castles*";

interface Tally {
  strikes: number; yielded: number; spent: number; sorties: number; bought: number; wallLeft: number; stamLeft: number;
  aGrind: number; dGrind: number; dHiredGrind: number;
  aRev: number; dRev: number; dHiredRev: number; revWon: number;
}

function campaign(att: Spec, def: Spec, pattern: Pattern): Tally {
  const t: Tally = {
    strikes: 0, yielded: 0, spent: 0, sorties: 0, bought: 0, wallLeft: 0, stamLeft: 0,
    aGrind: 0, dGrind: 0, dHiredGrind: 0, aRev: 0, dRev: 0, dHiredRev: 0, revWon: 0,
  };
  for (let s = 1; s <= SEEDS; s++) {
    const fresh = besieger(att);
    let a = besieger(att);
    let d = holder(def);
    const a0 = reg(a), d0 = reg(d), dm0 = merc(d);
    let i = 0;
    let yielded = false;
    while (i < MAX_STRIKES && !yielded && reg(d) > 0 && reg(a) > 0) {
      i += 1;
      const mode = pattern === "raid+castle" && i % 2 === 1 ? "raid" : "siege";
      const out = resolveBattle(a, d, mode, { rng: seededRng(s * 1000 + i), battleId: `c${s}-${i}`, tick: i });
      a = out.attacker;
      d = out.defender;
      if (out.report.sortied) t.sorties += 1;
      if (out.report.yielded) {
        yielded = true;
        t.yielded += 1;
        if (d.army.stamina < STAMINA.MERCY_FLOOR) t.spent += 1; // peace floor — this harness never declares war
      }
      t.bought += refit(a, fresh);
    }
    t.strikes += i;
    t.aGrind += a0 - reg(a);
    t.dGrind += d0 - reg(d);
    t.dHiredGrind += dm0 - merc(d);
    t.wallLeft += d.wallIntegrity ?? 1;
    t.stamLeft += d.army.stamina;

    // THE REVENGE. The attacker has already refitted; in `castles*` the
    // defender re-hires too, though they still do not rest or repair.
    if (pattern === "castles*") rescreen(d);
    const ar = reg(a), dr = reg(d), dm = merc(d);
    const out = resolveBattle(a, d, "revenge", { rng: seededRng(s * 1000 + 999), battleId: `r${s}`, tick: 99 });
    t.aRev += ar - reg(out.attacker);
    t.dRev += dr - reg(out.defender);
    t.dHiredRev += dm - merc(out.defender);
    if (out.report.victor === "attacker") t.revWon += 1;
  }
  return t;
}

const avg = (x: number, w = 5) => (x / SEEDS).toFixed(0).padStart(w);

function row(att: Spec, def: Spec, pattern: Pattern) {
  const t = campaign(att, def, pattern);
  console.log(
    `${att.label.padEnd(22)} ${def.label.padEnd(22)} ${pattern.padEnd(11)} | ` +
      `${(t.strikes / SEEDS).toFixed(1).padStart(5)} ${`${t.yielded}/${SEEDS}`.padStart(6)} ${`${t.spent}/${SEEDS}`.padStart(6)} ` +
      `${avg(t.stamLeft, 4)} ${((t.wallLeft / SEEDS) * 100).toFixed(0).padStart(4)}% ${avg(t.sorties, 3)} | ` +
      `${avg(t.aGrind)} ${avg(t.bought, 6)} ${avg(t.dGrind)} ${avg(t.dHiredGrind)} | ` +
      `${avg(t.aRev)} ${avg(t.dRev)} ${avg(t.dHiredRev)} ${`${t.revWon}/${SEEDS}`.padStart(6)} | ` +
      `${avg(t.aGrind + t.aRev)} ${avg(t.dGrind + t.dRev)}`,
  );
}

const THIRDS: Spec = { label: "human thirds", race: "human", mix: [1 / 3, 1 / 3, 1 / 3] };
const ELF: Spec = { label: "elf archers", race: "elf", mix: [0, 1, 0] };
const DWARF: Spec = { label: "dwarf footmen", race: "dwarf", mix: [1, 0, 0] };
const BUILD_A: Spec = { label: "human 75foot/25bow", race: "human", mix: [0.75, 0.25, 0] };
const BUILD_B: Spec = { label: "human 50foot/50horse", race: "human", mix: [0.5, 0, 0.5] };

console.log(
  `CAMPAIGN · ${REGULARS} heavy regulars + sellswords at the cap (80% medium / 20% heavy) on both sides · ` +
    `defender wall ${WALLS} · ${SEEDS} seeds, averages\n` +
    `Attacker rests, re-hires and mends between strikes; defender does nothing. ` +
    `Grind runs to the first yield (max ${MAX_STRIKES}), then one revenge.\n` +
    `castles* = the defender re-hires to the cap just before the revenge.\n`,
);
console.log(
  `${"attacker".padEnd(22)} ${"defender".padEnd(22)} ${"pattern".padEnd(11)} | ` +
    `strks yields  spent stam wall sor | Areg- Abuys  Dreg- Dhir- | REVENGE Areg- Dreg- Dhir-   won | TOTAL A   D`,
);
console.log("-".repeat(150));

const PATTERNS: Pattern[] = ["raid+castle", "castles", "castles*"];
const block = (pairs: [Spec, Spec][]) => {
  for (const [a, d] of pairs) for (const p of PATTERNS) row(a, d, p);
  console.log("-".repeat(150));
};

block([[THIRDS, THIRDS]]);
block([[ELF, DWARF], [DWARF, ELF]]);
block([[BUILD_A, THIRDS], [THIRDS, BUILD_A], [BUILD_B, THIRDS], [THIRDS, BUILD_B], [BUILD_A, BUILD_B], [BUILD_B, BUILD_A]]);
