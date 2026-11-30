// Bombard — the artillery duel (spec/combat.md).
//
// Trebuchets against Counter-Engines and nothing else: no troops march, no
// swords are drawn. The attacker must shoot the battery to pieces before the
// walls will come down, and the walls must come down before the town can be
// touched. That is three stages, each costing action turns and engine repairs,
// which is why bombardment is the expensive, grinding, deliberate way to open
// an empire — and why an online defender who mends between volleys can hold.
//
// There is no "suppression" number anywhere in here. A battery that has shot
// half your trebuchets to splinters suppresses you by arithmetic.

import {
  ARTILLERY_DUEL,
  BOMBARDABLE,
  BUILDING_HP_CURVE, // clan works are levelled, not counted
  BUILDING_INTEGRITY_FLOOR,
  LUCK_SWING,
  BOMBARD_INTENSITY,
  SIEGE_STANCE,
  LINE_HOLD,
  WALL_EDGE,
  SIEGE_COUNTERS,
  SIEGE_GEAR,
  WALL_BREACH_PIVOT,
  EXPERIENCE,
} from "../../constants";
import { isCounted, type BuildingId, type CounterType } from "../../constants/buildings";
import { evalCurve } from "../../constants/curves";
import { luck, rollBand, rollCount, type Rng } from "../rng";
import {
  buildingIntegrity,
  emptySiegeGear,
  level,
  veterancyBonus,
  type BattleForces,
  type BattleLogEntry,
  type BattleStep,
  type StepDead,
  type BattleReport,
  type Clan,
  type Player,
  type SiegeGearType,
  type UnitLosses,
} from "../types";
import { buildSide, deathCost, siegeBonusPool, siegeDelivery, siegeLedger, settleMercenaries, splitRank } from "./model";
import { rankingScore } from "../score";
import { applyLosses, matchupMultiplier, runSally, sallyFires } from "./battle";
import {
  batterySilenced,
  counterSilenced,
  trebuchetShares,
  trebuchetTarget,
  batteryStrength,
  crewsCovered,
  crewsKilled,
  parkHealth,
  crewCounters,
  crewGear,
  makePark,
  parkStrength,
  rollDefenderEdge,
  runDuelRound,
} from "./duel";
import { buildingHealth, damageToIntegrity, wallHealth } from "./walls";
import { displaceCivilians } from "./loot";
import type { BattleOptions, BattleOutcome } from "./battle";
import { SCRIPTS } from "../chronicle";

const EMPTY_LOSSES: UnitLosses = {
  footmen: 0, archers: 0, cavalry: 0, engineers: 0, mercenaries: 0, mercenariesDisbanded: 0,
};

const BUILDING_LABEL: Partial<Record<BuildingId, string>> = {
  granary: "Granary", timberyard: "Timberyard", masons_yard: "Mason's Yard",
  ironhold: "Ironhold", counting_house: "Counting House", grange: "Grange",
  masons_quarry: "Mason's Quarry", deepvein_mine: "Deepvein Mine",
  sawyers_mill: "Sawyer's Mill", collegium: "Collegium",
  market_square: "Market Square", hearthstead: "Hearthstead", muster_hall: "Muster Hall",
};

function pickTarget(defender: Player, rng: Rng): BuildingId | null {
  const eligible = BOMBARDABLE.filter(
    (b) => level(defender, b.id as BuildingId) > 0 &&
      buildingIntegrity(defender, b.id as BuildingId) > BUILDING_INTEGRITY_FLOOR,
  );
  const total = eligible.reduce((s, b) => s + b.weight, 0);
  if (total === 0) return null;
  let roll = rng() * total;
  for (const b of eligible) {
    roll -= b.weight;
    if (roll <= 0) return b.id as BuildingId;
  }
  return eligible[eligible.length - 1].id as BuildingId;
}

/** Empty counter tally — an attacker brings no battery of their own. */
function crewCountersEmptyLocal(): Record<CounterType, number> {
  return { rocks: 0, forkpoles: 0, fire_pots: 0, boiling_oil: 0, hoardings: 0, counter_engine: 0, springalds: 0 };
}

/**
 * What one side brought to an artillery exchange. Shares its shape with the
 * battle version so one panel can render both, but the arms stay at zero: a
 * bombard has no soldiers in it and printing a host that never left home would
 * be the single most misleading thing on the page.
 */
