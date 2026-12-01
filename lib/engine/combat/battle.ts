// Battle resolution for raid, castle attack and revenge (spec/combat.md).
// Bombard is its own thing — see bombard.ts.
//
// ROUND SHAPE
//   0 counter duel   counters and engines shoot each other to pieces
//   1 walls          rams grind masonry, trebuchets throw, engines answer
//   2 archers        spread fire; attackers shoot badly at an intact parapet
//   3 cavalry        aimed: cavalry → footmen → archers
//   4 footmen        aimed: footmen → cavalry → archers; ram crews join a breach
//   5 sortie         the defender rides out, if they chose to (never on a revenge)
//
// A RAID is phases 2–4 only: no walls, no engines, and no engineers on the
// field at all. Castle attacks and revenge run the lot.
//
// Pure — RNG injected, no clock, no I/O.

import {
  COMBAT_TEMPO,
  DAMAGE_TAKEN,
  COUNTER_DUEL,
  EXPERIENCE,
  LUCK_SWING,
  RAM_CREW,
  SALVAGE,
  CASUALTY_TIER_ORDER,
  HOARDING,
  PARAPET,
  LINE_HOLD,
  MATCHUP,
  SIEGE_COUNTERS,
  SIEGE_FIRE,
  SIEGE_GEAR,
  type ArcherOrder,
  SALLY_ORDERS,
  type SallyOrder,
  TREBUCHET_ORDER,
  ranked,
  SORTIE,
  STAMINA,
  UNIT_STATS,
  WALL_BREACH_PIVOT,
  YIELD,
  MERCENARIES,
} from "../../constants";
import type { CounterType } from "../../constants/buildings";
import { luck, rollCount, type Rng } from "../rng";
import {
  emptySiegeGear,
  level,
  mercsOfArm,
  regularsOfArm,
  researchLevel,
  veterancyBonus,
  type AttackMode,
  type BattleForces,
  type BattleLogEntry,
  type BattleReport,
  type BattleStep,
  type Player,
  type SiegeGearType,
  type Tier,
  type UnitLosses,
} from "../types";
import { buryTheFallen, settleLedger, veteransOf } from "../experience";
import {
  aimDamage,
  applyToArm,
  splitRank,
  buildSide,
  effectiveness,
  fieldHospital,
  armHeads,
  fieldPower,
  headcount,
  fellHeads,
  healthLostShare,
  damageEngineers,
  killEngineers,
  muster,
  regularsLost,
  settleMercenaries,
  setWallEdge,
  siegeBonusPool,
  boltDelivery,
  siegeLedger,
  spreadDamage,
  type Lethality,
  totalHealth,
  totalPower,
  type Arm,
  type Side,
} from "./model";
import {
  crewsCovered,
  crewsKilled,
  parkHealth,
  crewGear,
  damagePark,
  defenderCrews,
  makePark,
  manParapet,
  counterSilenced,
  rollDefenderEdge,
  runDuelRound,
  type Park,
} from "./duel";
import { rankingScore } from "../score";
import { SCRIPTS } from "../chronicle";
import { blendWallEdge, damageToIntegrity, wallHealth } from "./walls";
import { displaceCivilians, fallenValue, lootKind, lootShare, plunderGold, plunderResource, unbankedGold, unstored } from "./loot";

export interface BattleOptions {
  rng: Rng;
  warBonus?: boolean;
  battleId: string;
  tick: number;
  /** Harness-only override of LINE_HOLD, for sweeping the hold ratios (pass
   *  Infinity for both to get "every blow into the same arm until it is dead"). */
  lineHold?: LineHold;
  /** Harness-only override of YIELD.WALL_SHARE, for sweeping it. */
  yieldWallShare?: number;
}

export interface BattleOutcome {
  attacker: Player;
  defender: Player;
  report: BattleReport;
}

// ── Ram crews ───────────────────────────────────────────────────────────────

/** Who is on the beams, split by whether you raised them or bought them —
 *  because boiling oil kills the hired first, like everything else does. */
interface RamCrewBlock {
  merc: Record<Tier, number>;
  regular: Record<Tier, number>;
}

interface RamCrew {
  committed: Partial<Record<Arm, RamCrewBlock>>;
  total: number;
  /** Weighted by who is pushing — footmen do it best, archers barely at all. */
  effectiveness: number;
}

const emptyBlock = (): RamCrewBlock => ({
  merc: { light: 0, medium: 0, heavy: 0 },
  regular: { light: 0, medium: 0, heavy: 0 },
});

/**
 * Twenty pairs of hands per ram, drawn footmen first, then cavalry, then
 * archers — and SELLSWORDS BEFORE YOUR OWN at every rank. They are NOT in the
 * battle line (pushing a ram against a gate is not holding a shield wall), and
 * boiling oil scalds them where they stand. Once the wall is breached they drop
 * the beams and join the assault.
 *
 * The hired go on the beams first because they go first everywhere: it is the
 * one invariant the casualty model never breaks. Before this, ram crews were
 * drawn from regulars ONLY, so the single counter in the game that kills people
 * rather than machines could only ever kill your own.
 */
function assignRamCrew(p: Player, rams: number): RamCrew {
  const need = rams * RAM_CREW.TROOPS_PER_RAM;
  const committed: Partial<Record<Arm, RamCrewBlock>> = {};
  let left = need;
  let weighted = 0;
  let total = 0;

  const SRC = { footman: "footmen", archer: "archers", cavalry: "cavalry" } as const;
  for (const arm of RAM_CREW.PRIORITY) {
    if (left <= 0) break;
    const block = emptyBlock();
    for (const pool of ["merc", "regular"] as const) {
      for (const tier of ["light", "medium", "heavy"] as const) {
        if (left <= 0) break;
        const have = pool === "merc" ? p.army.mercenaries[SRC[arm]][tier] : p.army[SRC[arm]][tier];
        const take = Math.min(have, left);
        block[pool][tier] = take;
        left -= take;
        total += take;
        weighted += take * RAM_CREW.EFFECTIVENESS[arm];
      }
    }
    committed[arm] = block;
  }
  return { committed, total, effectiveness: total > 0 ? weighted / total : 1 };
}

// ── Resolution ──────────────────────────────────────────────────────────────

