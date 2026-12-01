// The chronicle of a battle — one account, told in the third person.
//
// The battle log is written from the attacker's side ("our bowmen", "their
// riders"), which suits nobody else: the defender reads it backwards and a
// third party reads somebody else's diary. This tells the same battle by NAME,
// so one text serves both commanders and anyone passing through the chronicle.
//
// It is built from the report's numbers (`steps`, see BattleStep) and nothing
// else — no dice, no player state — so it can be told again from a stored
// report at any time and always says the same thing.
//
// THERE ARE THREE SCRIPTS. Each is a full set of sentences with gaps for the
// numbers; a battle is told in one of them from start to finish. Which one is
// rolled at random when the battle is fought and kept on the report
// (`script`), so the same report always reads the same. Nothing here is written per battle: the numbers are plugged
// into the script and that is all.
//
// Emphasis is marked **like this**. Every step that can kill says what it cost
// in REGULARS, in bold, whether that is a hundred or none: dead regulars are
// the one loss that is never bought back.

import { CIVILIAN_BUILDINGS, MILITARY_BUILDINGS, WALL_NAMES } from "../constants/buildings";
import type { BattleForces, BattleReport, BattleStep, StepDead, TroopCounts } from "./types";

interface ChronicleSection {
  heading: string;
  paragraphs: string[];
}

export interface Chronicle {
  title: string;
  /** Who marched against whom, in one paragraph. */
  preamble: string;
  sections: ChronicleSection[];
}

/** How many scripts there are. */
export const SCRIPTS = 3;

/** For a report filed before scripts were rolled: one fixed by its id. */
export function scriptOf(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h % SCRIPTS;
}

/** One line, three ways. */
type Lines = [string, string, string];

const num = (n: number) => Math.round(n).toLocaleString("en-US");

/** "4 trebuchets", "1 ballista" — a counted noun, with its plural. */
const NOUNS: Record<string, [string, string]> = {
  ropes: ["rope team", "rope teams"],
  ladders: ["ladder", "ladders"],
  siege_towers: ["siege tower", "siege towers"],
  rams: ["battering ram", "battering rams"],
  ballistae: ["ballista", "ballistae"],
  trebuchets: ["trebuchet", "trebuchets"],
  counter_engine: ["Tower Catapult", "Tower Catapults"],
  springalds: ["Springald", "Springalds"],
  hoardings: ["span of hoarding", "spans of hoarding"],
  forkpoles: ["fork pole", "fork poles"],
  fire_pots: ["fire pot", "fire pots"],
  boiling_oil: ["cauldron of oil", "cauldrons of oil"],
  rocks: ["rock", "rocks"],
};
const count = (n: number, key: string) => `${num(n)} ${(NOUNS[key] ?? [key, key])[n === 1 ? 0 : 1]}`;
const plural = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;

/** "a, b and c". */
const list = (items: string[]) =>
  items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;

const engines = (m: Partial<Record<string, number>> | undefined) =>
  Object.entries(m ?? {})
    .filter(([, n]) => (n ?? 0) > 0)
    .map(([k, n]) => count(n as number, k));

const damages = (m: Partial<Record<string, number>> | undefined) =>
  Object.entries(m ?? {})
    .filter(([, n]) => (n ?? 0) >= 1)
    .map(([k, n]) => `${num(n as number)} to the ${(NOUNS[k] ?? [k, k])[1]}`);

const tiers = (t: TroopCounts) => t.light + t.medium + t.heavy;
const soldiers = (f: BattleForces) =>
  tiers(f.footmen) + tiers(f.archers) + tiers(f.cavalry) +
  tiers(f.mercFootmen) + tiers(f.mercArchers) + tiers(f.mercCavalry);

export const buildingName = (id: string) =>
  [...CIVILIAN_BUILDINGS, ...MILITARY_BUILDINGS].find((b) => b.id === id)?.name ??
  ({ hearthstead: "the Hearthsteads", muster_hall: "the Muster Halls" } as Record<string, string>)[id] ??
  id.replace(/_/g, " ");

/** What one side lost in a step: "38 sellswords", "12 sellswords and **7 regulars**". */
function fallen(d: StepDead): string | null {
  const bits: string[] = [];
  if (d.hired > 0) bits.push(plural(d.hired, "sellsword"));
  if (d.regulars > 0) bits.push(`**${plural(d.regulars, "regular")}**`);
  return bits.length ? bits.join(" and ") : null;
}