function musterRoll(
  p: Player,
  crewedGear: Record<SiegeGearType, number>,
  crewedCounters: Record<CounterType, number>,
): BattleForces {
  const none = { light: 0, medium: 0, heavy: 0 };
  return {
    footmen: none, archers: none, cavalry: none,
    mercFootmen: none, mercArchers: none, mercCavalry: none,
    engineers: p.army.siegeEngineers + p.army.mercenaries.engineers,
    gear: { ...crewedGear },
    counters: { ...crewedCounters },
    wallLevel: level(p, "walls"),
    wallIntegrity: p.wallIntegrity,
    stamina: p.army.stamina,
    veterancy: veterancyBonus(p.army.siegeExperiencePoints),
  };
}

export function resolveBombard(
  attackerIn: Player,
  defenderIn: Player,
  opts: BattleOptions,
): BattleOutcome {
  const attacker = structuredClone(attackerIn);
  const defender = structuredClone(defenderIn);
  const rng = opts.rng;
  const war = !!opts.warBonus;
  const log: BattleLogEntry[] = [];
  const say = (round: number, text: string, extra: Partial<BattleLogEntry> = {}) =>
    log.push({ round, phase: round === 0 ? "prelude" : "walls", text, ...extra });

  defender.buildingIntegrity ??= {};

  const atkEngineers = attacker.army.siegeEngineers + attacker.army.mercenaries.engineers;
  const defEngineers = defender.army.siegeEngineers + defender.army.mercenaries.engineers;
  const atkPark = makePark<SiegeGearType>(
    crewGear(attacker.army.siegeGear, atkEngineers),
    attacker.army.siegeGearIntegrity,
  );
  const defPark = makePark<CounterType>(
    crewCounters(defender.army.siegeCounters, defEngineers),
    defender.army.siegeCounterIntegrity,
  );
  // Before a stone is thrown — ENGINEER_RISK is judged on what the barrage took.
  const atkParkBefore = parkHealth(atkPark);
  const defParkBefore = parkHealth(defPark);
  const defenderEdge = rollDefenderEdge(rng);

  /**
   * The pair that actually fights, counted BEFORE a stone flies.
   *
   * `atkPark.crewed` is decremented by `damagePark` as engines are wrecked, so
   * reading it at report time gives the survivors — which is the one thing the
   * losses already say. And a bombard is trebuchets against Counter-Engines:
   * listing rams and grapple teams on a muster roll would name gear that never
   * left the camp.
   */
  const openingTrebs = atkPark.crewed.trebuchets;
  const openingCounterEngines = defPark.crewed.counter_engine;
  const openingBattery = batteryStrength(defPark);
  const stance = attacker.army.siegeStance ?? "balanced";
  // A battery beaten into silence is not a target and not a threat: the guns
  // are wreckage and the crews are behind the wall. Nothing is allotted to it,
  // so the whole barrage falls on the masonry — which is precisely the price
  // the defender pays for standing down, and the reason they have to come back
  // and mend the things.
  const battery = defPark.crewed.counter_engine > 0 && !counterSilenced(defPark, "counter_engine");
  const standingDown = defPark.crewed.counter_engine > 0 && !battery;
  let engineerLossesAtk = 0;
  let engineerLossesDef = 0;
  let wallDamage = 0;
  let rounds = 0;
  let silenced = false;
  const buildingHits: Partial<Record<BuildingId, number>> = {};
  // The barrage, step by step, as numbers — see BattleStep.
  const steps: BattleStep[] = [];
  const nobody = (): StepDead => ({ regulars: 0, hired: 0 });

  if (standingDown) {
    say(0, "Their battery is wreckage and stands abandoned — nothing answers from the keep.", {
      tone: "good",
    });
  }
  if (openingTrebs === 0) {
    say(0, "No crewed trebuchets march — the barrage never begins.", { tone: "bad" });
  } else {
    say(0, `${openingTrebs} crewed trebuchets wheel into range and open fire.`, { tone: "neutral" });
    if (defPark.crewed.counter_engine > 0) {
      say(0, `${defPark.crewed.counter_engine} Tower Catapults answer from the keep.`, { tone: "bad" });
    }
  }

  const wallHp = wallHealth(defender);

  // ── The barrage: ONE exchange, landing with BOMBARD_INTENSITY volleys' weight
  //
  // The stance decides how the trebuchets spend their fire, and they can only
  // spend it once. This is the difference from a field battle, where engines
  // shoot at everything eligible in parallel: a barrage is all the artillery
  // does, so what it aims at is the whole decision.
  // The besieger's standing order (TREBUCHET_ORDERS). With nothing left in the
  // Battlements to duel — no Tower Catapults or Springalds answering, and no
  // Hoardings on the parapet — the whole barrage falls on the masonry whatever
  // the order says: an order to silence guns that are not there is not an
  // order to stand and do nothing.
  const anythingToDuel = trebuchetTarget(defPark) !== null;
  const focused = stance === "duel" && anythingToDuel;
  const { counterShare, structureShare } = trebuchetShares(attacker, stance, anythingToDuel);

  if (openingTrebs > 0) {
    rounds = 1;
    const roll = luck(rng, LUCK_SWING);

    // The barrage is loosed at the SAME MOMENT the battery answers it, exactly
    // as both sides of a field battle swing at once. Snapshot the gun-line
    // before the duel touches it: when this ran as ten sequential volleys the
    // trebuchets got their shots away on the way down, and resolving a ×5 duel
    // first would silently delete that — a battery able to wreck the whole
    // train would take zero stone in return, which no number of volleys ever
    // produced.
    const firingTrebs = atkPark.crewed.trebuchets;
    const firingIntegrity = atkPark.integrity.trebuchets;
    // And who was manning the engines on both sides when it started — see the
    // note in duel.ts. Crews are priced on who stood there, not on what was
    // left standing afterwards.
    const manningCounters = defPark.crewed.counter_engine;
    // …and how strong each battery was WHEN IT FIRED. The threat check below
    // has to read these rather than the wreckage, for the same reason: with
    // both batteries wiped out in the exchange it would otherwise compare zero
    // against zero, decide neither side was ever in danger, and report a
    // mutual annihilation with not one man hurt.
    const firingStrength = parkStrength(atkPark);

    // ── The duel ──────────────────────────────────────────────────────────
    // Their battery answers as it always did; ours replies with whatever the
    // stance allotted it. They keep their emplacement edge either way —
    // choosing to duel makes you better at it, never makes it fair.
    const duel = runDuelRound({
      attacker, defender, atkPark, defPark, war, rng, defenderEdge,
      intensity: BOMBARD_INTENSITY,
      returnShare: counterShare,
      // Trebuchets against the Battlements only. Nothing else is at the wall.
      only: ["trebuchets"],
    });
    for (const note of duel.notes) log.push({ round: 1, phase: "counter-duel", text: note });
    steps.push({
      key: "duel", attacker: nobody(), defender: nobody(),
      n: { pots: 0, burntTowers: 0, burntRams: 0, bombard: 1, focused: focused ? 1 : 0, unanswered: battery ? 0 : 1 },
      gearDamage: duel.gearDamage, gearBroken: duel.gearBroken,
      counterDamage: duel.counterDamage, countersBroken: duel.countersBroken,
    });
    if (focused) {
      say(1, `Every engine is laid on their Battlements — the walls go untouched until they are silent.`, {
        tone: "neutral",
      });
    }

    const atkStrength = parkStrength(atkPark);
    const defStrength = batteryStrength(defPark);

    // ENGINEER_RISK — the same rule as a castle attack. A kind of engine that
    // lost a tenth of its health in this barrage costs a share of its crews.
    // (The besieger's crews are settled just below, with their cover counted.)
    const killedDef = crewsKilled(rng, defParkBefore, defPark, (t) => SIEGE_COUNTERS[t].crew, crewsCovered(defender));
    if (killedDef > 0) {
      engineerLossesDef += killedDef;
      say(1, `Their crews are cut down among the wreckage.`, { tone: "good" });
    }

    // Beaten into silence THIS barrage, or already standing down when we
    // arrived. Either way it answers no more — and unlike before, that now
    // holds tomorrow too, until they mend it.
    if (standingDown || counterSilenced(defPark, "counter_engine")) {
      silenced = true;
      if (!standingDown) {
        say(1, "Their battery is beaten silent — the crews abandon the guns. It answers no more until it is mended.", {
          tone: "good",
        });
      }
    }

    // ── The fire that gets through ────────────────────────────────────────
    const power =
      firingTrebs * SIEGE_GEAR.trebuchets.power * firingIntegrity *
      siegeBonusPool(attacker, war) * roll * BOMBARD_INTENSITY * structureShare;

    if (power <= 0) {
      if (focused) {
        // Nothing here is a bug — it is the price the stance charges.
        say(1, "Not a stone is thrown at the masonry. The duel was the whole barrage.", {
          tone: "neutral",
        });
      } else if (atkPark.crewed.trebuchets === 0) {
        say(1, "Our last trebuchet is wreckage. The barrage is over.", { tone: "bad" });
      }
    } else {
      const wallsStanding = level(defender, "walls") > 0 && defender.wallIntegrity > WALL_BREACH_PIVOT;
      if (wallsStanding) {
        const dmg = power * siegeDelivery(attacker, "walls");
        const applied = Math.min(defender.wallIntegrity * wallHp, dmg);
        defender.wallIntegrity = Math.max(0, defender.wallIntegrity - damageToIntegrity(defender, applied));
        wallDamage += applied;
        say(1,
          defender.wallIntegrity <= WALL_BREACH_PIVOT
            ? `The wall is breached — the fire spills onto the town.`
            : `Stone hammers stone — the wall stands at ${Math.round(defender.wallIntegrity * 100)}%.`,
          { tone: "neutral" });
        steps.push({
          key: "wall", attacker: nobody(), defender: nobody(),
          n: {
            damage: Math.round(applied), byRams: 0, byTrebuchets: Math.round(applied),
            standing: Math.round(defender.wallIntegrity * 100),
            breached: defender.wallIntegrity <= WALL_BREACH_PIVOT ? 1 : 0,
          },
        });
      } else {
        // A wall is one target and takes the whole weight at once. A TOWN is
        // not: the intensity is spent as separate aiming points, so a barrage
        // still walks across several roofs the way a sequence of volleys did.
        // Collapsing it to a single pick would have quietly wasted the whole
        // weighting table — stores are 52% of the weight precisely because you
        // get many draws against it, and one draw is a coin toss.
        const perPick = power / BOMBARD_INTENSITY;
        let hitAny = false;
        for (let i = 0; i < BOMBARD_INTENSITY; i++) {
          const target = pickTarget(defender, rng);
          if (!target) break;
          hitAny = true;
          const hp = buildingHealth(defender, target);
          const dmg = perPick * siegeDelivery(attacker, "buildings");
          const cur = buildingIntegrity(defender, target);
          const lost = Math.min(Math.max(0, cur - BUILDING_INTEGRITY_FLOOR), hp > 0 ? dmg / hp : 0);
          defender.buildingIntegrity[target] = cur - lost;
          buildingHits[target] = (buildingHits[target] ?? 0) + lost;
          // Burnt roofs do not dock the settler intake until the defender has
          // been back to see them — a barrage at 3am should cost sleep, not
          // growth. Cleared on their next page load. See intakeHousing.
          if (target === "hearthstead" && lost > 0) defender.roofDamageUnseen = true;
        }
        steps.push({ key: "town", attacker: nobody(), defender: nobody(), n: { hit: hitAny ? 1 : 0 } });
        if (!hitAny) {
          say(1, "Nothing left standing to break — the barrage falls on rubble.", { tone: "neutral" });
        } else {
          for (const [b, lost] of Object.entries(buildingHits) as [BuildingId, number][]) {
            if (lost <= 0) continue;
            say(1, isCounted(b)
              ? `The barrage walks through the ${BUILDING_LABEL[b] ?? b}s — roofs come down (−${Math.round(lost * 100)}%).`
              : `The barrage cracks the ${BUILDING_LABEL[b] ?? b} open (−${Math.round(lost * 100)}%).`,
              { tone: "good" });
          }
        }
      }
    }
  }

  // ── The crews, by projectile ──────────────────────────────────────────────
  // ENGINEER_RISK, settled on the barrage alone and before any sally: the
  // besieger's army counts as their cover although it does not fight, because
  // it is standing guard over the gun-line.
  if (rounds > 0) {
    const killedAtk = crewsKilled(rng, atkParkBefore, atkPark, (t) => SIEGE_GEAR[t].crew, crewsCovered(attackerIn));
    if (killedAtk > 0) {
      engineerLossesAtk += killedAtk;
      say(1, `Our engines are broken, and their crews with them.`, { tone: "bad" });
    }
  }
  // Who died at the engines, hired and raised apart: only the raised are
  // regulars, and the report says so.
  const crewsAtk = spendEngineers(attacker, engineerLossesAtk, war);
  const crewsDef = spendEngineers(defender, engineerLossesDef, war);
  engineerLossesAtk = crewsAtk.regulars + crewsAtk.hired;
  engineerLossesDef = crewsDef.regulars + crewsDef.hired;
  if (engineerLossesAtk + engineerLossesDef > 0) {
    steps.push({ key: "crews", attacker: { ...crewsAtk }, defender: { ...crewsDef }, n: {} });
  }

  // ── The sally ─────────────────────────────────────────────────────────────
  // The besieger's army does not fight in a bombardment — but it is THERE,
  // standing guard over the gun-line, and a garrison that outweighs it can
  // ride out at the engines exactly as it would in a castle attack: the same
  // standing order, the same conditions, the same fight (`runSally`). This is
  // the only way troops die in a bombardment, and the reason not to bring a
  // siege train without a host to cover it.
  let sortied = false;
  let lineLossesAtk = { ...EMPTY_LOSSES };
  let lineLossesDef = { ...EMPTY_LOSSES };
  if (rounds > 0) {
    const hasWall = level(defender, "walls") > 0;
    const atk = buildSide(attacker, { home: false, wallEdge: 0, war, engineersPresent: true });
    const def = buildSide(defender, {
      home: true,
      wallEdge: hasWall ? WALL_EDGE.BASE * Math.max(0, defender.wallIntegrity) : 0,
      war,
      engineersPresent: true,
    });
    if (sallyFires(defender, hasWall, atk, def)) {
      sortied = true;
      const crewsBefore = atk.engineers + atk.mercEngineers;
      const hiredCrewsBefore = atk.mercEngineers;
      const sally = runSally(
        atk, def, atkPark,
        {
          cavalry: LINE_HOLD.CAVALRY,
          footmen: LINE_HOLD.FOOTMEN,
          footmenVsCavalry: LINE_HOLD.FOOTMEN_VS_CAVALRY,
          cavalryVsFootmen: LINE_HOLD.CAVALRY_VS_FOOTMEN,
        },
        luck(rng, LUCK_SWING), luck(rng, LUCK_SWING),
      );
      log.push({
        round: 1, phase: "sortie", text: sally.text,
        attackerRegulars: sally.attackerRegulars, defenderRegulars: sally.defenderRegulars,
        tone: sally.broke ? "bad" : "good",
      });
      applyLosses(attacker, atk, null, false, true);
      applyLosses(defender, def, null, false, true);
      // Crews cut down among the engines are reported with the engineers, not
      // twice over with the line.
      const hiredCrewsDead = hiredCrewsBefore - atk.mercEngineers;
      const crewsDead = crewsBefore - (atk.engineers + atk.mercEngineers);
      engineerLossesAtk += crewsDead;
      crewsAtk.hired += hiredCrewsDead;
      crewsAtk.regulars += crewsDead - hiredCrewsDead;
      const line = (l: UnitLosses) => l.footmen + l.archers + l.cavalry;
      steps.push({
        key: "sally",
        attacker: { regulars: line(atk.losses) + atk.losses.engineers, hired: atk.losses.mercenaries },
        defender: { regulars: line(def.losses), hired: def.losses.mercenaries },
        n: { broke: sally.broke ? 1 : 0, enginesWrecked: sally.wrecked, bombard: 1 },
      });
      lineLossesAtk = {
        ...EMPTY_LOSSES, ...atk.losses,
        engineers: 0, mercenaries: atk.losses.mercenaries - hiredCrewsDead,
      };
      lineLossesDef = { ...EMPTY_LOSSES, ...def.losses };
    }
  }

  // ── Aftermath ─────────────────────────────────────────────────────────────
  writeBack(attacker.army.siegeGear, attacker.army.siegeGearIntegrity, atkPark);
  writeBack(defender.army.siegeCounters, defender.army.siegeCounterIntegrity, defPark);

  // Terror needs no swordsman: a bombarded town loses people too.
  const displaced = rounds > 0 ? displaceCivilians(rng, defender, "bombard", false) : 0;

  // The engineers' ledger, same rules as the battle line's. Both sides are
  // measured on the crews they killed against the crews they lost, from their
  // own end of the ladder — and the flat wage the defender used to draw for
  // merely being shot at is gone, because that is exactly the shape that made
  // being attacked the fastest way to get better at war.
  const aScore = rankingScore(attackerIn);
  const dScore = rankingScore(defenderIn);
  const aSiegeMatch = matchupMultiplier(dScore / Math.max(1, aScore));
  const dSiegeMatch = matchupMultiplier(aScore / Math.max(1, dScore));
  const aGain = siegeLedger(engineerLossesDef, engineerLossesAtk, aSiegeMatch, EXPERIENCE.WON_ATTACK);
  const dGain = siegeLedger(engineerLossesAtk, engineerLossesDef, dSiegeMatch, EXPERIENCE.WON_DEFENCE);
  attacker.army.siegeExperiencePoints = Math.max(0, attacker.army.siegeExperiencePoints + Math.round(aGain));
  defender.army.siegeExperiencePoints = Math.max(0, defender.army.siegeExperiencePoints + Math.round(dGain));

  const disbandedA = settleMercenaries(attacker);
  const disbandedD = settleMercenaries(defender);

  const buildingDamage = (Object.entries(buildingHits) as [BuildingId, number][])
    .filter(([, v]) => v > 0)
    .map(([building, integrityLost]) => ({ building, integrityLost }));

  say(rounds, `Bombardment done. ${buildingDamage.length} buildings cracked open.`, { tone: "neutral" });

  const report: BattleReport = {
    id: opts.battleId,
    tick: opts.tick,
    attackerId: attacker.id,
    attackerName: attacker.name,
    defenderId: defender.id,
    defenderName: defender.name,
    mode: "bombard",
    rounds,
    victor: "none",
    // `engineers` are the ruler's OWN crews; hired crews are counted with the
    // sellswords, exactly as a castle attack reports them.
    attackerLosses: {
      ...lineLossesAtk, engineers: crewsAtk.regulars,
      mercenaries: lineLossesAtk.mercenaries + crewsAtk.hired, mercenariesDisbanded: disbandedA,
    },
    defenderLosses: {
      ...lineLossesDef, engineers: crewsDef.regulars,
      mercenaries: lineLossesDef.mercenaries + crewsDef.hired, mercenariesDisbanded: disbandedD,
    },
    regularsKilled: {
      attacker: crewsDef.regulars + lineLossesDef.footmen + lineLossesDef.archers + lineLossesDef.cavalry,
      defender: crewsAtk.regulars + lineLossesAtk.footmen + lineLossesAtk.archers + lineLossesAtk.cavalry,
    },
    steps,
    script: Math.min(SCRIPTS - 1, Math.floor(rng() * SCRIPTS)),
    sortied: sortied || undefined,
    civiliansDisplaced: displaced,
    wallIntegrityDamage: wallHp > 0 ? wallDamage / wallHp : 0,
    /**
     * The muster roll — and for a bombard it is deliberately thin.
     *
     * No line troops: nobody marched, so the arms are left empty rather than
     * listing an army that stayed at home. What was actually present is the
     * engineers, the trebuchets they crewed, the battery answering, and the
     * wall being shot at. The panel reads `full: false` off the mode and prints
     * only these rows.
     */
    forces: {
      attacker: musterRoll(
        attackerIn,
        { ...emptySiegeGear(), trebuchets: openingTrebs },
        crewCountersEmptyLocal(),
      ),
      defender: musterRoll(defenderIn, emptySiegeGear(), {
        ...crewCountersEmptyLocal(),
        counter_engine: openingCounterEngines,
      }),
    },
    after: {
      attacker: musterRoll(attacker, attacker.army.siegeGear, crewCountersEmptyLocal()),
      defender: musterRoll(defender, emptySiegeGear(), defender.army.siegeCounters),
    },
    buildingDamage: buildingDamage.length ? buildingDamage : undefined,
    siegeGearLost: atkPark.destroyed,
    siegeCountersLost: defPark.destroyed,
    siegeGearWorn: atkPark.worn,
    siegeCountersWorn: defPark.worn,
    batterySilenced: silenced,
    // A bombard never carries anything off — war doubles its DAMAGE, not its
    // nature. Cracking the storehouses is what sets up the raid that follows.
    loot: { gold: 0, resources: { food: 0, wood: 0, stone: 0, ore: 0 } },
    staminaLoss: { attacker: 0, defender: 0 },
    experienceChange: { attacker: 0, defender: 0 },
    siegeExperienceChange: { attacker: Math.round(aGain), defender: Math.round(dGain) },
    log,
  };
  return { attacker, defender, report };
}