export function resolveBattle(
  attackerIn: Player,
  defenderIn: Player,
  mode: Exclude<AttackMode, "bombard">,
  opts: BattleOptions,
): BattleOutcome {
  const attacker = structuredClone(attackerIn);
  const defender = structuredClone(defenderIn);
  const rng = opts.rng;
  const war = !!opts.warBonus;
  const walls = mode !== "raid";
  const hasWall = walls && level(defender, "walls") > 0;
  const log: BattleLogEntry[] = [];
  const say = (
    round: number,
    phase: BattleLogEntry["phase"],
    text: string,
    extra: Partial<BattleLogEntry> = {},
  ) => log.push({ round, phase, text, ...extra });

  // ── Crews and engine parks ────────────────────────────────────────────────
  //
  // NOBODY DRAGS A SIEGE TRAIN TO A BREACH. If the masonry is already rubble
  // there is nothing for a ram to break and nothing for a ladder to climb, so
  // the attacker leaves the whole park at home and marches the host straight
  // in. That is not a small saving: with no rams there are no ram crews, so the
  // footmen who would have been on the beams — SELLSWORDS FIRST, taking the
  // screen's cushion with them — stand in the line instead.
  //
  // A raid never brings engines at all; this is the second case where they stay
  // behind, and it applies to castle attacks and revenge alike.
  const wallStanding = hasWall && defender.wallIntegrity > 0;
  const bringSiege = walls && wallStanding;
  const atkEngineers = bringSiege ? attacker.army.siegeEngineers + attacker.army.mercenaries.engineers : 0;
  const defEngineers = walls ? defender.army.siegeEngineers + defender.army.mercenaries.engineers : 0;
  const atkCrewed = bringSiege ? crewGear(attacker.army.siegeGear, atkEngineers) : emptySiegeGear();
  const defCrewed = walls ? defenderCrews(defender, defEngineers) : crewCountersEmpty();

  const atkPark = makePark<SiegeGearType>(atkCrewed, attacker.army.siegeGearIntegrity);
  const defPark = makePark<CounterType>(defCrewed, defender.army.siegeCounterIntegrity);
  // What every kind of engine had before a shot was fired — ENGINEER_RISK is
  // judged on how much of it the whole battle took.
  const atkParkBefore = parkHealth(atkPark);
  const defParkBefore = parkHealth(defPark);
  const defenderEdge = walls ? rollDefenderEdge(rng) : 0;

  /**
   * The muster roll, taken before a blow is struck.
   *
   * From the INPUT players, not the working copies, and before any phase runs —
   * this is what marched, and everything else in the report is measured against
   * it. A report listing only the dead cannot be read: 853 fallen is a rout or
   * a scratch depending on whether five thousand came or nine hundred.
   */
  const musterRoll = (p: Player, crewedGear: Record<SiegeGearType, number>, crewedCounters: Record<CounterType, number>, withEngineers = true): BattleForces => ({
    footmen: { ...p.army.footmen },
    archers: { ...p.army.archers },
    cavalry: { ...p.army.cavalry },
    mercFootmen: { ...p.army.mercenaries.footmen },
    mercArchers: { ...p.army.mercenaries.archers },
    mercCavalry: { ...p.army.mercenaries.cavalry },
    engineers: withEngineers ? p.army.siegeEngineers + p.army.mercenaries.engineers : 0,
    gear: { ...crewedGear },
    counters: { ...crewedCounters },
    wallLevel: level(p, "walls"),
    wallIntegrity: p.wallIntegrity,
    stamina: p.army.stamina,
    veterancy: veterancyBonus(p.army.experiencePoints),
  });
  const forces = {
    // The attacker brings a train and no wall of their own to speak of; the
    // defender brings a battery and the masonry.
    attacker: musterRoll(attackerIn, atkCrewed, crewCountersEmpty(), bringSiege),
    defender: musterRoll(defenderIn, emptySiegeGear(), defCrewed),
  };

  // Ram crews are committed before a shot is fired.
  const ramCrew = bringSiege ? assignRamCrew(attacker, atkCrewed.rams) : { committed: {}, total: 0, effectiveness: 1 };

  // ── Sides ─────────────────────────────────────────────────────────────────
  const atk = buildSide(attacker, {
    home: false,
    wallEdge: 0,
    war,
    // bringSiege, not walls: when the masonry is already rubble the TRAIN
    // stays home, and crews without a train have no business on the field —
    // they were marching to a breach for no reason and dying to sorties there.
    engineersPresent: bringSiege,
    ramCrew: ramCrew.committed,
    // BLOODLUST — the avenging side only. The defender never gets it, however
    // aggrieved they feel: it is bought by having been struck first.
    revenge: mode === "revenge",
  });
  const def = buildSide(defender, { home: true, wallEdge: 0, war, engineersPresent: walls });

  // ── The order of battle, as numbers ───────────────────────────────────────
  // One record per step, for the chronicle. `open()` is taken before a step
  // and `step()` after it: the dead are read off the ledgers, never restated.
  const steps: BattleStep[] = [];
  type Ledgers = { a: Side["losses"]; d: Side["losses"] };
  const open = (): Ledgers => ({ a: { ...atk.losses }, d: { ...def.losses } });
  const deadSince = (now: Side["losses"], then: Side["losses"]) => ({
    regulars: lineLosses(now) - lineLosses(then) + (now.engineers - then.engineers),
    hired: now.mercenaries - then.mercenaries,
  });
  const step = (key: BattleStep["key"], from: Ledgers, n: Record<string, number> = {}, more: Partial<BattleStep> = {}) => {
    steps.push({ key, attacker: deadSince(atk.losses, from.a), defender: deadSince(def.losses, from.d), n, ...more });
  };

  let wallIntegrity = hasWall ? defender.wallIntegrity : 0;
  const wallHp = hasWall ? wallHealth(defender) : 0;
  let wallDamage = 0;

  // Ladders the Fork Poles pushed off in this attack. They are not broken —
  // the besieger keeps them — but they carry nobody over today.
  let laddersPushed = 0;
  const refreshWall = () => {
    if (!hasWall) return { blendedEdge: 0, grappled: 0, laddered: 0, towered: 0, unaided: 0 };
    const troops = headcount(atk);
    const standing = { ...atkPark.crewed, ladders: atkPark.crewed.ladders - laddersPushed };
    const esc = blendWallEdge(defender, troops, standing, atkPark.integrity);
    // A wall that has been battered shelters proportionally less.
    setWallEdge(def, esc.blendedEdge * wallIntegrity);
    return esc;
  };
  let escalade = refreshWall();

  // ── Holding the line ──────────────────────────────────────────────────────
  // See LINE_HOLD. One rule for raid, castle attack and revenge alike.
  const hold: LineHold = opts.lineHold ?? {
    cavalry: LINE_HOLD.CAVALRY,
    footmen: LINE_HOLD.FOOTMEN,
    footmenVsCavalry: LINE_HOLD.FOOTMEN_VS_CAVALRY,
    cavalryVsFootmen: LINE_HOLD.CAVALRY_VS_FOOTMEN,
  };

  // ── Battlefield yield ─────────────────────────────────────────────────────
  // A defender who plainly cannot make a fight of it lays down arms. Revenge
  // offers no such mercy — it is the one attack that always draws blood, and
  // therefore the only answer to a player who turtles behind repeated yields.
  // The whole worth of a host — what it can deal AND what it can take. Either
  // half alone rates an army by an accident of its build; see WORTH_ADVANTAGE.
  const worth = (s: Side) => totalPower(s) + totalHealth(s);
  // The wall is weighed at YIELD.WALL_SHARE of its edge for this one question,
  // then put back: it protects in full in whatever fight follows.
  const wallEdgeNow = hasWall ? escalade.blendedEdge * wallIntegrity : 0;
  setWallEdge(def, wallEdgeNow * (opts.yieldWallShare ?? YIELD.WALL_SHARE));
  const defWorth = worth(def);
  setWallEdge(def, wallEdgeNow);
  const outmatched = worth(atk) > YIELD.WORTH_ADVANTAGE * defWorth;
  const beatenDown = defender.army.stamina < (war ? STAMINA.MERCY_FLOOR_WAR : STAMINA.MERCY_FLOOR);
  const yielded = mode !== "revenge" && (outmatched || beatenDown);

  let victor: "attacker" | "defender" = "defender";
  /** Share of the health each side marched in with that it gave up. The whole
   *  verdict is a comparison of these two numbers — see the note where they are
   *  computed. Zero on a yield: nobody fought. */
  let lostShare = { attacker: 0, defender: 0 };
  let rounds = 0;
  let aDealt = 0;
  let dDealt = 0;
  // The same damage, weighted by WHICH ARM did it — see STAMINA.DRAIN_RATE.
  // Only the drain reads these; `aDealt` stays the honest raw total.
  let aTiring = 0;
  let dTiring = 0;
  const atkToughness = totalHealth(atk);
  const defToughness = totalHealth(def);
  // What each side brought, priced as it stood at the muster — the two numbers
  // the whole battle is judged on. See `muster` in model.ts for why the closing
  // price will not do.
  const atkMuster = muster(atk);
  const defMuster = muster(def);
  let sortied = false;
  let ramCrewJoined = false;

  // What the trebuchets landed on the wall in the duel — aimed there by the
  // besieger's list, or strayed onto it from the Battlements. It is added to
  // the rams' work when the wall is reckoned.
  let trebOnWall = 0;
  let trebStrays = 0;

  // A SURRENDER IS NOT A FIGHT. Nobody dies on either side — no regulars, no
  // sellswords, no crews — no engine fires, nobody tires and nothing is left on
  // the field to strip. The attacker takes the stores (at the surrender rate,
  // see loot.ts) and that is all a surrender costs.
  if (yielded) {
    victor = "attacker";
    say(0, "prelude",
      beatenDown
        ? `${defender.name}'s army is spent — stamina ${defender.army.stamina}/${STAMINA.MAX}. They lay down arms rather than be cut apart.`
        : `${defender.name} weighs the odds and lays down arms. The host is far too strong to face.`,
      { tone: "neutral" });
    say(0, "prelude", "Not a blow is struck, and not a man falls on either side.", {
      defenderRegulars: 0,
      tone: "neutral",
    });
  }

  // ── The exchange ──────────────────────────────────────────────────────────
  // ONE pass down the order of battle. Not "round one" — the whole battle.
  //
  // A battle used to run up to ten rounds and end when somebody broke, which
  // made a single attack a decisive engagement. It isn't one. An empire draws
  // 288 action turns a day and an attack costs ten, so a serious aggressor
  // throws twenty-odd strikes at the same target — the campaign is the unit of
  // war, and a strike is one exchange inside it. Everything that used to be
  // decided by grinding through rounds is now decided by coming back tomorrow.
  if (!yielded) {
    const round = 1;
    rounds = 1;
    const aLuck = luck(rng, LUCK_SWING);
    const dLuck = luck(rng, LUCK_SWING);
    const beforeA = { ...atk.losses };
    const beforeD = { ...def.losses };

    // Phase 0 — the engine duel.
    if (walls) {
      // The parapet is worked by the garrison's own troops — everyone but the
      // archers — and they go on to fight afterwards. See PARAPET.
      const hands = hasWall ? armHeads(def, "footman") + armHeads(def, "cavalry") : 0;
      const parapet = manParapet(defender, level(defender, "walls"), hands, atkPark.crewed);
      const duel = runDuelRound({
        attacker, defender, atkPark, defPark, war, defenderEdge, pots: parapet.fire_pots,
        barrage: {
          order: ranked(attacker.army.trebuchetOrder, TREBUCHET_ORDER),
          wallRoom: hasWall ? wallIntegrity * wallHp : 0,
          luck: aLuck,
        },
      });
      trebOnWall = duel.wallDamage;
      trebStrays = duel.strayWall;
      for (const note of duel.notes) say(round, "counter-duel", note, { tone: "neutral" });
      const duelN: Record<string, number> = {
        pots: duel.pots,
        burntTowers: duel.burnt.siege_towers ?? 0,
        burntRams: duel.burnt.rams ?? 0,
      };
      if (duel.pots > 0 || Object.keys(duel.gearDamage).length > 0 || Object.keys(duel.counterDamage).length > 0) {
        step("duel", open(), duelN, {
          gearDamage: duel.gearDamage,
          gearBroken: duel.gearBroken,
          counterDamage: duel.counterDamage,
          countersBroken: duel.countersBroken,
        });
      }

      // ── The climb ───────────────────────────────────────────────────────
      // Whoever is on a rope, a ladder or a tower that survived the duel is
      // going over. FORK POLES push ladders off: nobody on a pushed ladder
      // gets over and a share of them die in the fall. ROCKS kill men on the
      // ropes, and the rest of the rope party still makes the top. Neither
      // tool, nor the rope and ladder crews, is ever hurt.
      const climb = refreshWall();
      const ladders = atkPark.crewed.ladders;
      laddersPushed = Math.min(parapet.forkpoles, ladders);
      const thrownOff = ladders > 0 ? climb.laddered * (laddersPushed / ladders) : 0;
      const fallen = Math.round(thrownOff * PARAPET.PUSHED_KILLED);
      const rocks = Math.min(parapet.rocks, Math.ceil(climb.grappled) * PARAPET.ROCKS_PER_KILL);
      const stoned = Math.floor(rocks / PARAPET.ROCKS_PER_KILL);
      if (rocks > 0) {
        defPark.crewed.rocks -= rocks;
        defPark.destroyed.rocks = (defPark.destroyed.rocks ?? 0) + rocks;
      }
      const climbFrom = open();
      if (laddersPushed > 0 || rocks > 0) {
        const before = totalCasualties(atk.losses);
        fellHeads(atk, fallen + stoned);
        const dead = totalCasualties(atk.losses) - before;
        if (laddersPushed > 0) {
          say(round, "counter-duel",
            `Their fork poles push ${laddersPushed} of our ${ladders} ladders off the wall — ${Math.round(thrownOff)} troops are thrown back to the foot of it.`,
            { tone: "bad" });
        }
        if (rocks > 0) {
          say(round, "counter-duel", `${rocks} rocks come down on the troops climbing our ropes.`, { tone: "bad" });
        }
        say(round, "counter-duel", `${dead} of ours are killed in the climb.`, { tone: "bad" });
      }
      const tackle = atkPark.crewed.ropes + ladders + atkPark.crewed.siege_towers;
      if (hasWall && (tackle > 0 || laddersPushed > 0 || rocks > 0)) {
        const over = refreshWall();
        step("climb", climbFrom, {
          ladders, laddersPushed, thrownOff: Math.round(thrownOff), rocks,
          grappled: Math.round(over.grappled), laddered: Math.round(over.laddered), towered: Math.round(over.towered),
          host: headcount(atk),
        });
      }

      // Boiling Oil is poured on the men pushing the rams — never more of it
      // than it takes to reach the cap, only what the garrison had hands to
      // pour, and every cauldron poured is spent.
      const oil = parapet.boiling_oil;
      if (oil > 0 && ramCrew.total > 0 && atkPark.crewed.rams > 0 && !ramCrewJoined) {
        defPark.crewed.boiling_oil -= oil;
        defPark.destroyed.boiling_oil = (defPark.destroyed.boiling_oil ?? 0) + oil;
        const oilFrom = open();
        const scalded = rollCount(rng, ramCrew.total,
          Math.min(COUNTER_DUEL.OIL_SCALD_CAP, COUNTER_DUEL.OIL_SCALD_PER_CAULDRON * oil));
        if (scalded > 0) {
          // Take them out of the committed crew, not just off the tally —
          // otherwise applyLosses hands them back at the end and the report
          // claims deaths the attacker never actually paid for.
          burnRamCrew(atk, ramCrew, scalded);
        }
        say(round, "counter-duel",
          `${oil} cauldron${oil === 1 ? "" : "s"} of boiling oil come over the parapet — ${scalded} of our ram crew are scalded from the beams.`,
          { tone: "bad" });
        step("oil", oilFrom, { cauldrons: oil, rams: atkPark.crewed.rams });
      }
      escalade = refreshWall();
    }

    // Phase 1 — the walls.
    if (walls) {
      const atkSiege = siegeBonusPool(attacker, war);
      if (hasWall && wallIntegrity > 0) {
        // A ram with nobody left on its beams does not swing: the share of
        // the pushers still standing is the share of the rams still working.
        const pushersWanted = atkPark.crewed.rams * RAM_CREW.TROOPS_PER_RAM;
        const pushing = pushersWanted > 0 ? Math.min(1, ramCrew.total / pushersWanted) : 0;
        const ramDmg =
          atkPark.crewed.rams * pushing * SIEGE_GEAR.rams.power * atkPark.integrity.rams *
          effectiveness("rams", "walls") * ramCrew.effectiveness * RAM_CREW.WALL_MULTIPLIER *
          atkSiege * aLuck;
        // The trebuchets' share was settled in the duel, where their list is
        // read: a trebuchet throws its stone at one thing.
        const trebDmg = trebOnWall;
        const applied = Math.min(wallIntegrity * wallHp, ramDmg + trebDmg);
        if (applied > 0) {
          wallDamage += applied;
          wallIntegrity = Math.max(0, wallIntegrity - damageToIntegrity(defender, applied));
          say(round, "walls",
            `The engines work the wall — ${Math.round(applied).toLocaleString("en-US")} damage, ${Math.round(wallIntegrity * 100)}% left standing.`,
            { tone: "neutral" });
          const ramShare = ramDmg / (ramDmg + trebDmg);
          step("wall", open(), {
            damage: Math.round(applied),
            byRams: Math.round(applied * ramShare),
            byTrebuchets: Math.round(applied * (1 - ramShare)),
            byStrays: Math.round(Math.min(trebStrays, applied * (1 - ramShare))),
            standing: Math.round(wallIntegrity * 100),
          });
        }
        escalade = refreshWall();
      }

      // ── The bolt-throwers: engines that hurt men rather than masonry ────
      //
      // BALLISTAE shoot the garrison. Each Hoarding shelters it from a share
      // of one of them, and the fire the timber stops lands on the timber.
      const defSiege = siegeBonusPool(defender, war);
      const ballistae = atkPark.crewed.ballistae;
      const ballistaFire =
        ballistae * SIEGE_GEAR.ballistae.power * atkPark.integrity.ballistae *
        boltDelivery(attacker) * SIEGE_FIRE.BALLISTA * atkSiege * aLuck * COMBAT_TEMPO;
      // SPRINGALDS shoot the host, and harder the more wall they stand on. Both
      // volleys are read before either lands.
      const fromWall = hasWall ? Math.max(0, wallIntegrity) : 0;
      const springaldFire = counterSilenced(defPark, "springalds")
        ? 0
        : defPark.crewed.springalds * SIEGE_COUNTERS.springalds.power * defPark.integrity.springalds *
          boltDelivery(defender) *
          (SIEGE_FIRE.BALLISTA + (SIEGE_FIRE.SPRINGALD_ON_WALL - SIEGE_FIRE.BALLISTA) * fromWall) *
          defSiege * dLuck * COMBAT_TEMPO;

      const boltsFrom = open();
      const boltsN: Record<string, number> = {
        ballistae, springalds: springaldFire > 0 ? defPark.crewed.springalds : 0, onTimber: 0, tornHoardings: 0,
      };
      if (ballistaFire > 0) {
        const sheltered = Math.min(ballistae, HOARDING.BALLISTAE_SHELTERED * defPark.crewed.hoardings);
        const stopped = ballistaFire * (sheltered / ballistae);
        if (stopped > 0) {
          const torn = damagePark(defPark, "hoardings", stopped, SIEGE_COUNTERS.hoardings.health);
          boltsN.onTimber = Math.round(stopped);
          boltsN.tornHoardings = torn;
          boltsN.shelteredPct = Math.round((sheltered / ballistae) * 100);
          say(round, "walls",
            torn > 0
              ? `Their hoardings take the bolts meant for the garrison — and ${torn} spans of it are shot to splinters.`
              : `Their hoardings take ${Math.round((sheltered / ballistae) * 100)}% of our ballista fire on the timber.`,
            { tone: "neutral" });
        }
        aDealt += ballistaFire - stopped;
        spreadDamage(def, ballistaFire - stopped);
      }
      if (springaldFire > 0) {
        dDealt += springaldFire;
        spreadDamage(atk, springaldFire);
        say(round, "walls", `Their Springalds rake the host from the wall.`, { tone: "bad" });
      }
      if (ballistaFire > 0 || springaldFire > 0) step("bolts", boltsFrom, boltsN);
    }

    /**
     * Tell what a phase just did.
     *
     * The three melee phases used to resolve in SILENCE: archers, cavalry and
     * the footman clash between them account for most of the dead in any
     * battle, and the log jumped from the wall straight to the aftermath. The
     * losses table gave you totals with no account of where they came from —
     * which arm broke, whether the charge landed, whether your archers were
     * shooting at a parapet. The whole point of a report is the telling.
     *
     * Reads the loss ledgers before and after, so it reports what ACTUALLY
     * happened rather than restating the damage numbers that went in.
     */
    const phaseReport = (
      phase: BattleLogEntry["phase"],
      openA: Side["losses"],
      openD: Side["losses"],
      say_: (aFell: number, dFell: number) => string | null,
    ) => {
      const aFell = totalCasualties(atk.losses) - totalCasualties(openA);
      const dFell = totalCasualties(def.losses) - totalCasualties(openD);
      const text = say_(aFell, dFell);
      if (!text) return;
      say(round, phase, text, {
        attackerRegulars:
      lineLosses(atk.losses) - lineLosses(openA) + (atk.losses.engineers - openA.engineers),
        defenderRegulars: lineLosses(def.losses) - lineLosses(openD),
        tone: dFell > aFell ? "good" : aFell > dFell ? "bad" : "neutral",
      });
    };

    // Phase 2 — archers. The wall's only effect on them is the defenders' edge.
    const aArrow = armPower(atk, "archer") * aLuck;
    const dArrow = armPower(def, "archer") * dLuck;
    aDealt += aArrow;
    dDealt += dArrow;
    aTiring += aArrow * STAMINA.DRAIN_RATE.archer;
    dTiring += dArrow * STAMINA.DRAIN_RATE.archer;
    const arrowsFrom = open();
    const preArrowA = arrowsFrom.a;
    const preArrowD = arrowsFrom.d;
    // The garrison shoots DOWN, for as long as there is a wall to shoot from.
    const onWall = hasWall ? MATCHUP.ARCHERS_ON_WALL * Math.max(0, wallIntegrity) : 0;
    spreadDamage(def, aArrow, archersVs(0));
    spreadDamage(atk, dArrow, archersVs(onWall));
    if (aArrow + dArrow > 0) step("archers", arrowsFrom, { fromWall: hasWall && wallIntegrity > 0 ? 1 : 0 });
    phaseReport("archers", preArrowA, preArrowD, (aFell, dFell) => {
      if (aFell + dFell === 0) return null;
      // Keyed on STANDING masonry, not on wall level: a garrison behind
      // rubble is not "behind stone", and saying so misread every breach
      // assault. (The archer gate itself reads 1 in every case now — the
      // wall's edge does the work — so it cannot key this branch.)
      const shooting = hasWall && wallIntegrity > 0
        ? "Our bowmen loose at the parapet, and theirs shoot down from behind stone"
        : hasWall
          ? "The wall is rubble — the volleys go out across the breach"
          : "The volleys go out across the open";
      return `${shooting} — ${dFell} of theirs fall to arrows, ${aFell} of ours.`;
    });

    /**
     * One aimed step of the line — the cavalry, then the footmen. Each side's
     * arm strikes down its order with LINE_HOLD deciding who meets it, and
     * both holds and both blows are read before either lands.
     */
    const lineStep = (
      arm: "cavalry" | "footman",
      order: Arm[],
      tale: (aBlow: number, dBlow: number, aFell: number, dFell: number) => string,
    ) => {
      const aBlow = armPower(atk, arm) * aLuck;
      const dBlow = armPower(def, arm) * dLuck;
      aDealt += aBlow;
      dDealt += dBlow;
      aTiring += aBlow * STAMINA.DRAIN_RATE[arm];
      dTiring += dBlow * STAMINA.DRAIN_RATE[arm];
      const openA = { ...atk.losses };
      const openD = { ...def.losses };
      const aShares = lineShares(atk, def, arm, hold);
      const dShares = lineShares(def, atk, arm, hold);
      const lethal = lineVs(arm, mode === "raid", walls);
      const lineFrom: Ledgers = { a: openA, d: openD };
      strike(def, aBlow, aShares, order, true, lethal);
      strike(atk, dBlow, dShares, order, true, lethal);
      if (aBlow + dBlow > 0) {
        step(arm === "cavalry" ? "cavalry" : "footmen", lineFrom, {
          attackers: armHeads(atk, arm) > 0 || aBlow > 0 ? 1 : 0,
          defenders: dBlow > 0 ? 1 : 0,
          atBreach: walls && !(hasWall && wallIntegrity > WALL_BREACH_PIVOT) ? 1 : 0,
          ramCrewsJoined: arm === "footman" && ramCrewJoined ? 1 : 0,
        });
      }
      phaseReport(arm === "cavalry" ? "cavalry" : "footmen", openA, openD, (aFell, dFell) =>
        aFell + dFell === 0 ? null : tale(aBlow, dBlow, aFell, dFell),
      );
    };

    // Phase 3 — cavalry. Engineers are never a target for a charge.
    lineStep("cavalry", CAVALRY_ORDER, (aCav, dCav, aFell, dFell) => {
      if (aCav <= 0 && dCav > 0) return `We field no horse — their riders come through us and ${aFell} fall.`;
      if (dCav <= 0 && aCav > 0) return `Our horse charge an enemy with none of their own — ${dFell} ridden down.`;
      return `The horse meet in the centre — ${dFell} of theirs go down, ${aFell} of ours.`;
    });

    // Phase 4 — the lines meet. Ram crews drop the beams at a breach.
    if (walls && !ramCrewJoined && ramCrew.total > 0 && wallIntegrity <= WALL_BREACH_PIVOT) {
      ramCrewJoined = true;
      returnRamCrew(atk, ramCrew);
      say(round, "footmen", `The gate is broken — the ram crews take up their arms and join the assault.`, {
        tone: "good",
      });
    }
    lineStep("footman", FOOTMEN_ORDER, (_aFoot, _dFoot, aFell, dFell) => {
      const where = hasWall && wallIntegrity > WALL_BREACH_PIVOT ? "at the foot of the wall" : "in the breach";
      return `${walls ? `The lines meet ${where}` : "The lines meet"} — ${dFell} of theirs cut down, ${aFell} of ours.`;
    });

    // ── The crews ─────────────────────────────────────────────────────────
    // ENGINEER_RISK — for PROJECTILES: any kind of engine that the duel and the
    // wall step took a tenth of the health of costs a share of the crews that
    // manned it, three times the share with no army to speak of around them.
    // Settled before the sally, which kills crews its own way.
    if (walls) {
      const aCrews = crewsKilled(rng, atkParkBefore, atkPark, (t) => SIEGE_GEAR[t].crew, crewsCovered(attackerIn));
      const dCrews = crewsKilled(rng, defParkBefore, defPark, (t) => SIEGE_COUNTERS[t].crew, crewsCovered(defenderIn));
      const aBefore = atk.engineers + atk.mercEngineers;
      const dBefore = def.engineers + def.mercEngineers;
      const crewsFrom = open();
      if (aCrews > 0) killEngineers(atk, aCrews);
      if (dCrews > 0) killEngineers(def, dCrews);
      const aDead = aBefore - (atk.engineers + atk.mercEngineers);
      const dDead = dBefore - (def.engineers + def.mercEngineers);
      if (aDead + dDead > 0) {
        say(round, "counter-duel",
          `Engines broken, and the men at them with them — ${aDead} of our engineers are dead at their posts, ${dDead} of theirs.`,
          { tone: dDead > aDead ? "good" : "bad" });
        step("crews", crewsFrom);
      }
    }

    // Phase 5 — the sortie. See `sallyFires` and `runSally`, which a
    // bombardment shares. Never in a REVENGE: an answering strike comes with
    // everything the avenger has and expects the gates to stay shut — a
    // garrison that has already provoked one does not then ride out to meet it.
    if (mode !== "revenge" && sallyFires(defender, hasWall, atk, def)) {
      sortied = true;
      const sallyFrom = open();
      const sallyOrder = defender.army.sallyOrder ?? "both";
      const sally = runSally(atk, def, atkPark, hold, aLuck, dLuck, sallyOrder, attacker.army.archerOrder);
      step("sally", sallyFrom, { broke: sally.broke ? 1 : 0, enginesWrecked: sally.wrecked, aim: Object.keys(SALLY_ORDERS).indexOf(sallyOrder), fellBack: sally.fellBack ? 1 : 0 });
      aTiring += sally.aTiring;
      dTiring += sally.dTiring;
      say(round, "sortie", sally.text, {
        attackerRegulars: sally.attackerRegulars,
        defenderRegulars: sally.defenderRegulars,
        tone: sally.broke ? "bad" : "good",
      });
    }

    // ── Who held the field ──────────────────────────────────────────────────
    //
    // Whoever gave up less of what they brought. Both sides are measured as a
    // SHARE of their own muster, so a small host that trades well beats a big
    // one that trades badly, and neither side wins for merely being large.
    //
    // Worth knowing what this quietly is: A wins when
    //     lostShare(A) < lostShare(B)  ⟺  power(A)·health(A) > power(B)·health(B)
    // — power × health, the square law. Doubling an army doubles both terms and
    // so quadruples its worth, and a lopsided build (all archers, all footmen)
    // scores below a mixed one of the same cost. None of that is special-cased;
    // it falls out of measuring proportional loss.
    //
    // A tie goes to the DEFENDER, who is already standing on the ground.
    const aLostShare = healthLostShare(atk, atkMuster);
    const dLostShare = healthLostShare(def, defMuster);
    lostShare = { attacker: aLostShare, defender: dLostShare };
    const wiped = headcount(def) === 0;
    victor = wiped || dLostShare > aLostShare ? "attacker" : "defender";

    const aReg = regularsLost(atk.losses) - regularsLost(beforeA as never);
    const dReg = regularsLost(def.losses) - regularsLost(beforeD as never);
    say(round, "aftermath",
      `The lines draw apart. We gave up ${pct(aLostShare, 1)}% of the host we brought; they gave up ${pct(dLostShare, 1)}%.`,
      { attackerRegulars: aReg, defenderRegulars: dReg, tone: dReg > aReg ? "good" : "bad" });
    say(round, "aftermath",
      wiped
        ? "Nothing of theirs is left standing — the field is ours."
        : victor === "attacker"
          ? "They gave up more than we did. The field is ours."
          : "We gave up as much as they did or more. We withdraw and leave them the ground.",
      { tone: victor === "attacker" ? "good" : "bad" });
  }

  // ── Aftermath ─────────────────────────────────────────────────────────────
  applyLosses(attacker, atk, ramCrew, ramCrewJoined, bringSiege);
  applyLosses(defender, def, null, false, walls);
  if (hasWall) defender.wallIntegrity = Math.max(0, wallIntegrity);

  // ── Stripping the dead ────────────────────────────────────────────────────
  //
  // Whoever holds the ground walks it afterwards and strips the fallen — the
  // enemy's and their own alike. Read HERE, immediately after the losses are
  // written back and deliberately before the mercenary cascade and the field
  // hospital: sellswords paid off for want of an officer rode away alive, and
  // ones the surgeons saved are alive too. Neither is lying there to be looted.
  //
  // This is not loot. It comes off bodies rather than out of storehouses, it is
  // not capped or size-scaled or halved on a surrender, and it does not care
  // which mode was fought — so a REVENGE, which carries nothing home by design,
  // still pays for the armour of the men it killed. See SALVAGE.
  const atkFell = fallenValue(attackerIn, attacker);
  const defFell = fallenValue(defenderIn, defender);
  const salvage = {
    gold: Math.floor((atkFell.gold + defFell.gold) * SALVAGE.GOLD_SHARE),
    ore: Math.floor((atkFell.ore + defFell.ore) * SALVAGE.ORE_SHARE),
  };
  const victorSide = victor === "attacker" ? attacker : defender;
  victorSide.gold += salvage.gold;
  victorSide.resources.ore += salvage.ore;
  if (salvage.gold > 0 || salvage.ore > 0) {
    say(rounds, "aftermath",
      `${victor === "attacker" ? "Our" : "Their"} people walk the field and strip the fallen — ${salvage.gold.toLocaleString("en-US")} gold and ${salvage.ore.toLocaleString("en-US")} ore off the dead of both sides.`,
      { tone: victor === "attacker" ? "good" : "bad" });
  }

  // Engines: what the battle wrecked.
  const gearLost: Partial<Record<SiegeGearType, number>> = { ...atkPark.destroyed };
  writeBackPark(attacker.army.siegeGear, attacker.army.siegeGearIntegrity, atkPark);
  writeBackPark(defender.army.siegeCounters, defender.army.siegeCounterIntegrity, defPark);
  // A beaten besieger marches home WITH the train: defeat forfeits nothing.

  // Stamina scales with damage DEALT — swinging hard tires an army, standing
  // in a shield wall absorbing blows does not.
  // Drain IS the fraction of the enemy you got through, on the stamina scale,
  // scaled by the one rate that governs how tiring a war is. No separate
  // ceiling per side — the work done is the cost. See STAMINA.DRAIN_RATE.
  // `tiring` is the damage already weighted per arm, so the rate is baked in.
  const drain = (tiring: number, toughness: number) =>
    toughness <= 0 ? 0 : Math.round(Math.min(STAMINA.MAX, STAMINA.MAX * (tiring / toughness)));
  const aDrain = drain(aTiring, defToughness);
  const dDrain = drain(dTiring, atkToughness);
  attacker.army.stamina = Math.max(0, attacker.army.stamina - aDrain);
  defender.army.stamina = Math.max(0, defender.army.stamina - dDrain);

  // Civilians flee a sacked town — separate from, and compounding with, the
  // peasant scattering that follows at dawn if the garrison is now too thin.
  let displaced = 0;
  if (victor === "attacker") displaced = displaceCivilians(rng, defender, mode, yielded);

  // Loot. Raids take goods; castle attacks take gold; revenge takes nothing.
  // War does not change WHAT is taken, only how much — the share goes to 100%
  // of whatever was left outside the vault.
  const loot: BattleReport["loot"] = { gold: 0, resources: { food: 0, wood: 0, stone: 0, ore: 0 } };
  const kind = victor === "attacker" ? lootKind(mode) : "none";
  if (kind !== "none") {
    const share = lootShare(rng, mode, yielded, atk.startPower, def.startPower, war);
    if (kind === "goods") {
      for (const r of ["food", "wood", "stone", "ore"] as const) {
        const take = Math.floor(unstored(defender, r) * share);
        plunderResource(defender, r, take);
        attacker.resources[r] += take;
        loot.resources[r] = take;
      }
    } else {
      const take = Math.floor(unbankedGold(defender) * share);
      plunderGold(defender, take);
      attacker.gold += take;
      loot.gold = take;
    }
  }

  // ── Experience ────────────────────────────────────────────────────────────
  //
  // A ledger: paid for the men you killed, docked the share of your veterans
  // who fell. See the EXPERIENCE block in battleBalance.ts.
  //
  // A SURRENDER PAYS NOTHING, to either side. Nobody fought, so nobody learned
  // — and it closes the obvious farm, since a beaten target yields again and
  // again once their stamina is under the mercy floor.
  const aRegKilled = regularsLost(def.losses);
  const dRegKilled = regularsLost(atk.losses);
  const aXpBefore = attacker.army.experiencePoints;
  const dXpBefore = defender.army.experiencePoints;
  const aSiegeBefore = attacker.army.siegeExperiencePoints;
  const dSiegeBefore = defender.army.siegeExperiencePoints;
  // Who fell, split between the green and the seasoned as they stood in the
  // ranks. The recruits among them come off the rolls whoever won.
  const aFell = buryTheFallen(attackerIn.army, attacker.army);
  const dFell = buryTheFallen(defenderIn.army, defender.army);

  if (!yielded) {
    const aScore = rankingScore(attackerIn);
    const dScore = rankingScore(defenderIn);
    // Each side reads the ladder from its OWN doorstep: how much bigger was the
    // other one? Punching up and repelling somebody bigger pay the same way,
    // and crushing a minnow costs you whichever end of it you were on.
    const aMatch = matchupMultiplier(dScore / Math.max(1, aScore), mode);
    const dMatch = matchupMultiplier(aScore / Math.max(1, dScore), mode);

    const aWon = victor === "attacker";
    // Casualties, not kills-of-regulars: sellswords count toward the base rate
    // for both sides. Only the ATTACKER is then paid again, and only for the
    // VETERANS among them. A defender paid for regulars could be fed an army
    // to slaughter; an attacker paid for recruits could be fed cheap levies.
    const aInflicted = totalCasualties(def.losses);
    const dInflicted = totalCasualties(atk.losses);

    const aGross =
      (aInflicted * EXPERIENCE.PER_CASUALTY + dFell.veterans * EXPERIENCE.ATTACKER_PER_VETERAN) *
      aMatch *
      (aWon ? EXPERIENCE.WON_ATTACK : EXPERIENCE.LOST) *
      luck(rng, EXPERIENCE.LUCK);
    const dGross =
      dInflicted *
      EXPERIENCE.PER_CASUALTY *
      dMatch *
      (aWon ? EXPERIENCE.LOST : EXPERIENCE.WON_DEFENCE) *
      luck(rng, EXPERIENCE.LUCK);

    attacker.army.experiencePoints = settleLedger(aXpBefore, aGross, aFell.veterans, veteransOf(attackerIn.army));
    defender.army.experiencePoints = settleLedger(dXpBefore, dGross, dFell.veterans, veteransOf(defenderIn.army));

    // The ENGINEERS keep their own ledger, run on exactly the same rules as the
    // battle line's. Only in fights that had engines in them; a raid teaches an
    // engineer nothing because they were not there.
    if (walls) {
      attacker.army.siegeExperiencePoints = siegeLedger(
        aSiegeBefore,
        attackerIn.army.siegeEngineers,
        def.losses.engineers,
        atk.losses.engineers,
        aMatch,
        aWon ? EXPERIENCE.WON_ATTACK : EXPERIENCE.LOST,
      );
      defender.army.siegeExperiencePoints = siegeLedger(
        dSiegeBefore,
        defenderIn.army.siegeEngineers,
        atk.losses.engineers,
        def.losses.engineers,
        dMatch,
        aWon ? EXPERIENCE.LOST : EXPERIENCE.WON_DEFENCE,
      );
    }
  }

  // The cascade: sellswords serve under the regulars of their own arm, and the
  // ones who no longer have anybody to serve under are paid off and ride away.
  // Kill three regulars, cost them four soldiers.
  if (MERCENARIES.DISBAND_ON_REGULAR_LOSS) {
    atk.losses.mercenariesDisbanded = settleMercenaries(attacker);
    def.losses.mercenariesDisbanded = settleMercenaries(defender);
  }

  // MEDICINE — the field hospital, and BOTH sides get one at their own research
  // level. It used to be the defender's alone, on the reasoning that a hospital
  // works where your surgeons and stores are; but an army that marches carries
  // its surgeons with it, and a field nobody can use on the attack is half a
  // field. Run AFTER the cascade above so the surgeons never spend grain on a
  // man who has nobody left to command him. See the MEDICINE block in
  // balance.ts for the two-budget rule.
  const surgeons = (p: Player, side: Side) => {
    const h = fieldHospital(p, side.mercFallen, researchLevel(p, "medicine"));
    // The ledger must show who is STILL DEAD, not who fell. Anyone the surgeons
    // carried off is standing in the muster again, and a report that counted
    // them as casualties would tell both empires a battle cost more than it
    // did — the losses and the surviving army would simply disagree.
    const LOSS_LINE = { footman: "footmen", archer: "archers", cavalry: "cavalry" } as const;
    for (const arm of ["footman", "archer", "cavalry"] as const) {
      side.losses[LOSS_LINE[arm]] = Math.max(0, side.losses[LOSS_LINE[arm]] - h.regularsByArm[arm]);
    }
    side.losses.engineers = Math.max(0, side.losses.engineers - h.regularEngineers);
    side.losses.mercenaries = Math.max(0, side.losses.mercenaries - h.hired);
    return h;
  };
  const atkHospital = surgeons(attacker, atk);
  const defHospital = surgeons(defender, def);
  const tale = (who: string, h: ReturnType<typeof surgeons>, tone: "good" | "bad") => {
    if (h.recovered <= 0) return;
    const bits: string[] = [];
    if (h.regulars > 0) bits.push(`${h.regulars} of ${who === "Our" ? "our own" : "their own"}`);
    if (h.hired > 0) bits.push(`${h.hired} sellsword${h.hired === 1 ? "" : "s"}`);
    say(rounds, "aftermath",
      `${who === "Our" ? "Our" : "Their"} surgeons work through the night — ${bits.join(" and ")} carried off the field alive for ${h.foodSpent.toLocaleString("en-US")} food.`,
      { tone });
  };
  tale("Our", atkHospital, "good");
  tale("Their", defHospital, "bad");

  if (victor === "attacker") {
    attacker.battlesWon += 1;
    defender.battlesLost += 1;
  } else {
    attacker.battlesLost += 1;
    defender.battlesWon += 1;
  }

  const report: BattleReport = {
    id: opts.battleId,
    tick: opts.tick,
    attackerId: attacker.id,
    attackerName: attacker.name,
    defenderId: defender.id,
    defenderName: defender.name,
    mode,
    rounds,
    victor,
    yielded,
    yieldReason: yielded ? (beatenDown ? "spent" : "outmatched") : undefined,
    // Rolled last, so it cannot disturb a single die of the battle itself.
    script: Math.min(SCRIPTS - 1, Math.floor(rng() * SCRIPTS)),
    attackerLosses: toUnitLosses(atk.losses),
    defenderLosses: toUnitLosses(def.losses),
    regularsKilled: { attacker: aRegKilled, defender: dRegKilled },
    civiliansDisplaced: displaced,
    wallIntegrityDamage: wallHp > 0 ? wallDamage / wallHp : 0,
    // The figure the whole battle turns on, surfaced instead of left buried in
    // a sentence. The report used to state the verdict and give the reader no
    // way to check it — you were told who won but not by how much, and the rule
    // ("whoever gave up the smaller SHARE of what they brought") was invisible.
    healthLostShare: lostShare,
    forces,
    after: {
      attacker: musterRoll(attacker, attacker.army.siegeGear, crewCountersEmpty(), true),
      defender: musterRoll(defender, emptySiegeGear(), defender.army.siegeCounters),
    },
    steps,
    siegeGearLost: gearLost,
    siegeCountersLost: defPark.destroyed,
    siegeGearWorn: atkPark.worn,
    siegeCountersWorn: defPark.worn,
    sortied,
    escalade: hasWall
      ? { grappled: escalade.grappled, laddered: escalade.laddered, towered: escalade.towered }
      : undefined,
    loot,
    salvage,
    staminaLoss: { attacker: aDrain, defender: dDrain },
    experienceChange: {
      attacker: Math.round(attacker.army.experiencePoints - aXpBefore),
      defender: Math.round(defender.army.experiencePoints - dXpBefore),
    },
    // The DEFENDER's recoveries, which is what this field has always meant.
    woundedRecovered: defHospital.recovered,
    siegeExperienceChange: {
      attacker: Math.round(attacker.army.siegeExperiencePoints - aSiegeBefore),
      defender: Math.round(defender.army.siegeExperiencePoints - dSiegeBefore),
    },
    log,
  };

  return { attacker, defender, report };
}