/** The regulars line for a step in which both sides could die. */
function regularsBoth(A: string, D: string, s: BattleStep): string {
  const a = s.attacker.regulars;
  const d = s.defender.regulars;
  if (a === 0 && d === 0) return "**No regulars were lost on either side.**";
  const say = (name: string, n: number) => (n > 0 ? `${name} lost ${plural(n, "regular")}` : `${name} lost none`);
  return `**${say(A, a)}; ${say(D, d)}.**`;
}

/** …and for one in which only one side could. */
const regularsOne = (name: string, n: number) =>
  n > 0 ? `**${name} lost ${plural(n, "regular")}.**` : "**No regulars were lost.**";

/** "A lost 38 sellswords; D lost 8." for a clash, or who came through whole. */
function clash(A: string, D: string, s: BattleStep): string {
  const a = fallen({ ...s.attacker, regulars: 0 });
  const d = fallen({ ...s.defender, regulars: 0 });
  if (!a && !d) return "Neither side lost a sellsword.";
  return `${A} lost ${a ?? "no sellswords"}; ${D} lost ${d ?? "none"}.`;
}

const MODE_TITLE: Record<string, (A: string, D: string) => string> = {
  raid: (A, D) => `${A}'s raiders fall upon ${D}`,
  siege: (A, D) => `${A}'s host assails the walls of ${D}`,
  revenge: (A, D) => `${A} takes vengeance upon ${D}`,
  bombard: (A, D) => `${A}'s engines bombard ${D}`,
};
const MODE_NAME: Record<string, string> = {
  raid: "A raid",
  siege: "A castle attack",
  revenge: "A revenge",
  bombard: "A bombardment",
};

function preamble(r: BattleReport): string {
  const A = r.attackerName;
  const D = r.defenderName;
  const f = r.forces;
  if (!f) return `${MODE_NAME[r.mode]}. ${A} marched against ${D}.`;
  const wall =
    f.defender.wallLevel > 0
      ? `${D}'s ${WALL_NAMES[f.defender.wallLevel]} (level ${f.defender.wallLevel}, ${Math.round(f.defender.wallIntegrity * 100)}% sound)`
      : `${D}, who has no wall`;
  if (r.mode === "bombard") {
    return `${MODE_NAME.bombard}. ${A} brought ${list(engines(f.attacker.gear)) || "no engines"} and ${plural(f.attacker.engineers, "engineer")} against ${wall}, answered by ${list(engines(f.defender.counters)) || "nothing"}.`;
  }
  const train = engines(f.attacker.gear);
  const host = (x: BattleForces) =>
    r.mode === "raid"
      ? plural(soldiers(x), "soldier")
      : `${plural(soldiers(x), "soldier")} and ${plural(x.engineers, "engineer")}`;
  const against = r.mode === "raid" ? `${D} in open country` : wall;
  return (
    `${MODE_NAME[r.mode]}. ${A} marched ${host(f.attacker)}` +
    (train.length ? ` with ${list(train)}` : "") +
    ` against ${against}, held by ${host(f.defender)}.`
  );
}

