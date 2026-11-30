import { Btn } from "@/components/Btn";
import { Art } from "@/components/Art";
import { TiredArt } from "@/components/TiredArt";
import { CountInput } from "@/components/CountInput";
import { CmdForm } from "@/components/CmdForm";
import { ReqTip, type Req } from "@/components/CostTip";
import { Flash } from "@/components/Flash";
import { LearnLink } from "@/components/LearnLink";
import { Info } from "@/components/Info";
import { Panel } from "@/components/Panel";
import { ResIcon, type ResKind } from "@/components/ResIcon";
import { StandingOrder } from "@/components/StandingOrder";
import {
  CATAPULT_ORDERS,
  COUNTER_DUEL,
  COUNTER_TYPES,
  ENGINEER_CAP,
  FIRE_POT_ORDERS,
  PARAPET,
  PARAPET_ORDERS,
  HOARDING,
  SIEGE_FIRE,
  TREBUCHET_ORDERS,
  WALL_STORES,
  SIEGE_COUNTERS,
  SIEGE_DESTROYED_BELOW,
  SIEGE_GEAR,
  SIEGE_REPAIR_COST_FACTOR,
  SIEGE_SALVAGE_VALUE,
  SIEGE_STOCK_RATIO,
  TRAINING_COSTS,
  TROOPS_PER_MUSTER_HALL,
  WAR_FOUNDRY_LADDER,
  SCORE,
} from "@/lib/constants";
import type { CounterType } from "@/lib/constants/buildings";
import {
  crewCounters,
  crewGear,
  engineerCap,
  level,
  military,
  purseGold,
  purseRes,
  siegeStockRoom,
  wonderDiscount,
} from "@/lib/engine";
import { getGame } from "@/lib/server/session";

export const metadata = { title: "Siege Works" };

export const dynamic = "force-dynamic";

const GEAR_ART: Record<string, string> = {
  ropes: "siege/ropes",
  ladders: "siege/ladders",
  rams: "siege/rams",
  ballistae: "siege/ballistae",
  trebuchets: "siege/trebuchets",
  siege_towers: "siege/siege_tower",
};

// The Battlements, each with its art (keyed by counter type). Springalds are a
// ballista on a wall and borrow its picture until they have one of their own.
const COUNTER_ART: Record<CounterType, string> = {
  rocks: "siege/bill_hooks",
  forkpoles: "siege/fork_poles",
  boiling_oil: "siege/boiling_oil",
  hoardings: "siege/hoardings",
  fire_pots: "siege/fire_pots",
  counter_engine: "siege/counter_engine",
  springalds: "siege/ballistae",
};

// The three kinds of thing on a wall, in the order a ruler should read them.
const BATTLEMENT_GROUPS = [
  {
    key: "engine",
    name: "⚙ Wall Engines",
    does: "Crewed by your engineers. They wear under fire, and stand down when beaten below a quarter of their health until you mend them.",
    verb: "Forge",
  },
  {
    key: "work",
    name: "🪵 Wall Works",
    does: "Kept on the wall — no engineers. Hoardings are worn away by the fire they stop; Fork Poles are worked by your troops.",
    verb: "Build",
  },
  {
    key: "store",
    name: "🏺 Wall Stores",
    does: "Ammunition — no engineers, and spent when thrown. Your troops throw it, and a higher wall holds and throws more.",
    verb: "Stock",
  },
] as const;

// The numbers behind each piece's one-line description, for the hover card.
const COUNTER_DETAIL: Record<CounterType, string> = {
  counter_engine: `Lands 30% of its power (60% at Siegecraft mastery), plus an emplacement edge for shooting from a fixed tower. A target that is beaten or gone hands its share of the fire to the others.`,
  springalds: `Hits ${SIEGE_FIRE.SPRINGALD_ON_WALL}× a plain shot from an intact wall, falling to ${SIEGE_FIRE.BALLISTA}× — a field ballista's figure — as the wall is broken under it. Spread across the whole attacking host. A light frame: their trebuchets hit it ${SIEGE_FIRE.STONE_VS_BOLT_THROWERS}× as hard as anything else, but only once your Tower Catapults are silent — keep catapults in front of it.`,
  forkpoles: `Your wall works ${PARAPET.PER_WALL_LEVEL.forkpoles} per wall level in one attack, each needing ${PARAPET.HANDS.forkpoles} footmen or cavalry. A pushed ladder carries nobody over, and ${Math.round(PARAPET.PUSHED_KILLED * 100)}% of its troops die in the fall. Not spent, and never a target.`,
  rocks: `Your wall throws ${PARAPET.PER_WALL_LEVEL.rocks} per wall level in one attack, one footman or cavalryman to a rock. Every ${PARAPET.ROCKS_PER_KILL} kill one soldier on a rope; the rest of the rope party still gets over.`,
  hoardings: `Each shelters your garrison from ${Math.round(HOARDING.BALLISTAE_SHELTERED * 100)}% of one ballista. The fire it stops lands on the timber, and their trebuchets shoot it too once your Tower Catapults and Springalds are silent.`,
  fire_pots: `${WALL_STORES.POTS_PER_ENGINE} pots burn one siege tower or one battering ram; fewer leave it scorched. Your wall throws ${PARAPET.PER_WALL_LEVEL.fire_pots} per wall level in one attack, one footman or cavalryman to a pot, and never more than there are engines to burn. They cannot be shot at.`,
  boiling_oil: `Each cauldron scalds ${Math.round(COUNTER_DUEL.OIL_SCALD_PER_CAULDRON * 100)}% of the troops pushing the rams, up to ${Math.round(COUNTER_DUEL.OIL_SCALD_CAP * 100)}% in one attack — and a ram with nobody on its beams does not swing. It does nothing to the ram itself. Each cauldron needs ${PARAPET.HANDS.boiling_oil} footmen or cavalry to pour it.`,
};