// ── Helpers ─────────────────────────────────────────────────────────────────

const pct = (n: number, of: number) => Math.round((n / Math.max(1, of)) * 100);

/** Everyone who fell, hired and raised alike — the base an award is built on. */
const totalCasualties = (l: Side["losses"]): number =>
  l.footmen + l.archers + l.cavalry + l.engineers + l.mercenaries;

/**
 * Where this fight sits on the ladder, as a multiplier on the award.
 *
 * `ratio` is THEIR ranking score over YOURS, so each side asks the same
 * question — "how much bigger was the other one?" — and gets an answer suited to
 * their own end of it. Interpolated between the EXPERIENCE.MATCHUP breakpoints,
 * flat beyond either end. Below 0.5 the multiplier is NEGATIVE: massacring
 * somebody far beneath you does not merely fail to teach your army anything, it
 * costs you, and it costs more the more thoroughly you do it.
 */
export function matchupMultiplier(ratio: number, mode?: AttackMode): number {
  const pts = EXPERIENCE.MATCHUP;
  let mult: number;
  if (ratio <= pts[0].ratio) mult = pts[0].mult;
  else if (ratio >= pts[pts.length - 1].ratio) mult = pts[pts.length - 1].mult;
  else {
    let i = 0;
    while (i < pts.length - 1 && ratio > pts[i + 1].ratio) i++;
    const a = pts[i];
    const b = pts[i + 1];
    const span = b.ratio - a.ratio;
    mult = span <= 0 ? b.mult : a.mult + ((ratio - a.ratio) / span) * (b.mult - a.mult);
  }
  // Answering a blow you did not choose is never bullying — see
  // EXPERIENCE.REVENGE_MATCHUP_FLOOR.
  if (mode === "revenge") return Math.max(EXPERIENCE.REVENGE_MATCHUP_FLOOR, mult);
  return mult;
}