// ── Clan works ──────────────────────────────────────────────────────────────

export type ClanBuilding = "storage" | "hall" | "wonder" | "beacon";

const CLAN_LABEL: Record<ClanBuilding, string> = {
  storage: "Clan Storage",
  hall: "Clan Hall",
  wonder: "Clan Wonder",
  beacon: "Clan Beacon",
};
export const clanBuildingLabel = (w: ClanBuilding) => CLAN_LABEL[w];

export interface ClanBombardOutcome {
  attacker: Player;
  clan: Clan;
  which: ClanBuilding;
  integrityLost: number;
  trebuchets: number;
  rounds: number;
  log: string[];
}

/** War-only strike on an enemy clan's works. No Counter-Engines guard them —
 *  clan buildings carry no Engine Yard — so nothing shoots back and no engine is
 *  lost. The price is paid elsewhere: the whole attacked clan gets one revenge. */
export function resolveClanBombard(
  attackerIn: Player,
  targetClanIn: Clan,
  which: ClanBuilding,
  opts: BattleOptions,
): ClanBombardOutcome {
  const attacker = structuredClone(attackerIn);
  const clan = structuredClone(targetClanIn);
  const log: string[] = [];
  const label = CLAN_LABEL[which];
  const engineers = attacker.army.siegeEngineers + attacker.army.mercenaries.engineers;
  const trebuchets = crewGear(attacker.army.siegeGear, engineers).trebuchets;
  let integrityLost = 0;
  let rounds = 0;

  if (trebuchets === 0) {
    log.push("No crewed trebuchets march — the barrage never begins.");
    return { attacker, clan, which, integrityLost, trebuchets, rounds, log };
  }
  log.push(`${trebuchets} crewed trebuchets wheel within range of the ${label} and open fire.`);

  // One exchange at BOMBARD_INTENSITY, like every other barrage. No counters
  // guard a clan's works — nothing shoots back — so there is no duel here and
  // the whole weight falls on the masonry.
  const hp = evalCurve(BUILDING_HP_CURVE, Math.max(1, clanLevel(clan, which)));
  const now = clan.buildings.integrity[which];
  if (now <= BUILDING_INTEGRITY_FLOOR) {
    log.push(`The ${label} is already cracked to its foundations.`);
  } else {
    rounds = 1;
    const power =
      trebuchets * SIEGE_GEAR.trebuchets.power * attacker.army.siegeGearIntegrity.trebuchets *
      siegeBonusPool(attacker, true) * luck(opts.rng, LUCK_SWING) *
      siegeDelivery(attacker, "buildings") * BOMBARD_INTENSITY;
    const applied = Math.min(now - BUILDING_INTEGRITY_FLOOR, hp > 0 ? power / hp : 0);
    clan.buildings.integrity[which] = now - applied;
    integrityLost += applied;
    log.push(`The barrage cracks the ${label} (−${Math.round(applied * 100)}%).`);
  }

  log.push(`Bombardment done: the ${label} stands at ${Math.round(clan.buildings.integrity[which] * 100)}%.`);
  return { attacker, clan, which, integrityLost, trebuchets, rounds, log };
}