const WEAPON_NAME: Record<string, string> = Object.fromEntries(
  WAR_FOUNDRY_LADDER.filter((s) => s.gearKey).map((s) => [s.gearKey!, s.name]),
);

const ENGINE_TIP: Record<string, string> = {
  ropes: "Escalade: each crewed team puts 10 attackers over the wall, where it gives the garrison no bonus at all (everyone else climbs into +50%). Cannot be cut or broken, and its crew is never hurt — but Rocks kill the troops on the rope, one for every five thrown.",
  ladders: "Escalade: each team puts 30 attackers over the wall at no bonus to the garrison. Cannot be broken, and its crew is never hurt — but each Fork Pole pushes one ladder off: its troops stay outside and a tenth of them die.",
  siege_towers: "Escalade at its best: 100 troops over the wall at no bonus to the garrison. Slow, dear, and made of timber — ten Fire Pots burn one outright, Tower Catapults shoot it, and its crew can be killed with it.",
  rams: "THE wall-breaker: ten of them take about a tenth off a Citadel in one castle attack. All of its power lands on masonry and none of it anywhere else. Needs 6 troops each to push, who take no part in the assault until the gate gives — Boiling Oil is poured on them where they stand, and Fire Pots burn the ram.",
  ballistae: "The engine that kills men: bolt fire spread across the whole garrison, and the deadliest thing you can bring to a wall. Touches neither wall nor building. Hoardings shelter the garrison from it — and it is a light frame: Tower Catapults hit it three times as hard as anything else, so bring trebuchets to keep them busy.",
  trebuchets: "The only engine that reaches walls, buildings AND their Battlements — but an inaccurate one: just 30% of its power finds masonry (60% at Siegecraft mastery). The bombard engine. Tower Catapults answer it, and shoot back. Where it aims is your standing order.",
};

// N engineer sprites = how many crew a single engine.
function CrewCost({ crew, race }: { crew: number; race: string }) {
  return (
    <span className="crew-cost" title={`${crew} engineer${crew > 1 ? "s" : ""} crew one engine`}>
      {Array.from({ length: crew }, (_, i) => (
        <Art key={i} path="units/engineer" size={24} title="Siege Engineer" race={race} />
      ))}
      <span className="crew-cost-note">
        crew {crew > 1 ? "each" : "one"}
      </span>
    </span>
  );
}

// Owned vs actually-crewed gear, as a fill meter.
/**
 * How full a wall's store of something is, at a glance: what you hold, what
 * the wall holds, how many more you can buy — red when it is gone, orange
 * when it is running low, green when it is stocked. `gauge` off leaves it a
 * plain bar, for works that are built rather than restocked.
 */
function Stock({ label, owned, holds, gauge }: { label: string; owned: number; holds: number; gauge: boolean }) {
  const share = holds > 0 ? owned / holds : 0;
  const level = owned <= 0 ? "out" : share < STOCK_LOW ? "low" : "ok";
  const word = { out: holds > 0 ? "None left" : "No wall", low: "Running low", ok: share >= 1 ? "Full" : "Stocked" }[level];
  const n = (x: number) => x.toLocaleString("en-US");
  return (
    <div className="fielded">
      <div className="fielded-head">
        <span className="fielded-label">{label}</span>
        <span className="fielded-num">
          {gauge && <span className={`stock-chip ${level}`}>{word}</span>} {n(owned)} / {n(holds)}
        </span>
      </div>
      <div className={`bar${gauge ? ` stock-${level}` : ""}`}>
        <i style={{ width: `${Math.round(Math.min(1, share) * 100)}%` }} />
      </div>
      {gauge && holds > owned && <span className="stock-room">Room to buy {n(holds - owned)} more</span>}
    </div>
  );
}