/** What one arm brings to bear in a single phase. COMBAT_TEMPO is the delivery
 *  ratio that makes a battle last more than one exchange — see the constant. */
const armPower = (s: Side, arm: Arm): number =>
  s.groups.filter((g) => g.arm === arm).reduce((sum, g) => sum + g.count * g.power, 0) *
  COMBAT_TEMPO;

const lineLosses = (l: { footmen: number; archers: number; cavalry: number }) =>
  l.footmen + l.archers + l.cavalry;

function toUnitLosses(l: Side["losses"]): UnitLosses {
  return {
    footmen: l.footmen,
    archers: l.archers,
    cavalry: l.cavalry,
    engineers: l.engineers,
    mercenaries: l.mercenaries,
    mercenariesDisbanded: l.mercenariesDisbanded,
  };
}

function crewCountersEmpty(): Record<CounterType, number> {
  return { rocks: 0, forkpoles: 0, fire_pots: 0, boiling_oil: 0, hoardings: 0, counter_engine: 0, springalds: 0 };
}

/** Boiling oil kills men on the beams. They are counted where they stand — in
 *  the committed crew — so they cannot be restored to the army afterwards. The
 *  casualty rule, by the head: the cheapest rank empties first, and inside a
 *  rank `splitRank` divides the dead between the hired and your own. */