/** One step of the order of battle, told. Null when it has nothing to say. */
function tell(r: BattleReport, s: BattleStep, script: number): ChronicleSection | null {
  const A = r.attackerName;
  const D = r.defenderName;
  const n = s.n;
  const p: string[] = [];
  const say = (lines: Lines) => lines[script];

  switch (s.key) {
    case "duel": {
      const atCounters = damages(s.counterDamage);
      const atGear = damages(s.gearDamage);
      if (atCounters.length || atGear.length) {
        const broke = (m: BattleStep["gearBroken"] | BattleStep["countersBroken"]) => {
          const b = engines(m);
          return b.length ? `breaking ${list(b)}` : "breaking none";
        };
        const lines: string[] = [];
        if (atCounters.length) {
          lines.push(`${A}'s trebuchets hurled their stone at the Battlements and dealt ${list(atCounters)}, ${broke(s.countersBroken)}.`);
        }
        if (atGear.length) {
          lines.push(`${D}'s Tower Catapults ${atCounters.length ? "answered" : "opened"} with ${list(atGear)}, ${broke(s.gearBroken)}.`);
        }
        const opener = n.bombard
          ? say([
              `${A}'s trebuchets were wheeled into range and the barrage began.`,
              `No soldier went near the wall that day: this was a matter for the engines alone.`,
              `From first light ${A}'s siege line threw stone at ${D}, and went on throwing.`,
            ])
          : say([
              `Before a single ladder was raised, the great engines traded stone across the ditch.`,
              `The day began with the groan of timber and the crack of stone on stone.`,
              `First came the engines, and for a long hour nothing moved but the stones in the air.`,
            ]);
        p.push(`${opener} ${lines.join(" ")}`);
      } else if (n.bombard) {
        p.push(
          n.unanswered
            ? `${A}'s trebuchets opened fire, and nothing on ${D}'s Battlements answered them.`
            : `${A}'s trebuchets and ${D}'s Tower Catapults traded stone, and neither did the other any harm.`,
        );
      }
      if (r.batterySilenced && n.bombard) p.push(`${D}'s Tower Catapults were beaten silent, and will not answer again until they are mended.`);
      {
      if (n.pots > 0) {
        const burnt: string[] = [];
        if (n.burntTowers > 0) burnt.push(`${num(n.burntTowers)} of ${A}'s ${NOUNS.siege_towers[1]}`);
        if (n.burntRams > 0) burnt.push(`${num(n.burntRams)} of ${burnt.length ? "the" : `${A}'s`} ${NOUNS.rams[1]}`);
        p.push(
          say([
            `${plural(n.pots, "fire pot")} ${n.pots === 1 ? "was" : "were"} hurled from the parapet. `,
            `Then ${D}'s garrison turned to fire: ${plural(n.pots, "fire pot")} went over the wall. `,
            `From the battlements ${D}'s soldiers threw ${plural(n.pots, "fire pot")} down onto the timber below. `,
          ]) +
            (burnt.length
              ? `${list(burnt)} burned to the axles.`
              : `${A}'s timber was left scorched, but nothing burned through.`),
        );
      }
      }
      return p.length ? { heading: "The engines speak", paragraphs: p } : null;
    }

    case "climb": {
      const over = n.grappled + n.laddered + n.towered;
      const against: string[] = [];
      if (n.laddersPushed > 0) {
        against.push(
          `${D}'s fork poles caught ${n.laddersPushed === n.ladders ? `every one of the ${plural(n.ladders, "ladder")}` : `${num(n.laddersPushed)} of the ${plural(n.ladders, "ladder")}`} and heaved them back, throwing ${plural(n.thrownOff, "soldier")} to the foot of the wall.`,
        );
      }
      if (n.rocks > 0) against.push(`${plural(n.rocks, "rock")} came down on the rope parties.`);
      const opener = say([
        `${A}'s troops went at the wall with rope, ladder and tower.`,
        `Then ${A}'s soldiers ran for the wall and began to climb.`,
        `The horns sounded, and ${A}'s host threw itself at the stone.`,
      ]);
      p.push(`${opener} ${against.join(" ") || `Nothing was thrown down upon them.`}`);
      const dead = fallen({ ...s.attacker, regulars: 0 });
      const ways: string[] = [];
      if (n.grappled > 0) ways.push(`${num(n.grappled)} by rope`);
      if (n.laddered > 0) ways.push(`${num(n.laddered)} by ladder`);
      if (n.towered > 0) ways.push(`${num(n.towered)} by siege tower`);
      p.push(
        `${dead ? `${A} lost ${dead} in the climb.` : "Nobody died in the climb."} ${regularsOne(A, s.attacker.regulars)} ` +
          (over > 0
            ? `${plural(over, "soldier")} gained the parapet (${list(ways)}), where the wall gave ${D}'s garrison no shelter from them; the rest were left to fight the wall itself.`
            : `Not one soldier gained the parapet, and the whole host was left to fight the wall itself.`),
      );
      return { heading: "The climb", paragraphs: p };
    }

    case "oil": {
      const dead = fallen({ ...s.attacker, regulars: 0 });
      p.push(
        say([
          `At the gatehouse the rams began to swing. ${D}'s garrison tipped ${plural(n.cauldrons, "cauldron")} of boiling oil onto the crews`,
          `${A}'s rams were run up to the gate. From the gatehouse above, ${D}'s soldiers poured ${plural(n.cauldrons, "cauldron")} of boiling oil on the crews`,
          `The rams reached the gate and set to work. ${plural(n.cauldrons, "cauldron")} of boiling oil came down on the soldiers at the beams`,
        ]) +
          (dead ? `, and ${A} lost ${dead}, scalded to death on the beams.`
            : `, but nobody on the beams was killed.`) +
          ` ${regularsOne(A, s.attacker.regulars)}`,
      );
      return { heading: "The gate", paragraphs: p };
    }

    case "wall": {
      const by: string[] = [];
      if (n.byRams > 0) by.push(`${num(n.byRams)} from the rams`);
      if (n.byTrebuchets > 0) by.push(`${num(n.byTrebuchets)} from the trebuchets`);
      // Only worth saying when there was more than one kind of engine at it.
      const split = by.length > 1 ? ` (${list(by)})` : "";
      const standing = n.standing >= 100 ? "over 99" : String(n.standing);
      p.push(
        say([
          `${A}'s engines dealt ${num(n.damage)} damage to the masonry${split}. `,
          `All the while ${A}'s engines beat upon the stone: ${num(n.damage)} damage in all${split}. `,
          `The masonry took ${num(n.damage)} damage from ${A}'s engines${split}. `,
        ]) +
          (n.byStrays > 0
            ? `${num(n.byStrays)} of it came from stones that flew wide of the Battlements and struck the wall beneath them. `
            : "") +
          (n.standing <= 0
            ? `**${D}'s wall is rubble.**`
            : n.breached
              ? `**${D}'s wall is breached**, with ${standing}% of it left standing.`
              : `${D}'s wall stands at ${standing}%.`),
      );
      return { heading: "The wall", paragraphs: p };
    }

    case "town": {
      const hit = (r.buildingDamage ?? [])
        .filter((b) => b.integrityLost >= 0.005)
        .map((b) => `${buildingName(b.building)} (${Math.round(b.integrityLost * 100)}% damaged)`);
      p.push(
        hit.length
          ? say([
              `With the wall breached, the fire fell on the town behind it: ${list(hit)}.`,
              `There was no wall left to stop the stones, and they came down among the roofs: ${list(hit)}.`,
              `The barrage walked on past the broken wall and into ${D}'s streets: ${list(hit)}.`,
            ])
          : `The barrage fell on rubble: there was nothing left standing in ${D}'s town to break.`,
      );
      if (hit.length && n.aim === 1) p.push(`${A}'s crews had orders to look for the storehouses.`);
      if (hit.length && n.aim === 2) p.push(`${A}'s crews had orders to look for the farms, mills, quarries and mines.`);
      return { heading: "The town", paragraphs: p };
    }

    case "bolts": {
      if (n.ballistae > 0) {
        const dead = fallen({ ...s.defender, regulars: 0 });
        const timber =
          n.onTimber > 0
            ? `${D}'s hoardings took ${n.shelteredPct >= 100 ? "every bolt" : `${n.shelteredPct}% of the bolts`}: ${num(n.onTimber)} damage to the timber` +
              (n.tornHoardings > 0 ? `, and ${count(n.tornHoardings, "hoardings")} shot to splinters` : "")
            : "";
        p.push(
          say([
            `${A}'s ${count(n.ballistae, "ballistae")} loosed at the garrison. `,
            `${A}'s ${count(n.ballistae, "ballistae")} sent their bolts up at the defenders on the wall. `,
            `From the siege lines ${A}'s ${count(n.ballistae, "ballistae")} shot at every head that showed above the parapet. `,
          ]) +
            (timber ? `${timber}. ` : "") +
            (dead ? `${D} lost ${dead} to the bolts.` : `Not a soldier of ${D}'s was touched.`) +
            ` ${regularsOne(D, s.defender.regulars)}`,
        );
      }
      if (n.springalds > 0) {
        const dead = fallen({ ...s.attacker, regulars: 0 });
        p.push(
          say([
            `${D}'s ${count(n.springalds, "springalds")} raked the attacking host from the wall. `,
            `${D}'s ${count(n.springalds, "springalds")} shot down into the packed ranks below. `,
            `From the wall ${D}'s ${count(n.springalds, "springalds")} loosed bolt after bolt into ${A}'s host. `,
          ]) +
            (dead ? `${A} lost ${dead}.` : `Nobody fell to them.`) +
            ` ${regularsOne(A, s.attacker.regulars)}`,
        );
      }
      return p.length ? { heading: "Bolt and timber", paragraphs: p } : null;
    }

    case "archers":
      p.push(
        (n.fromWall
          ? say([
              `The bowmen of both sides loosed, ${A}'s at the parapet and ${D}'s down from behind stone.`,
              `Arrows went up at the wall and came down from it, ${D}'s archers shooting from cover.`,
              `The archers took up the fight, ${A}'s shooting high at the battlements and ${D}'s answering from above.`,
            ])
          : say([
              `The bowmen of both sides loosed across open ground.`,
              `The archers of both hosts filled the air between them with arrows.`,
              `The fight opened with the bows, volley answering volley across the field.`,
            ])) + ` ${clash(A, D, s)} ${regularsBoth(A, D, s)}`,
      );
      return { heading: "The archers", paragraphs: p };

    case "cavalry":
      p.push(
        say([
          `The horse met in the centre.`,
          `Then the riders of both hosts came together at the gallop.`,
          `The cavalry charged, and the two lines of horse crashed into one another.`,
        ]) + ` ${clash(A, D, s)} ${regularsBoth(A, D, s)}`,
      );
      return { heading: "The charge", paragraphs: p };

    case "footmen":
      p.push(
        (n.ramCrewsJoined ? `The gate was broken, and ${A}'s ram crews took up their arms and joined the assault. ` : "") +
          say([`The footmen closed`, `Last came the foot, shield against shield`, `The lines of footmen met and held`]) +
          (r.mode === "raid" ? `.` : n.atBreach ? ` in the breach.` : ` at the base of the wall.`) +
          ` ${clash(A, D, s)} ${regularsBoth(A, D, s)}`,
      );
      return { heading: "The lines", paragraphs: p };

    case "crews": {
      const crew = (name: string, d: StepDead) => {
        const bits: string[] = [];
        if (d.hired > 0) bits.push(plural(d.hired, "hired engineer"));
        if (d.regulars > 0) bits.push(`**${plural(d.regulars, "regular engineer")}**`);
        return bits.length ? `${name} lost ${bits.join(" and ")} at the battered engines.` : `${name}'s crews lost no one.`;
      };
      p.push(`${crew(A, s.attacker)} ${crew(D, s.defender)}`);
      return { heading: "The crews", paragraphs: p };
    }

    case "sally":
      p.push(
        (n.bombard ? `${A}'s army stood guard over the engines, but it was not enough. ` : "") +
        say([
          `${D}'s garrison threw open the gates and rode out at the siege lines. `,
          `Then the gates of ${D} swung wide, and the garrison came out at the charge. `,
          `${D} did not wait behind the wall: the garrison sallied against ${A}'s siege lines. `,
        ]) +
          (n.broke
            ? n.aim === 2
              ? `They broke through and fell upon ${A}'s archers` +
                (n.enginesWrecked > 0 ? `, and wrecked ${plural(n.enginesWrecked, "engine")} besides.` : `.`)
              : `They broke through to the engines${n.aim === 1 ? " and the crews that served them" : ""}` +
                (n.enginesWrecked > 0 ? ` and wrecked ${plural(n.enginesWrecked, "engine")}.` : `, battering them but wrecking none.`)
            : `${A}'s line held them short of the engines.`) +
          (n.broke && n.fellBack ? ` ${A}'s archers fell back before them and left the crews to face the riders.` : "") +
          ` ${clash(A, D, s)} ${regularsBoth(A, D, s)}`,
      );
      return { heading: "The sally", paragraphs: p };

    default:
      return null;
  }
}

/** How it ended: the verdict, what it cost in stamina, and what changed hands. */
function ending(r: BattleReport, script: number): ChronicleSection {
  const A = r.attackerName;
  const D = r.defenderName;
  const p: string[] = [];
  const share = r.healthLostShare;
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

  if (r.victor !== "none" && !r.yielded) {
    const won = r.victor === "attacker";
    p.push(
      (share ? `${A}'s host gave up ${pct(share.attacker)} of its strength; ${D}'s gave up ${pct(share.defender)}. ` : "") +
        (won
          ? ([
              `${D}'s troops gave way, and ${A} held the field.`,
              `${D}'s line broke first, and the day was ${A}'s.`,
              `When the fighting stopped it was ${A}'s banner that stood on the field.`,
            ] as Lines)[script]
          : ([
              `${A}'s troops withdrew and left ${D} the ground.`,
              `${A}'s host could do no more, and drew off with ${D} still standing.`,
              `${D} held, and ${A}'s army marched away with its siege train behind it.`,
            ] as Lines)[script]),
    );
  }

  if (r.staminaLoss.attacker + r.staminaLoss.defender > 0) {
    p.push(`The fighting cost ${A}'s army ${r.staminaLoss.attacker} stamina and ${D}'s ${r.staminaLoss.defender}.`);
  } else if (r.mode !== "bombard") {
    p.push(`Neither army lost any stamina.`);
  }
  if (r.mode === "bombard") {
    p.push(
      ([
        `When the engines fell quiet, nothing had been taken: a barrage carries nothing home.`,
        `By dusk the trebuchets stood silent. No ground was won and no plunder taken.`,
        `So the barrage ended, with stone broken and nothing carried off.`,
      ] as Lines)[script],
    );
  }

  const paidOff = (name: string, n: number) =>
    n > 0 ? `${plural(n, "sellsword")} in ${name}'s pay, left without regulars to command them, were paid off and rode away.` : null;
  for (const line of [paidOff(A, r.attackerLosses.mercenariesDisbanded), paidOff(D, r.defenderLosses.mercenariesDisbanded)]) {
    if (line) p.push(line);
  }
  if ((r.woundedRecovered ?? 0) > 0) p.push(`${D}'s surgeons carried ${plural(r.woundedRecovered!, "wounded soldier")} off the field alive.`);
  if (r.civiliansDisplaced > 0) p.push(`${plural(r.civiliansDisplaced, "civilian")} fled ${D}'s lands.`);

  if (r.victor !== "none") {
    const goods = (["food", "wood", "stone", "ore"] as const)
      .filter((k) => r.loot.resources[k] > 0)
      .map((k) => `${num(r.loot.resources[k])} ${k}`);
    const taken = [...(r.loot.gold > 0 ? [`${num(r.loot.gold)} gold`] : []), ...goods];
    p.push(
      taken.length
        ? `${A} carried home ${list(taken)}.`
        : r.mode === "revenge"
          ? `${A} came for blood, not plunder, and carried home nothing.`
          : `${A} carried home nothing.`,
    );
    const s = r.salvage;
    if (s && s.gold + s.ore > 0) {
      const stripped = [...(s.gold > 0 ? [`${num(s.gold)} gold`] : []), ...(s.ore > 0 ? [`${num(s.ore)} ore`] : [])];
      p.push(`${r.victor === "attacker" ? A : D}'s people walked the field and stripped the fallen of ${list(stripped)}.`);
    }
  }

  const heading =
    r.victor === "none" ? "The barrage ends" : r.victor === "attacker" ? `${A} carries the field` : `${D} holds the field`;
  return { heading, paragraphs: p };
}

export function battleChronicle(r: BattleReport, script = r.script ?? scriptOf(r.id)): Chronicle {
  const A = r.attackerName;
  const D = r.defenderName;
  const sections: ChronicleSection[] = [];

  if (r.yielded) {
    const spent = r.yieldReason === "spent";
    const why = spent
      ? ([
          `${D}'s army was spent, too tired to lift a shield, and laid down arms rather than be cut apart.`,
          `${D}'s soldiers had nothing left in them. They opened their ranks and yielded without a fight.`,
          `Worn out by the fighting before, ${D}'s host would not stand, and gave itself up.`,
        ] as Lines)[script]
      : ([
          `${D} weighed the odds and laid down arms rather than fight a host so much the stronger.`,
          `${D}'s captains looked at what was coming and chose to yield.`,
          `Against such numbers ${D} saw no battle worth the dying, and surrendered.`,
        ] as Lines)[script];
    sections.push({
      heading: "No battle is joined",
      paragraphs: [`${why} Not a blow was struck. **No regulars were lost on either side**, and no sellsword either.`],
    });
  } else {
    for (const s of r.steps ?? []) {
      const told = tell(r, s, script);
      if (told) sections.push(told);
    }
    if (r.mode === "bombard" && !(r.steps ?? []).length) {
      sections.push({ heading: "The engines speak", paragraphs: [`${A} had no crewed trebuchets to bring, and the barrage never began.`] });
    }
  }
  sections.push(ending(r, script));

  return { title: (MODE_TITLE[r.mode] ?? MODE_TITLE.siege)(A, D), preamble: preamble(r), sections };
}