/** Below this share of what the wall holds, a store reads as running low. */
const STOCK_LOW = 0.5;

/** Pieces nothing can damage — they are never worn, so never mended. */
const NEVER_WORN = new Set(["ropes", "ladders", "forkpoles", "fire_pots", "boiling_oil", "rocks"]);

function Fielded({ owned, crewed }: { owned: number; crewed: number }) {
  const pct = owned > 0 ? Math.round((crewed / owned) * 100) : 0;
  const short = owned > 0 && crewed < owned;
  return (
    <div className="fielded">
      <div className="fielded-head">
        <span className="fielded-label">Fielded</span>
        <span className="fielded-num">
          {crewed} crewed{owned > 0 ? ` / ${owned} built` : " · none built"}
        </span>
      </div>
      <div className={`bar${short ? " warn" : ""}`}>
        <i style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

type Cost = { gold: number; wood: number; stone: number; ore: number };

/** How many of a priced thing the stores could pay for right now. */
function maxAffordable(cost: Cost, have: Cost): number {
  let m = Infinity;
  for (const k of ["gold", "wood", "stone", "ore"] as const) {
    if ((cost[k] ?? 0) > 0) m = Math.min(m, Math.floor(have[k] / cost[k]));
  }
  return Number.isFinite(m) ? m : 0;
}

// Resource requirement rows (icon + need vs have) for a hover cost table.
function resReqs(cost: Cost, have: Cost): Req[] {
  const order: [ResKind, string][] = [
    ["wood", "Wood"],
    ["stone", "Stone"],
    ["ore", "Ore"],
    ["gold", "Gold"],
  ];
  return order
    .filter(([k]) => (cost[k as keyof Cost] ?? 0) > 0)
    .map(([k, label]) => ({
      icon: <ResIcon kind={k} size={16} />,
      label,
      need: cost[k as keyof Cost],
      have: have[k as keyof Cost],
    }));
}

export default async function SiegePage({
  searchParams,
}: {
  searchParams: Promise<{ err?: string; ok?: string; tab?: string }>;
}) {
  const { err, ok, tab = "offense" } = await searchParams;
  const { world, player: p } = await getGame();
  const clan = p.clanId ? world.clans[p.clanId] : undefined;
  const discount = wonderDiscount(clan);
  const foundry = level(p, "war_foundry");
  // Loose AND vaulted: `pay` spends the loose pile first and takes the rest
  // from the store, so a check against loose alone blocks purchases the engine
  // would happily allow.
  const have: Cost = {
    gold: purseGold(p),
    wood: purseRes(p, "wood"),
    stone: purseRes(p, "stone"),
    ore: purseRes(p, "ore"),
  };
  const crewed = crewGear(p.army.siegeGear, p.army.siegeEngineers);
  // How many counters your engineers would man on defense (they crew counters
  // first). A display estimate — in a real defence, spares also fire your engines.
  const counterCrewed = crewCounters(p.army.siegeCounters, p.army.siegeEngineers);

  const defensive = tab === "defense";
  const path = defensive ? "/siege?tab=defense" : "/siege?tab=offense";
  const wallLevel = level(p, "walls");
  // The catapult orders, with the split each one means spelt out on its face.
  const catapultOptions = Object.fromEntries(
    (Object.keys(CATAPULT_ORDERS) as (keyof typeof CATAPULT_ORDERS)[]).map((k) => {
      const o = CATAPULT_ORDERS[k];
      const pct = (n: number) => Math.round(n * 100);
      return [k, { name: o.name, does: `${o.does} ${pct(o.trebuchets)}% trebuchets · ${pct(o.ballistae)}% ballistae · ${pct(o.siege_towers)}% towers.` }];
    }),
  ) as Record<keyof typeof CATAPULT_ORDERS, { name: string; does: string }>;

  const offense = WAR_FOUNDRY_LADDER.filter((s) => s.side === "offense");
  const defense = WAR_FOUNDRY_LADDER.filter((s) => s.side === "defense");

  // Engineers busy crewing gear vs idle; engines built vs actually manned.
  const gearKeys = Object.keys(SIEGE_GEAR) as (keyof typeof SIEGE_GEAR)[];
  // Engines you actually own, with how battered they are. Integrity is tracked
  // per TYPE, not per engine — a park of trebuchets wears down together.
  const ownedGear = gearKeys
    .filter((t) => p.army.siegeGear[t] > 0)
    .map((t) => ({
      key: t as string,
      name: WAR_FOUNDRY_LADDER.find((s) => s.gearKey === t)?.name ?? t,
      count: p.army.siegeGear[t],
      integrity: p.army.siegeGearIntegrity[t] ?? 1,
      spec: SIEGE_GEAR[t] as { gold: number; wood: number; stone: number; ore: number },
    }));
  const ownedCounters = COUNTER_TYPES.filter((ct) => p.army.siegeCounters[ct] > 0).map((ct) => ({
    key: ct as string,
    name: SIEGE_COUNTERS[ct].name,
    count: p.army.siegeCounters[ct],
    integrity: p.army.siegeCounterIntegrity[ct] ?? 1,
    spec: SIEGE_COUNTERS[ct] as unknown as { gold: number; wood: number; stone: number; ore: number },
  }));
  const engineersBusy = gearKeys.reduce((s, t) => s + crewed[t] * SIEGE_GEAR[t].crew, 0);
  const engineersIdle = Math.max(0, p.army.siegeEngineers - engineersBusy);
  const enginesBuilt = gearKeys.reduce((s, t) => s + p.army.siegeGear[t], 0);
  const enginesManned = gearKeys.reduce((s, t) => s + crewed[t], 0);
  const enginesIdle = enginesBuilt - enginesManned;
  // Engineers to fully man every engine (extra needed beyond what we have).
  const crewNeeded = gearKeys.reduce((s, t) => s + p.army.siegeGear[t] * SIEGE_GEAR[t].crew, 0);
  const extraEngineersNeeded = Math.max(0, crewNeeded - p.army.siegeEngineers);

  const engCost = TRAINING_COSTS.siegeEngineer;
  const musterFree = level(p, "muster_hall") * TROOPS_PER_MUSTER_HALL - military(p);
  // One crew of your own for every twenty regulars in the line (ENGINEER_CAP). Losing soldiers
  // never dismisses one — the same rule as a shelled barracks, which keeps
  // every soldier and takes no new muster — so an army can sit above this
  // ceiling and simply raise no more.
  const crewCeiling = engineerCap(p);
  const crewRoom = crewCeiling - p.army.siegeEngineers;
  const canTrainEngineer =
    foundry >= 1 &&
    p.idlePeasants >= 1 &&
    musterFree >= 1 &&
    crewRoom >= 1 &&
    have.gold >= (engCost.gold ?? 0) &&
    have.wood >= (engCost.wood ?? 0) &&
    have.stone >= (engCost.stone ?? 0) &&
    have.ore >= (engCost.ore ?? 0);
  const engineerBlockReason = !(foundry >= 1)
    ? "Found the Engine Yard first"
    : p.idlePeasants < 1
      ? "No idle peasants to recruit"
      : musterFree < 1
        ? "No free Muster Hall bed"
        : crewRoom < 1
          ? crewRoom === 0
            ? `At the ceiling — your army carries ${crewCeiling.toLocaleString("en-US")} crews of your own, one for every ${Math.round(1 / ENGINEER_CAP)} regulars. Raise more troops to raise more crews, or hire them.`
            : `${(-crewRoom).toLocaleString("en-US")} over what your army can carry (${crewCeiling.toLocaleString("en-US")}). Nobody is dismissed, but none may be raised until the line grows back.`
          : "Not enough resources for one engineer";

  return (
    <>
      <Flash err={err} ok={ok} />
      <LearnLink href="/guide#battle">Siege engines &amp; the Battlements</LearnLink>
      <Panel title={`The Siege Works — Engine Yard level ${foundry}/10`}>
        <p style={{ marginBottom: 10 }}>
          Two halves, one Engine Yard. The <b>Siege Train</b> is what you march with when you
          attack; the <b>Battlements</b> are what your wall fights back with when you are attacked.
          The yard&rsquo;s ten levels unlock them in turn — only a level-10 yard owns the complete
          kit. Engineers crew the train and the Wall Engines; Wall Works and Wall Stores need
          nobody.
        </p>
        <div className="corps">
          <span className="corps-art">
            <TiredArt path="units/engineer" stamina={p.army.stamina} size={216} title="Siege Engineer" race={p.race} />
          </span>
          <div className="corps-body">
            <div className="corps-stats">
              <div className="corps-stat">
                <span className="corps-stat-num">{p.army.siegeEngineers}</span>
                <span className="corps-stat-label">Engineers</span>
              </div>
              <div className="corps-stat busy">
                <span className="corps-stat-num">{engineersBusy}</span>
                <span className="corps-stat-label">Crewing gear</span>
              </div>
              <div className="corps-stat idle">
                <span className="corps-stat-num">{engineersIdle}</span>
                <span className="corps-stat-label">Idle</span>
              </div>
              <div className={`corps-stat${enginesIdle > 0 ? " short" : ""}`}>
                <span className="corps-stat-num">
                  {enginesManned}
                  <span style={{ color: "var(--ink-soft)", fontWeight: 400 }}> / {enginesBuilt}</span>
                </span>
                <span className="corps-stat-label">Engines manned</span>
              </div>
            </div>

            {/* Have vs manned — the crux: an engine without a crew is firewood. */}
            {enginesIdle > 0 ? (
              <p className="siege-warn">
                ⚠ <b>{enginesIdle}</b> of your <b>{enginesBuilt}</b> engines stand <b>unmanned</b> —
                they cannot fire until crewed. Recruit <b>{extraEngineersNeeded}</b> more engineer
                {extraEngineersNeeded === 1 ? "" : "s"} to field the whole arsenal.
              </p>
            ) : enginesBuilt > 0 ? (
              <p style={{ fontSize: 13.5, color: "var(--green-dark)", margin: "0 0 8px" }}>
                ✓ All <b>{enginesBuilt}</b> engines are manned and ready to march.
              </p>
            ) : null}

            {/* Train engineers right here — the crews that activate the engines. */}
            <div className="siege-train">
              <CmdForm name="trainEngineers" path={path}>
                <span className="troop-form-label" style={{ marginRight: 6 }}>
                  Recruit engineers ({engCost.gold}
                  <ResIcon kind="gold" size={13} /> each)
                </span>
                <CountInput
                  ariaLabel="Engineers to train"
                  size={3}
                  disabled={!canTrainEngineer}
                  max={Math.min(
                    p.idlePeasants,
                    Math.max(0, musterFree),
                    Math.max(0, crewRoom),
                    maxAffordable(engCost, have),
                  )}
                />
                <ReqTip
                  heading="Recruit Siege Engineers"
                  body={`Raise idle peasants into the crews that man your siege train, your Tower Catapults and your Springalds — all three sit idle until crewed. Your own crews are capped at one for every ${Math.round(1 / ENGINEER_CAP)} regulars in your battle line (${crewCeiling.toLocaleString("en-US")} with the army you have); hired crews sit on top of that, and losing soldiers never dismisses a crew — it only stops you raising more. And the yard holds only ${SIEGE_STOCK_RATIO}× what your crews can man, counted separately for the Siege Train and the Wall Engines — engines you cannot crew are engines you may not keep. Each engineer of your own is worth ${SCORE.PER_ENGINEER} ranking points, a hired one ${SCORE.PER_MERC_ENGINEER}.`}
                  rows={[
                    { icon: <span className="costtip-ico">👥</span>, label: "Idle peasant", need: 1, have: p.idlePeasants },
                    { icon: <span className="costtip-ico">🔧</span>, label: "Crew slot", need: 1, have: Math.max(0, engineerCap(p) - p.army.siegeEngineers) },
                    { icon: <span className="costtip-ico">🛏</span>, label: "Muster Hall bed", need: 1, have: Math.max(0, musterFree) },
                    ...resReqs(engCost, have),
                  ]}
                  note="Per engineer — × the number you enter. Also needs the Engine Yard."
                  disabledReason={canTrainEngineer ? undefined : engineerBlockReason}
                >
                  <Btn
                    className={canTrainEngineer ? "btn" : "btn btn-no"}
                    disabled={!canTrainEngineer}
                  >
                    🔧 Train
                  </Btn>
                </ReqTip>
              </CmdForm>
              <span className="siege-train-note">
                Engineers are also raised in <a href="/troops">The Army</a> alongside your troops.
              </span>
            </div>
          </div>
        </div>
      </Panel>

      <div className="tabs">
        <a href="/siege?tab=offense" className={defensive ? "" : "on"}>
          ⚔ The Siege Train — your engines of attack
        </a>
        <a href="/siege?tab=defense" className={defensive ? "on" : ""}>
          🛡 The Battlements — your wall's defences
        </a>
      </div>

      {!defensive && (
        <Panel
          title="⚔ The Siege Train — your engines of attack"
          info="Engineers crew the heaviest engines first; uncrewed gear cannot be fielded, and enemy spies can sabotage it. The train marches on a castle attack, a revenge and a bombardment — never on a raid."
          guide="/guide#army"
        >
          <ul className="orders" style={{ marginBottom: 14 }}>
            <StandingOrder
              icon="🎯"
              title="Where the trebuchets aim"
              why={
                <>
                  A trebuchet can only throw its stone at one thing. In their Battlements it takes
                  the Tower Catapults first, then the Springalds, then the Hoardings.
                </>
              }
              command="setSiegeStance"
              field="stance"
              path={path}
              current={p.army.siegeStance ?? "balanced"}
              options={TREBUCHET_ORDERS}
            />
          </ul>
          <div className="card-grid">
            {offense.map((step) => {
              const t = step.gearKey!;
              const g = SIEGE_GEAR[t];
              const unlocked = foundry >= step.level;
              const costs: [ResKind, number][] = [
                ["wood", g.wood],
                ["stone", g.stone],
                ["ore", g.ore],
                ["gold", g.gold],
              ];
              return (
                <div className={`bcard${unlocked ? "" : " locked"}`} key={t}>
                  <div className="bcard-head">
                    <div>
                      <Info tip={ENGINE_TIP[t]} title={step.name} guide="/guide#battle">
                        <span className="bcard-name">{step.name}</span>
                      </Info>
                      <div className="bcard-sub">
                        {unlocked ? (
                          <span className="siege-chip on">✓ Yard {step.level}</span>
                        ) : (
                          <span className="siege-chip off">🔒 Needs Yard {step.level}</span>
                        )}
                      </div>
                    </div>
                    <div className="bcard-btns">
                      <CmdForm name="buySiegeGear" path={path}>
                        <input type="hidden" name="type" value={t} />
                        <CountInput ariaLabel={`${step.name} to forge`} size={3} max={maxAffordable(g, have)} />
                        <ReqTip
                          heading={`Forge ${step.name}`}
                          body={ENGINE_TIP[t]}
                          rows={resReqs(g, have)}
                          note={`Per engine — × the number you enter. Each needs ${g.crew} engineer${g.crew > 1 ? "s" : ""} to crew.`}
                          disabledReason={!unlocked ? `Needs Engine Yard level ${step.level} — raise it in Buildings → Military.` : undefined}
                        >
                          <Btn className="btn" disabled={!unlocked}>
                            Forge
                          </Btn>
                        </ReqTip>
                      </CmdForm>
                    </div>
                  </div>
                  <div className="bcard-main">
                    <span className="bcard-art">
                      <Art path={GEAR_ART[t]} size={216} title={step.name} />
                    </span>
                    <div className="bcard-body">
                      <CrewCost crew={g.crew} race={p.race} />
                      <Fielded owned={p.army.siegeGear[t]} crewed={crewed[t]} />
                      <ul className="bcard-costs" style={{ marginTop: 8 }}>
                        <li>
                          {costs
                            .filter(([, n]) => n > 0)
                            .map(([kind, n], i) => (
                              <span key={kind} style={{ display: "inline-flex", alignItems: "center", gap: 4, marginRight: i < costs.length - 1 ? 8 : 0 }}>
                                <ResIcon kind={kind} size={18} /> {n}
                              </span>
                            ))}
                        </li>
                      </ul>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          {discount > 0 && (
            <p style={{ fontSize: 13.5, marginTop: 10 }}>
              <span style={{ marginRight: 4 }}>🛡</span> Clan Wonder discount: −{Math.round(discount * 100)}%
            </p>
          )}
        </Panel>
      )}

      {defensive && (
        <Panel
          title="🛡 The Battlements — your wall's defences"
          info="Everything your garrison fights a siege with, used when you are attacked in a castle attack, a revenge or a bombardment. Wall Engines are crewed by engineers; Wall Works and Wall Stores need none — Fork Poles, Fire Pots, Boiling Oil and Rocks are worked by your footmen and cavalry, and the stores are spent when thrown. A raid is open country and uses none of it."
          guide="/guide#defense"
        >
          <ul className="orders" style={{ marginBottom: 14 }}>
            <StandingOrder
              icon="🎯"
              title="Where the Tower Catapults aim"
              why={
                <>
                  Their fire is shared across the besieger&rsquo;s trebuchets, ballistae and siege
                  towers. When one of those is beaten or absent, its share goes to the others.
                </>
              }
              command="setCatapultOrder"
              field="order"
              path={path}
              current={p.army.catapultOrder ?? "duel"}
              options={catapultOptions}
            />
            <StandingOrder
              icon="🔥"
              title="What the Fire Pots are thrown at"
              why={
                <>
                  {WALL_STORES.POTS_PER_ENGINE} pots burn one engine, and every pot thrown is gone.
                  You hold <b>{p.army.siegeCounters.fire_pots.toLocaleString("en-US")}</b>.
                </>
              }
              command="setFirePotOrder"
              field="order"
              path={path}
              current={p.army.firePotOrder ?? "towers"}
              options={FIRE_POT_ORDERS}
            />
            <StandingOrder
              icon="🧱"
              title="Which job on the parapet is manned first"
              why={
                <>
                  Fire Pots, Boiling Oil, Fork Poles and Rocks are worked by your footmen and cavalry
                  — one to a pot or a rock, {PARAPET.HANDS.boiling_oil} to a cauldron,{" "}
                  {PARAPET.HANDS.forkpoles} to a pole — and they still fight afterwards. A thin garrison mans them in this order until it runs out of hands.
                </>
              }
              command="setParapetOrder"
              field="order"
              path={path}
              current={p.army.parapetOrder ?? "towers"}
              options={PARAPET_ORDERS}
            />
          </ul>

          {BATTLEMENT_GROUPS.map((group) => (
            <section className="battlement-group" key={group.key}>
              <div className="battlement-group-head">
                <span className="battlement-group-name">{group.name}</span>
                <span className="battlement-group-does">{group.does}</span>
              </div>
              <div className="card-grid">
                {COUNTER_TYPES.filter((ct) => SIEGE_COUNTERS[ct].group === group.key).map((ct) => {
                  const c = SIEGE_COUNTERS[ct];
                  const unlocked = foundry >= c.foundryLevel;
                  const owned = p.army.siegeCounters[ct];
                  const room = siegeStockRoom(p, "counters", ct);
                  const crewless = c.crew === 0;
                  const costs: [ResKind, number][] = [
                    ["wood", c.wood],
                    ["stone", c.stone],
                    ["ore", c.ore],
                    ["gold", c.gold],
                  ];
                  const blocked = !unlocked
                    ? `Needs Engine Yard level ${c.foundryLevel} — raise it in Buildings → Military.`
                    : room <= 0
                      ? crewless
                        ? wallLevel === 0
                          ? "You have no wall to keep these on — raise The Walls first."
                          : `Your wall holds no more — a level ${wallLevel} wall has room for ${(owned + room).toLocaleString("en-US")}.`
                        : "Your engineers could not man any more — raise more crews first."
                      : undefined;
                  return (
                    <div className={`bcard${unlocked ? "" : " locked"}`} key={ct}>
                      <div className="bcard-head">
                        <div>
                          <Info tip={COUNTER_DETAIL[ct]} title={c.name} guide="/guide#defense">
                            <span className="bcard-name">{c.name}</span>
                          </Info>
                          <div className="bcard-sub">
                            {unlocked ? (
                              <span className="siege-chip on">✓ Foundry {c.foundryLevel}</span>
                            ) : (
                              <span className="siege-chip off">🔒 Needs Foundry {c.foundryLevel}</span>
                            )}
                          </div>
                        </div>
                        <div className="bcard-btns">
                          <CmdForm name="buySiegeCounter" path={path}>
                            <input type="hidden" name="type" value={ct} />
                            <CountInput
                              ariaLabel={`${c.name} to ${group.verb.toLowerCase()}`}
                              size={3}
                              max={Math.min(maxAffordable(c, have), room)}
                            />
                            <ReqTip
                              heading={`${group.verb} ${c.name}`}
                              body={`${c.does} ${COUNTER_DETAIL[ct]}`}
                              rows={resReqs(c, have)}
                              note={
                                crewless
                                  ? `Each — × the number you enter. No engineers needed. Room on your wall for ${room.toLocaleString("en-US")} more.`
                                  : `Each — × the number you enter. Needs ${c.crew} engineer${c.crew > 1 ? "s" : ""} to man it when you are attacked.`
                              }
                              disabledReason={blocked}
                            >
                              <Btn className="btn" disabled={!!blocked}>
                                {group.verb}
                              </Btn>
                            </ReqTip>
                          </CmdForm>
                        </div>
                      </div>
                      <p className="bcard-desc">{c.does}</p>
                      <div className="bcard-main">
                        <span className="bcard-art">
                          <Art path={COUNTER_ART[ct]} size={216} title={c.name} />
                        </span>
                        <div className="bcard-body">
                          {crewless ? (
                            <>
                              <span className="crew-cost">
                                <span className="crew-cost-note">no engineers needed</span>
                              </span>
                              <Stock
                                label={group.key === "store" ? "In store" : ct === "forkpoles" ? "On the wall" : "Built"}
                                owned={owned}
                                holds={owned + room}
                                gauge={group.key === "store" || ct === "forkpoles"}
                              />
                            </>
                          ) : (
                            <>
                              <CrewCost crew={c.crew} race={p.race} />
                              <Fielded owned={owned} crewed={counterCrewed[ct]} />
                            </>
                          )}
                          <ul className="bcard-costs" style={{ marginTop: 8 }}>
                            <li>
                              {costs
                                .filter(([, n]) => n > 0)
                                .map(([kind, n], i) => (
                                  <span key={kind} style={{ display: "inline-flex", alignItems: "center", gap: 4, marginRight: i < costs.length - 1 ? 8 : 0 }}>
                                    <ResIcon kind={kind} size={18} /> {n.toLocaleString("en-US")}
                                  </span>
                                ))}
                            </li>
                          </ul>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
          <p className="siege-train-note" style={{ marginTop: 10 }}>
            When you are attacked your engineers man the Wall Engines in this order: Tower
            Catapults, then Springalds. Fire Pots, Boiling Oil, Fork Poles and Rocks are worked by
            your footmen and cavalry instead. Your own siege train stays in its sheds.
          </p>
          {discount > 0 && (
            <p style={{ fontSize: 13.5, marginTop: 6 }}>
              <span style={{ marginRight: 4 }}>🛡</span> Clan Wonder discount: −{Math.round(discount * 100)}%
            </p>
          )}
        </Panel>
      )}

      {/* ── The engine yard ────────────────────────────────────────────────
          Engines are no longer bought once and forgotten. Counter fire wears
          them down, a worn engine throws weaker, and past the wreck line it is
          gone for good. Mending costs a third of building anew — which is why a
          long bombardment is a running expense, and why a ruler who is at the
          keyboard between volleys can hold out against one who is not. */}
      {[...ownedGear, ...ownedCounters].some((row) => !NEVER_WORN.has(row.key)) && (
        <Panel
          title="🔧 The Engine Yard — repair & salvage"
          info="Battered engines fire proportionally weaker, and below 20% health they are wreckage. Mending costs a third of building anew; breaking one up returns half."
          guide="/guide#battle"
        >
          <table className="tbl">
            <thead>
              <tr>
                <th>Engine</th>
                <th>Owned</th>
                <th>Condition</th>
                <th>Mend</th>
              </tr>
            </thead>
            <tbody>
              {[...ownedGear, ...ownedCounters].filter((row) => !NEVER_WORN.has(row.key)).map((row) => {
                const worn = row.integrity < 1;
                const pct = Math.round(row.integrity * 100);
                const tone =
                  row.integrity >= 0.85 ? "on" : row.integrity >= SIEGE_DESTROYED_BELOW + 0.15 ? "" : "off";
                const mend = {
                  gold: Math.round(row.spec.gold * row.count * (1 - row.integrity) * SIEGE_REPAIR_COST_FACTOR),
                  wood: Math.round(row.spec.wood * row.count * (1 - row.integrity) * SIEGE_REPAIR_COST_FACTOR),
                  stone: Math.round(row.spec.stone * row.count * (1 - row.integrity) * SIEGE_REPAIR_COST_FACTOR),
                  ore: Math.round(row.spec.ore * row.count * (1 - row.integrity) * SIEGE_REPAIR_COST_FACTOR),
                };
                return (
                  <tr key={row.key}>
                    <td>{row.name}</td>
                    <td>{row.count}</td>
                    <td>
                      <span className={`siege-chip ${tone}`}>{pct}%</span>
                      {worn && pct <= 35 && (
                        <span style={{ marginLeft: 6, fontSize: 12.5, opacity: 0.8 }}>
                          near the wreck line
                        </span>
                      )}
                    </td>
                    <td>
                      <CmdForm name="repairSiege" path={path}>
                        <input type="hidden" name="type" value={row.key} />
                        <ReqTip
                          heading={`Mend ${row.name}`}
                          body="Restores the whole type to full condition. Cost scales with the damage taken."
                          rows={[
                            { icon: <ResIcon kind="gold" size={16} />, label: "Gold", need: mend.gold, have: p.gold },
                            { icon: <ResIcon kind="wood" size={16} />, label: "Wood", need: mend.wood, have: p.resources.wood },
                            ...(mend.stone > 0
                              ? [{ icon: <ResIcon kind="stone" size={16} />, label: "Stone", need: mend.stone, have: p.resources.stone }]
                              : []),
                            { icon: <ResIcon kind="ore" size={16} />, label: "Ore", need: mend.ore, have: p.resources.ore },
                          ]}
                          disabledReason={!worn ? "These are sound — nothing to mend." : undefined}
                        >
                          <Btn className="btn" disabled={!worn}>
                            Mend
                          </Btn>
                        </ReqTip>
                      </CmdForm>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p style={{ fontSize: 13.5, color: "var(--ink-soft)", margin: "10px 0 0" }}>
            Need the gold more than the engines? The{" "}
            <a href="/blackmarket">Black Market</a> breaks them up for{" "}
            {Math.round(SIEGE_SALVAGE_VALUE * 100)}% of the build cost, but only engines in full repair
            can be sold.
          </p>
        </Panel>
      )}

    </>
  );
}