function burnRamCrew(side: Side, crew: RamCrew, n: number) {
  const blocks = RAM_CREW.PRIORITY.flatMap((arm) => {
    const block = crew.committed[arm];
    return block ? [{ arm, block }] : [];
  });
  let left = Math.min(Math.floor(n), crew.total);
  for (const tier of CASUALTY_TIER_ORDER) {
    if (left <= 0) break;
    const standing = (pool: "merc" | "regular") => blocks.reduce((sum, b) => sum + b.block[pool][tier], 0);
    const { mercDead, regDead, absorbed } = splitRank(left, standing("merc"), standing("regular"), side.deathCost);
    for (const [pool, dead] of [["merc", mercDead], ["regular", regDead]] as const) {
      let owed = dead;
      for (const { arm, block } of blocks) {
        const take = Math.min(block[pool][tier], owed);
        if (take <= 0) continue;
        block[pool][tier] -= take;
        owed -= take;
        if (pool === "merc") {
          side.losses.mercenaries += take;
          // Booked for the field hospital like any other sellsword death.
          (side.mercFallen.line[arm] ??= { light: 0, medium: 0, heavy: 0 })[tier] += take;
        } else {
          side.losses[arm === "footman" ? "footmen" : arm === "cavalry" ? "cavalry" : "archers"] += take;
        }
      }
    }
    crew.total -= mercDead + regDead;
    left -= absorbed;
  }
}