const clanLevel = (c: Clan, w: ClanBuilding) =>
  w === "storage" ? c.buildings.storageLevel : w === "hall" ? c.buildings.hallLevel : c.buildings.wonderLevel;

// ── Shared ──────────────────────────────────────────────────────────────────

function writeBack<T extends string>(
  counts: Record<T, number>,
  integrity: Record<T, number>,
  park: { crewed: Record<T, number>; integrity: Record<T, number>; destroyed: Partial<Record<T, number>> },
) {
  for (const t of Object.keys(park.destroyed) as T[]) {
    counts[t] = Math.max(0, counts[t] - (park.destroyed[t] ?? 0));
  }
  for (const t of Object.keys(park.integrity) as T[]) {
    integrity[t] = Math.max(0, Math.min(1, park.integrity[t]));
  }
}

/** Crews killed at their engines, on the casualty rule every other death
 *  follows: one rank, split between the hired and your own, with HEARTHSWORN
 *  and PEACE_MERCY deciding what a head costs. Returns who actually died. */
function spendEngineers(p: Player, n: number, war: boolean): StepDead {
  const { mercDead, regDead } = splitRank(
    Math.max(0, Math.floor(n)),
    p.army.mercenaries.engineers,
    p.army.siegeEngineers,
    deathCost(war),
  );
  p.army.mercenaries.engineers -= mercDead;
  p.army.siegeEngineers -= regDead;
  return { regulars: regDead, hired: mercDead };
}