export interface LineHold {
  /** Enemy riders one horseman holds. */
  cavalry: number;
  /** Enemy footmen one footman holds. */
  footmen: number;
  /** Riders one footman holds, of those that got round the horse. */
  footmenVsCavalry: number;
  /** Footmen one horseman holds, of those that got past the foot. */
  cavalryVsFootmen: number;
}

const CAVALRY_ORDER: Arm[] = ["cavalry", "footman", "archer"];
const FOOTMEN_ORDER: Arm[] = ["footman", "cavalry", "archer"];

/**
 * How one arm's strike divides down the enemy line, BY HEAD (see LINE_HOLD).
 * Returns the share met by each arm of that strike's order in turn, ending
 * with the share nobody could occupy:
 *
 *   cavalry   [their horse, their footmen, through to the archers]
 *   footmen   [their footmen, their horse, through to the archers]
 *
 * [1, 0, 0] when the first arm has the numbers, which lands as one plain aimed
 * blow — an evenly matched line is untouched by any of this.
 */
function lineShares(striker: Side, holder: Side, arm: "cavalry" | "footman", hold: LineHold): number[] {
  const coming = armHeads(striker, arm);
  if (coming <= 0) return [1];
  // An absent arm holds nobody, whatever its ratio — Infinity × 0 is NaN.
  // …and a hold is counted in whole men, rounded up.
  const cap = (a: Arm, perHead: number) =>
    armHeads(holder, a) > 0 ? Math.ceil(perHead * armHeads(holder, a)) : 0;
  const caps =
    arm === "cavalry"
      ? [cap("cavalry", hold.cavalry), cap("footman", hold.footmenVsCavalry)]
      : [cap("footman", hold.footmen), cap("cavalry", hold.cavalryVsFootmen)];
  let left = coming;
  const shares = caps.map((c) => {
    const held = Math.min(left, c);
    left -= held;
    return held / coming;
  });
  return [...shares, left / coming];
}

/**
 * Land a strike share by share: share i starts at the i-th arm of `order`.
 * In the main battle the order WRAPS — a share that kills its arm moves on
 * down, and comes back up the line last. With `wrap` off (the sortie) what
 * gets past the line never comes back. Returns what no arm absorbed.
 */
function strike(
  target: Side,
  damage: number,
  shares: number[],
  order: Arm[],
  wrap = true,
  lethal?: Lethality,
): number {
  let past = 0;
  shares.forEach((share, i) => {
    if (share <= 0) return;
    const from = order.slice(i);
    past += aimDamage(target, damage * share, wrap ? [...from, ...order.slice(0, i)] : from, lethal);
  });
  return past;
}

/** MATCHUP for a volley: footmen and cavalry are easier marks than other
 *  archers, and `onWall` is what shooting down from a standing wall adds. */
const archersVs = (onWall: number): Lethality => (target) =>
  1 + onWall +
  (target === "footman" ? MATCHUP.ARCHERS_VS_FOOTMEN : target === "cavalry" ? MATCHUP.ARCHERS_VS_CAVALRY : 0);

/** MATCHUP for the line. Either arm is deadlier once it is among the archers;
 *  cavalry are deadlier to footmen in the `open`, and footmen to cavalry
 *  `atWalls`. */
const lineVs = (striker: "cavalry" | "footman", open: boolean, atWalls: boolean): Lethality => (target) => {
  if (striker === "cavalry") {
    if (target === "archer") return 1 + MATCHUP.CAVALRY_VS_ARCHERS;
    return target === "footman" && open ? 1 + MATCHUP.CAVALRY_VS_FOOTMEN_IN_OPEN : 1;
  }
  if (target === "archer") return 1 + MATCHUP.FOOTMEN_VS_ARCHERS;
  return target === "cavalry" && atWalls ? 1 + MATCHUP.FOOTMEN_VS_CAVALRY_AT_WALLS : 1;
};

/** Ram crews rejoin the line at a breach, fighting as the arm they always were. */
function returnRamCrew(side: Side, crew: RamCrew) {
  for (const [arm, block] of Object.entries(crew.committed) as [Arm, RamCrewBlock][]) {
    for (const pool of ["merc", "regular"] as const) {
      for (const tier of ["light", "medium", "heavy"] as const) {
        const n = block[pool][tier];
        if (n <= 0) continue;
        const g = side.groups.find(
          (x) => x.arm === arm && x.tier === tier && x.isMerc === (pool === "merc"),
        );
        if (g) g.count += n;
      }
    }
  }
  crew.committed = {};
}

/**
 * Whether the garrison is in any condition to open the gates at all — checked
 * BEFORE the strength trigger, because this is about the state of the host
 * rather than the odds in front of it.
 *
 * Two conditions, and the standing order is not one of them (the caller tests
 * that): the men must be rested, and the screen must be worth riding behind.
 *
 *   RESTED    at or above SORTIE.MIN_STAMINA. Tired men hold the wall.
 *   SCREENED  hired footmen and cavalry at SORTIE.MIN_SCREEN of what the cap
 *             allows. Sellswords take CASUALTY_SPLIT.MERC_SHARE of every blow
 *             aimed at their rank, so charging without them means paying for
 *             the charge in your own population — and no sensible captain does
 *             that while there is a wall to stand on instead.
 *
 * Read off the PLAYER as they mustered, not the working Side: this is a
 * decision taken when the gates are opened, and the whole battle is a single
 * exchange, so the muster is the only state there is.
 *
 * Archer and engineer sellswords are excluded deliberately. They stay behind
 * the wall and cannot cushion a charge they are nowhere near.
 */
function willSally(p: Player): boolean {
  if (p.army.stamina < SORTIE.MIN_STAMINA) return false;
  const cap =
    MERCENARIES.CAP_RATIO * (regularsOfArm(p, "footman") + regularsOfArm(p, "cavalry"));
  // No regulars in the field arms means no cap and nothing to protect — there
  // is no screen to be missing, so this gate has nothing to say.
  if (cap <= 0) return true;
  return mercsOfArm(p, "footman") + mercsOfArm(p, "cavalry") >= SORTIE.MIN_SCREEN * cap;
}

const SIEGE_ORDER = ["trebuchets", "ballistae", "siege_towers", "rams"] as const;

const totalEngines = (park: Park<SiegeGearType>): number =>
  SIEGE_ORDER.reduce((sum, t) => sum + park.crewed[t], 0);

/**
 * A sortie that gets past the screen goes at the engines — the tall ones first,
 * because a trebuchet is what the whole sally was for.
 *
 * It WEARS them rather than firing them outright. This is the same rule the
 * counter-duel uses: damage comes off integrity, and an engine is only lost
 * once it is battered below SIEGE_DESTROYED_BELOW. A breakthrough that used to
 * end a siege now mostly leaves a park that needs repairing.
 */
function wreckPark(
  park: Park<SiegeGearType>,
  damage: number,
): { lost: number; leftover: number; hit: SiegeGearType[] } {
  let budget = damage;
  let lost = 0;
  const hit: SiegeGearType[] = [];
  for (const t of SIEGE_ORDER) {
    if (budget <= 0) break;
    const pool = park.crewed[t] * SIEGE_GEAR[t].health * park.integrity[t];
    if (pool <= 0) continue;
    const spend = Math.min(budget, pool);
    lost += damagePark(park, t, spend, SIEGE_GEAR[t].health);
    hit.push(t);
    budget -= spend;
  }
  // What the park could not absorb goes back to the caller. Riders who find
  // fewer engines than they came for do not swing at air — the surplus falls
  // on the men instead.
  return { lost, leftover: Math.max(0, budget), hit };
}

/**
 * WILL THE GARRISON RIDE OUT? The defender must have ordered it, have a wall
 * with a gate in it (a breached wall still counts — the gates exist, however
 * battered), be in a condition to sally (`willSally`), and outweigh the
 * besieger's line by SORTIE.TRIGGER_RATIO.
 */
export function sallyFires(defender: Player, hasWall: boolean, atk: Side, def: Side): boolean {
  return (
    hasWall && !!defender.army.sortieEnabled && willSally(defender) &&
    fieldPower(def) > 0 && fieldPower(def) >= SORTIE.TRIGGER_RATIO * fieldPower(atk)
  );
}

/**
 * THE SALLY. The garrison's horse and foot ride out, and the cavalry and
 * footmen steps are fought again in front of the siege lines BY THE SAME RULES:
 * the same holds (LINE_HOLD), the same target orders. Two things are the
 * sally's own. Horse coming out of a gate at speed hit half again as hard. And
 * where the order of battle ends in "archers", the riders find the REAR GUARD
 * — the archers, and the engines the crews are standing at.
 *
 * Shared by a castle attack and a bombardment. Mutates both sides and the
 * besieger's park; returns what the caller needs to tell it. Crews at the
 * engines die here, in the fight — ENGINEER_RISK is for projectiles and has no
 * part in a sally.
 */
export function runSally(
  atk: Side,
  def: Side,
  atkPark: Park<SiegeGearType>,
  hold: LineHold,
  aLuck: number,
  dLuck: number,
  order: SallyOrder = "both",
  archerOrder: ArcherOrder = "stand",
) {
  const openA = { ...atk.losses };
  const openD = { ...def.losses };
  const enginesBefore = totalEngines(atkPark);
  const metByHorse = armHeads(atk, "cavalry") > 0;

  // Holds and blows are all read before any of them lands.
  const sallyHorse = lineShares(def, atk, "cavalry", hold);
  const sallyFoot = lineShares(def, atk, "footman", hold);
  const answerHorse = lineShares(atk, def, "cavalry", hold);
  const answerFoot = lineShares(atk, def, "footman", hold);
  // SURPRISE: the army riding out hits harder, horse and foot alike.
  const dCav = armPower(def, "cavalry") * (1 + SORTIE.SURPRISE) * dLuck;
  const dFoot = armPower(def, "footman") * (1 + SORTIE.SURPRISE) * dLuck;
  const aCav = armPower(atk, "cavalry") * aLuck;
  const aFoot = armPower(atk, "footman") * aLuck;
  let aTiring = aCav * STAMINA.DRAIN_RATE.cavalry + aFoot * STAMINA.DRAIN_RATE.footman;
  // The whole sally tires as a charge, whoever is in it.
  const dTiring = (dCav + dFoot) * STAMINA.DRAIN_RATE.cavalry;

  // A sally is open ground in front of a castle: both of the matchups that
  // depend on where the fight is apply at once.
  const horseVs = lineVs("cavalry", true, true);
  const footVs = lineVs("footman", true, true);
  // The siege lines answer…
  strike(def, aCav, answerHorse, CAVALRY_ORDER, true, horseVs);
  strike(def, aFoot, answerFoot, FOOTMEN_ORDER, true, footVs);
  // …and the sally lands. What gets past BOTH line arms is at the rear.
  const rearHorse = strike(atk, dCav, sallyHorse, CAVALRY_ORDER.slice(0, 2), false, horseVs);
  const rearFoot = strike(atk, dFoot, sallyFoot, FOOTMEN_ORDER.slice(0, 2), false, footVs);

  // ── The rear ──────────────────────────────────────────────────────────────
  // What breaks through is shared three ways — engines, engineers, archers —
  // by two standing orders: where the garrison sent its riders (SALLY_ORDERS)
  // and whether the besieger's archers stand or fall back (ARCHER_ORDERS).
  // Archers and engineers are caught out of their element and fight and die as
  // plain LIGHT FOOTMEN, with none of anyone's race, research or veterancy.
  let wrecked = 0;
  let fellBack = false;
  const broke = rearHorse + rearFoot > 1e-6;
  if (broke) {
    const asFootman = UNIT_STATS.footman.light;
    const costPerHead = asFootman.health / DAMAGE_TAKEN.footman;
    const archers = armHeads(atk, "archer");
    const crews = atk.engineers + atk.mercEngineers;

    // An order that names nothing still on the field becomes "both".
    const asked = SALLY_ORDERS[order];
    const aim =
      (asked.archers && archers > 0) || (asked.crews && crews > 0) || (asked.engines > 0 && enginesBefore > 0)
        ? asked
        : SALLY_ORDERS.both;

    // THE ARCHERS' SHARE. They are never spared outright: each order that
    // favours them cuts their share again, and neither takes it to nothing.
    // No escape at all from a sally aimed at them alone, nor with no engine or
    // engineer left between them and the riders.
    const noEscape = !aim.crews || (enginesBefore === 0 && crews === 0);
    fellBack = archerOrder === "fallback" && archers > 0 && !noEscape;
    const exposure = noEscape ? 1 : (aim.archers ? 1 : SORTIE.ARCHER_STEP) * (fellBack ? SORTIE.ARCHER_STEP : 1);
    // Of whatever falls on people, the archers' part: their headcount among
    // the people there, scaled by how exposed they are. The engineers take the
    // rest; with no engineers, what the archers dodge goes into the engines.
    const ofPeople = !aim.crews || crews === 0 ? (archers > 0 ? 1 : 0) : archers / (archers + crews);
    const toArchers = (1 - aim.engines) * exposure * ofPeople;
    const toCrews = crews > 0 ? 1 - aim.engines - toArchers : 0;

    // They are not going to win, but they are not free to ride down either.
    // Archers who fell back are not there to resist.
    const guard = ((fellBack ? 0 : archers) + crews) * asFootman.power * COMBAT_TEMPO * aLuck;
    aTiring += guard * STAMINA.DRAIN_RATE.footman;
    aimDamage(def, guard, ["cavalry", "footman", "archer"]);

    const park = wreckPark(atkPark, (rearHorse + rearFoot) * (1 - toArchers - toCrews) * SORTIE.ENGINE_WRECK);
    wrecked = park.lost;
    // With no engines left to wreck, what was meant for them falls on the
    // people — on the engineers first, and on the archers once there are none.
    const spare = park.leftover / SORTIE.ENGINE_WRECK;
    const spareToArchers = spare * (crews > 0 ? exposure * ofPeople : archers > 0 ? 1 : 0);
    // Each arm of the sally with its own edge.
    const land = (vsHorse: number, vsFoot: number, share: number) =>
      (rearHorse * (1 + vsHorse) + rearFoot * (1 + vsFoot)) * share;
    applyToArm(
      atk, "archer",
      land(MATCHUP.CAVALRY_VS_ARCHERS, MATCHUP.FOOTMEN_VS_ARCHERS, toArchers) + spareToArchers, costPerHead,
    );
    if (crews > 0) {
      damageEngineers(
        atk, land(MATCHUP.CAVALRY_VS_CREWS, MATCHUP.FOOTMEN_VS_CREWS, toCrews) + spare - spareToArchers, costPerHead,
      );
    }
  }

  const aFell = totalCasualties(atk.losses) - totalCasualties(openA);
  const dFell = totalCasualties(def.losses) - totalCasualties(openD);
  return {
    broke,
    fellBack,
    wrecked: enginesBefore - totalEngines(atkPark),
    aTiring,
    dTiring,
    attackerRegulars: lineLosses(atk.losses) - lineLosses(openA),
    defenderRegulars: lineLosses(def.losses) - lineLosses(openD),
    text: sortieTale({
      broke,
      heldByHorse: !broke && metByHorse,
      aFell,
      dFell,
      engines: enginesBefore - totalEngines(atkPark),
      wrecked,
    }),
  };
}

/** What the sortie looked like from the siege lines. */
function sortieTale(o: {
  broke: boolean;
  /** Held, but only after the attacker's own horse had to counter-charge. */
  heldByHorse: boolean;
  aFell: number;
  dFell: number;
  engines: number;
  wrecked: number;
}): string {
  const { broke, heldByHorse, aFell, dFell, engines, wrecked } = o;
  if (!broke) {
    const how = heldByHorse
      ? `our line takes the shock and our own horse ride out to meet what spills past it`
      : `our footmen are dug in behind the stakes and hold them at the ditch`;
    return `The gates swing open and their horse come out at our siege lines — ${how}. Not one of them reaches the engines. ${dFell} riders are left in front of us for ${aFell} of ours.`;
  }
  const damage: string[] = [];
  if (engines > 0) damage.push(`${engines} engine${engines === 1 ? " is" : "s are"} smashed past repair`);
  else if (wrecked > 0) damage.push(`the engines are badly knocked about`);
  const toll = damage.length ? ` ${damage.join(" and ")}.` : ` Our crews scatter and the engines are mauled.`;
  return `The gates swing open — their horse ride through our screen and in among the siege park. Our bowmen and engineers turn on them where they stand.${toll} ${aFell} of ours fall to it, and ${dFell} of theirs never ride back.`;
}

function writeBackPark<T extends string>(
  counts: Record<T, number>,
  integrity: Record<T, number>,
  park: Park<T>,
) {
  for (const t of Object.keys(park.destroyed) as T[]) {
    counts[t] = Math.max(0, counts[t] - (park.destroyed[t] ?? 0));
  }
  for (const t of Object.keys(park.integrity) as T[]) {
    integrity[t] = Math.max(0, Math.min(1, park.integrity[t]));
  }
}

/** Write surviving counts back onto the player. Ram crews that never rejoined
 *  come home with the army.
 *
 *  `engineersFielded` guards the crew write-back, and the guard is not
 *  optional: when engineers stayed home the Side carries zero of them, and
 *  assigning that zero back DELETED EVERY ENGINEER THE PLAYER OWNED. Every
 *  raid in the game's history did this — both sides, own and hired alike —
 *  silently, which is why long raid campaigns kept "running out" of crews. */
export function applyLosses(p: Player, s: Side, crew: RamCrew | null, joined: boolean, engineersFielded: boolean) {
  const SRC = { footman: "footmen", archer: "archers", cavalry: "cavalry" } as const;
  for (const arm of ["footman", "archer", "cavalry"] as const) {
    for (const tier of ["light", "medium", "heavy"] as const) {
      const reg = s.groups.find((g) => g.arm === arm && g.tier === tier && !g.isMerc);
      const merc = s.groups.find((g) => g.arm === arm && g.tier === tier && g.isMerc);
      const block = !joined && crew ? crew.committed[arm] : undefined;
      p.army[SRC[arm]][tier] = (reg?.count ?? 0) + (block?.regular[tier] ?? 0);
      p.army.mercenaries[SRC[arm]][tier] = (merc?.count ?? 0) + (block?.merc[tier] ?? 0);
    }
  }
  if (engineersFielded) {
    p.army.siegeEngineers = s.engineers;
    p.army.mercenaries.engineers = s.mercEngineers;
  }
}
