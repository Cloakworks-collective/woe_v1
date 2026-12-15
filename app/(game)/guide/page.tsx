import Link from "next/link";
import { Art } from "@/components/Art";
import { Panel } from "@/components/Panel";
import {
  BLACK_MARKET,
  HOLD_CLOCKS,
  MARKET_FEE,
  MARKET_PRICE_MAX,
  MARKET_PRICE_MIN,
  ARMY_FLOORS,
  CHAT_LIMITS,
  CLAN_MUTE_DAYS,
  AID_SCORE_BAND,
  ALLIANCE,
  CLAN_BEACON,
  CLAN_BUILDING_HEALTH_MULTIPLE,
  CLAN_FOUNDING_GOLD,
  CLAN_PINS,
  CLAN_REPORTS_KEPT,
  CLAN_REVENGES_PER_BOMBARD,
  CLAN_STORAGE,
  CLAN_TAX,
  HALL,
  OUTSIDE_AID,
  TRUCE,
  TRUST,
  WAR,
  TICKS_PER_HOUR,
  WITHDRAW_MULTIPLE,
  WONDER_CLOCK_MIN_HEALTH,
  WONDER_DISCOUNT_PER_LEVEL,
  WONDER_MAX_LEVEL,
  WONDER_REQUIRES_STORAGE,
  wonderStorageNeed,
  WONDER_RESEARCH_DISCOUNT_PER_LEVEL,
  beaconGraceHours,
  clanStorageHolds,
  clanWorkCost,
  giftTaxAtWonder,
  withdrawTaxAtWonder,
  GOLD_PER_CIVILIAN_AT_FULL_TAX,
  REVENGE_WINDOW_HOURS,
  ACTION_TURNS,
  CASUALTY_SPLIT,
  HEARTHSWORN,
  LINE_HOLD,
  MATCHUP,
  PEACE_MERCY,
  SORTIE,
  DAMAGE_TAKEN,
  SIEGE_SALVAGE_VALUE,
  STAMINA,
  STEWARD_QUEUE_CAP,
  YIELD,
  TURNS_PER_DAY,
  WORK_QUEUE_CAP,
  workerOutputAtLevel,
  ATTACK_REFUSAL_RATIO,
  BOMBARD_INTENSITY,
  EXPERIENCE,
  MERCENARIES,
  SALVAGE,
  SCORE,
  WALL_EDGE,
  ENGINEER_CAP,
  CARAVAN_CAPACITY_PER_MARKET_LEVEL,
  COVERT_CAPS,
  SCOUT_OPS,
  SPY_OPS,
  LOOT,
  POP_GROWTH,
  SCATTERING,
  SCOUTING,
  MAX_FIELD_LEVEL,
  COVERT_LOG_DAYS,
  REGULAR_SPY_POWER,
  RESEARCH_DOUBT,
  SCOUT_ORDERS,
  SIEGE_GEAR,
  SPYING,
  UNREST,
  SIEGE_ACCURACY,
  WALL_BREACH_PIVOT,
  caravanDeliveryTurnsAt,
  goldShelterAtLevel,
  storageShelterAtLevel,
  maxLevel,
  BUILDING_INTEGRITY_FLOOR,
  CHURN,
  CLAN_REPAIR_COST_FACTOR,
  COUNTER_DUEL,
  DEFAULT_TAX_RATE,
  FOOD_UPKEEP_PER_PERSON,
  HOARDING,
  LUCK_SWING,
  MARKET_RECALL_LOSS,
  MAX_BUILDING_LEVEL,
  MERCHANTS_CHARTER,
  NEWCOMER_SHIELD_HOURS,
  PARAPET,
  RESEARCH_SWITCH_LOSS,
  SIEGE_FIRE,
  TRAINER_LEVEL_FOR_TIER,
  TURN_MINUTES,
  UNIT_STATS,
  VACATION_PRODUCTION_FACTOR,
  VACATION_RESEARCH_FACTOR,
  VACATION_RETURN_SHIELD_MIN_TICKS,
  VACATION_RETURN_SHIELD_TICKS,
  VACATION_TAX_FACTOR,
  WALL_STORES,
} from "@/lib/constants";
import { RESEARCH_FIELDS } from "@/lib/constants/research";
import { AGENTS_PER_HUMAN_CLAN, LETTERS_TO_AGENT_PER_DAY } from "@/lib/server/agentRules";
import { spyWork } from "@/lib/engine/spying";

export const metadata = { title: "Field Manual" };

export const dynamic = "force-dynamic";

const fmt = (n: number) => n.toLocaleString("en-US");

// Counted, never typed. Fields have been added to the Collegium several times
// and the manual quoted "10 fields", "7 ranked" and "9 of 12" in four different
// places, none of which had been true for a while.
const FIELD_COUNT = RESEARCH_FIELDS.length;
const RANKED_FIELDS = RESEARCH_FIELDS.filter((f) => f.ranked);
const SHADOW_FIELDS = RESEARCH_FIELDS.filter((f) => !f.ranked);

// The guard line, as a whole percent: below this share of troops to civilians
// the peasants scatter at dawn, and a discharge may not take you under it.
const GUARD_PCT = () => Math.round(SCATTERING.TROOP_RATIO * 100);


/** Scouts a realm of `people` needs at a given watch, with no Lodge of your
 *  own and the bare minimum of turns. The same arithmetic as the engine's
 *  scoutsNeeded, for the guide's table. */
const scoutsFor = (people: number, watch = 1) =>
  Math.ceil(
    Math.max(SCOUTING.SCOUTS_AT_LEAST, (SCOUTING.SCOUTS_AT_MOST * people) / (people + SCOUTING.POP_HALF)) * watch - 1e-9,
  );
const WATCH_FULL =
  () => 1 +
  SCOUTING.WATCH.SCOUTS_MAX +
  SCOUTING.LODGE_LEVELS_COUNTED * SCOUTING.WATCH.PER_LODGE_LEVEL +
  MAX_FIELD_LEVEL * SCOUTING.WATCH.PER_RESEARCH_LEVEL;
const HARDEST = Math.max(...SCOUT_OPS.map((o) => o.level));
const pc = (x: number) => `${Math.round(x * 1000) / 10}%`;
/** A multiple, as the manual writes one: ×2, ×1.9. */
const times = (x: number) => `×${Math.round(x * 100) / 100}`;
/** "4, 7 and 10". */
const listed = (xs: readonly (string | number)[]) =>
  xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;

// Everything below is DERIVED from the balance files, so that a figure the
// manual quotes moves when the constant behind it does.

/** Action turns banked in a day. */
const ACTION_TURNS_PER_DAY = () => TURNS_PER_DAY * ACTION_TURNS.PER_GAME_TURN;

/** The garrison's share of settlers: the most it can add, and the ladder up to
 *  it ("+4 at 20% troops-to-civilians, +8 at 25%, +10 at 30%"). */
const SAFETY_MAX = () => POP_GROWTH.SAFETY_TIERS.reduce((sum, t) => sum + t.add, 0);
const SAFETY_STEPS = () => POP_GROWTH.SAFETY_TIERS.map((t, i) => {
  const upTo = POP_GROWTH.SAFETY_TIERS.slice(0, i + 1).reduce((sum, x) => sum + x.add, 0);
  return `+${upTo} at ${pc(t.ratio)}${i === 0 ? " troops-to-civilians" : ""}`;
}).join(", ");

/** What Tradecraft is worth at mastery: the factor on a spy's work, and the
 *  divisor on the share caught. */
const TRADECRAFT_FULL = () => 1 + SPYING.TRADECRAFT_PER_LEVEL * MAX_FIELD_LEVEL;

/** Patience at its ceiling (spyPatience): the power factor, and the share of
 *  the caught it spares. */
const PATIENCE_FULL_POWER = () => 1 + SPYING.PATIENCE.POWER * (SPYING.PATIENCE.MAX_MULTIPLE - 1);
const PATIENCE_FULL_SPARED = () => SPYING.PATIENCE.DEATHS * (SPYING.PATIENCE.MAX_MULTIPLE - 1);

// The experience matchup ladder, read off EXPERIENCE.MATCHUP: the flat band an
// even fight sits in, what punching up pays from and to, and the size at or
// under which the multiplier stops being positive.
const XP_EVEN_ROWS = () => EXPERIENCE.MATCHUP.filter((m) => m.mult === 1);
const XP_EVEN_TOP = () => Math.max(...XP_EVEN_ROWS().map((m) => m.ratio));
const XP_EVEN_BAND = () => XP_EVEN_TOP() - 1;
const XP_UP_FROM = () => EXPERIENCE.MATCHUP.find((m) => m.ratio > XP_EVEN_TOP())?.mult ?? 1;
const XP_UP_TO = () => EXPERIENCE.MATCHUP[EXPERIENCE.MATCHUP.length - 1].mult;
const XP_BULLY_RATIO = () => Math.max(...EXPERIENCE.MATCHUP.filter((m) => m.mult <= 0).map((m) => m.ratio));

/** A heavy against a light of the same arm, power and health averaged over the
 *  three arms. */
const HEAVY_VS_LIGHT = () => {
  const arms = Object.values(UNIT_STATS);
  const sum = arms.reduce((n, a) => n + a.heavy.power / a.light.power + a.heavy.health / a.light.health, 0);
  return Math.round((sum / (arms.length * 2)) * 10) / 10;
};

/** What one spy does on a mission, as the guide's table words it. `learned`
 *  is the Tradecraft factor: 1 with none, 2 at level 5. */
function spyDoes(op: string, guild: number, learned: number): string {
  const v = spyWork(op as Parameters<typeof spyWork>[0], guild) * learned;
  const whole = (x: number) => Math.round(x).toLocaleString("en-US");
  switch (op) {
    case "torch_stores": return `${whole(v)} goods burned`;
    case "steal_resources": return `${whole(v)} goods taken`;
    case "steal_gold": return `${whole(v)} gold taken`;
    case "sabotage_walls": return `${whole(v)} wall health`;
    case "sabotage_siege":
    case "sabotage_battlements": return `${whole(v)} engine health`;
    case "incite_unrest":
    case "sow_doubt": return `${whole(v * 60)} minutes`;
    case "assassinate_scouts": return `1 scout per ${Math.round((1 / v) * 10) / 10} spies`;
    default: return `${Math.round(v * 100)}% chance of a level`;
  }
}

// A section of the field manual: anchored so pages can deep-link to it.
function Guide({
  id,
  title,
  illo,
  children,
}: {
  id: string;
  title: string;
  illo?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="panel guide-sec" id={id}>
      <h3>{title}</h3>
      <div className="body">
        {illo && (
          <span className="guide-illo">
            <Art path={illo} size={84} />
          </span>
        )}
        {children}
      </div>
    </section>
  );
}

export default function GuidePage() {
  return (
    <>
      <Panel title="📜 The Field Manual — how War of Empires is won">
        <p style={{ fontSize: 14.5, lineHeight: 1.6 }}>
          Everything you need to rule: what each part of the empire does, how to grow, how to fight,
          and how to win the era. Jump to a chapter, or read it through once — it&apos;s the whole
          game in a few minutes.
        </p>
        <div className="guide-toc">
          <Link href="#account">🔑 Your Account</Link>
          <Link href="#winning">🏆 Winning the Era</Link>
          <Link href="#grow">🌱 How to Grow</Link>
          <Link href="#army">⚔️ Building an Army</Link>
          <Link href="#battle">🔥 Battle Strategies</Link>
          <Link href="#shadows">🗡️ Spies &amp; Scouts</Link>
          <Link href="#scouting">👁 Scouting</Link>
          <Link href="#clans">🛡️ Clans</Link>
          <Link href="#ai-rulers">🤖 AI Rulers</Link>
          <Link href="#defense">🏰 Defending the Realm</Link>
          <Link href="#heralds">✉️ Letters &amp; Halls</Link>
          <Link href="#charter">👑 The Royal Charter</Link>
          <Link href="#strategy">🎯 Strategy &amp; First Days</Link>
        </div>
        <p style={{ fontSize: 13.5, fontWeight: 700, margin: "12px 0 4px", color: "var(--heading)" }}>
          ⚔️ The Advanced Manual — mastering the endgame
        </p>
        <div className="guide-toc">
          <Link href="#regulars">💀 Saving &amp; Killing Regulars</Link>
          <Link href="#clocks">👑 Ranking &amp; Starting the Clocks</Link>
          <Link href="#revenge">🗡️ Effective Revenge</Link>
          <Link href="#market-mastery">⚖️ Using the Market</Link>
          <Link href="#rich">💰 Getting Rich</Link>
        </div>
      </Panel>

      <Guide id="account" title="🔑 Your Account — one key, one empire an age" illo="buildings/hearthstead">
        <p>
          There is <b>no password and no email</b>. When you first raise a banner you are given a{" "}
          <b>magic link</b> — a single secret that is your account. Clicking it on any device signs
          that device in; pasting it into the box at the gate does the same. It never expires, and
          it is the only key you will ever need.
        </p>
        <p>
          Find it any time in the <Link href="/">Command View</Link>, under{" "}
          <b>🔑 Your magic link</b>. <b>Keep it secret — whoever holds it is you.</b> It cannot be
          reset or recovered, because nothing was ever collected that could prove the account is
          yours.
        </p>
        <h4>One key, two doors</h4>
        <ul>
          <li>
            <b>This empire</b>, in a browser.
          </li>
          <li>
            <b>The terminal client</b>: <code>node cli/woe.mjs link &lt;key&gt;</code>.
          </li>
        </ul>
        <h4>One empire per age</h4>
        <p>
          An account may hold <b>exactly one empire in each age</b>. When an age is sealed every
          empire in it is gone — the ladder, the clans, the armies — and your account founds a{" "}
          <b>new</b> one in the age that follows, with a different name and a different race if you
          like. Your account and your letters carry over; the empire does not.
        </p>
        <p className="guide-tip">
          💡 That rule is why alts cannot stuff a clan or feed a rank: the empire is bound to the
          account that founded it, and one account can only ever field one army.
        </p>
      </Guide>

      <Guide id="winning" title="🏆 Winning the Era — the goal of the game" illo="buildings/ironhold">
        <p>
          The game runs in <b>eras</b> (seasons). An era ends the moment someone wins, and{" "}
          <b>the next era is named after the winner</b> — that name is permanent. There are two
          paths to the crown, and both are a <b>race you can watch on the ladder</b>.
        </p>
        <h4>1 · Grand Overlord (solo)</h4>
        <ul>
          <li>
            Hold the <b>#1 ranking spot</b> for <b>{HOLD_CLOCKS.CUMULATIVE_HOURS} hours cumulative</b>{" "}
            (this clock never resets) <b>and</b> <b>{HOLD_CLOCKS.STREAK_HOURS} hours unbroken</b>{" "}
            (this streak resets every time you&apos;re knocked off #1).
          </li>
          <li>
            The clocks only tick while your realm holds <b>{fmt(ARMY_FLOORS.INDIVIDUAL)}+ people</b>{" "}
            (everyone of your own — peasants, workers, troops, engineers, spies and scouts; hired
            mercenaries never count),{" "}
            <b>and only if you have never joined a clan this age</b>. Gold cannot buy the solo
            crown, and neither can a clan&apos;s vault.
          </li>
          <li>
            Touching #1 isn&apos;t enough — you must <b>defend</b> it. Rivals will bombard, revenge,
            and scatter your people to break your streak.
          </li>
        </ul>
        <h4>2 · Clan Victory</h4>
        <p>
          The same two clocks, but for the <b>#1 clan</b> — its score is the sum of every member&apos;s
          score plus clan-building points. The clan must stay above{" "}
          <b>{fmt(ARMY_FLOORS.CLAN)}</b> people across its members (hired hands do not count) and have a{" "}
          <b>completed Clan Wonder</b> standing at {Math.round(WONDER_CLOCK_MIN_HEALTH * 100)}% health
          or better. Losing a clan war freezes the clocks for {WAR.NO_REDECLARE_HOURS} hours, and
          cracking the Wonder stops them, so both are direct plays against the leading clan&apos;s win.
        </p>
        <h4>What the ranking score measures — the visible empire</h4>
        <p>
          Your score is what a besieger outside your gate could see. <b>It counts:</b> civilian
          population, regular troops (by tier, and scaled by your race), <b>sellswords</b> at {pc(SCORE.MERC_POWER_FACTOR)} of
          that, spies and scouts, engineers, your <b>manned Tower Catapults and Springalds</b>, the Hoardings
          your wall has room for, wall level scaled by integrity, army veterancy, and the{" "}
          <b>{RANKED_FIELDS.length} ranked research fields</b> of {FIELD_COUNT}.
        </p>
        <p>
          <b>It counts for nothing:</b> your offensive siege train, Fork Poles and ammunition (Fire
          Pots, Boiling Oil, Rocks), gold and resources,
          civilian buildings and housing, and the {SHADOW_FIELDS.length} unranked research fields
          ({SHADOW_FIELDS.map((f) => f.name).join(", ")}). Wealth buys no prestige — the ladder tells a rival{" "}
          <i>whether</i> you are worth their turns, and only a scout tells them <i>how</i> to attack
          you. That is why your engines never appear. See the live race on your{" "}
          <Link href="/">Command View</Link>, the full <Link href="/rankings">ladder</Link>, or take
          it apart yourself in the <Link href="/tools/ranking">Ranking Calculator</Link>.
        </p>
      </Guide>

      <Guide id="grow" title="🌱 How to Grow — economy, population, research" illo="workers/farmers">
        <p>
          One turn is <b>{TURN_MINUTES} minutes</b>; a full day is <b>{TURNS_PER_DAY} turns</b>. Everything below
          runs every turn while you&apos;re offline.
        </p>
        <h4>Peasants → workers or soldiers</h4>
        <p>
          New settlers arrive every dawn — <b>{POP_GROWTH.MIN}/day up to {POP_GROWTH.MAX}/day</b>, and the four things that
          decide it are all yours to change: a flat <b>+{POP_GROWTH.BASE} base</b>, up to <b>+{SAFETY_MAX()}</b> for a garrison
          that makes people feel safe ({SAFETY_STEPS()}), up to{" "}
          <b>+{POP_GROWTH.PROSPERITY_MAX}</b> for the four resource buildings (work to be had — storage does not count), and
          up to <b>+{POP_GROWTH.WALLS_PER_LEVEL * maxLevel("walls")}</b> for walls (+{POP_GROWTH.WALLS_PER_LEVEL} a level, scaled by how intact they are). Arrivals that find
          no vacant bed walk on and are lost, so build Hearthsteads ahead of growth. The breakdown
          is on your <Link href="/">Command View</Link>. On the{" "}
          <Link href="/train">Workers &amp; Levy</Link> page you assign peasants
          as <b>workers</b> (who produce gold &amp; resources every turn) or train them into{" "}
          <b>military</b>, <b>spies</b>, or <b>scouts</b>.
        </p>
        <h4>The tax dial — your gold engine</h4>
        <ul>
          <li>
            Tax runs <b>0–100%</b>. Higher tax = more gold, but your producers make fewer resources
            (they&apos;re the same workers). Around{" "}
            <b>{fmt(GOLD_PER_CIVILIAN_AT_FULL_TAX * DEFAULT_TAX_RATE * TURNS_PER_DAY)} gold per citizen per
            day</b> at the {pc(DEFAULT_TAX_RATE)} default. Set it on the <Link href="/">Command View</Link>.
          </li>
          <li>
            <b>Coin is plentiful; goods are not.</b> A worker digs{" "}
            <b>{fmt(workerOutputAtLevel(1))}/turn at building level 1</b>, rising to{" "}
            <b>{fmt(workerOutputAtLevel(MAX_BUILDING_LEVEL))}</b> at level {MAX_BUILDING_LEVEL} — while your treasury fills far
            faster. So the binding question is rarely &ldquo;can I afford it&rdquo; and almost
            always <b>&ldquo;can I get the materials&rdquo;</b>. That makes the{" "}
            <Link href="/market">Bazaar</Link> and the{" "}
            <Link href="/blackmarket">Black Market</Link> the centre of the economy: gold is how you
            buy goods, and goods are what everything is built from. It also makes a{" "}
            <b>raid</b> on somebody&apos;s unstored stockpile worth far more than their purse.
          </li>
          <li>
            Bank gold in the Counting House and shelter goods in your storehouses — anything loose
            is lootable.
          </li>
        </ul>
        <h4>Food is life</h4>
        <p>
          Your people eat <b>{FOOD_UPKEEP_PER_PERSON} food each per turn</b>. If food hits zero,{" "}
          <b>everything freezes</b> — production, research, taxes, growth, even attacking — until
          they&apos;re fed. Keep farmers ahead of your population, and buy food at the{" "}
          <Link href="/market">Bazaar</Link> in a pinch.
        </p>
        <h4>Buildings</h4>
        <p>
          On the <Link href="/buildings">Buildings</Link> page: production buildings raise output,
          storage buildings <b>shelter resources from raids</b> ({fmt(storageShelterAtLevel(1))} of
          each good at level 1, {times(storageShelterAtLevel(2) / storageShelterAtLevel(1))} with every level; the Counting House starts at{" "}
          {fmt(goldShelterAtLevel(1))} gold), housing
          drives population growth, and knowledge/trade/military buildings unlock research, the
          market, and higher troop tiers. Builds are instant if you can afford them.
        </p>
        <h4>Research — the Collegium</h4>
        <p>
          <Link href="/research">The Collegium</Link> has <b>{FIELD_COUNT} fields × {MAX_FIELD_LEVEL} levels</b>. Any field is
          researchable at any time — the Collegium only sets the <b>speed</b> (its level lifts how
          much research each of your scholars banks per turn). But every level you earn, in{" "}
          <i>any</i> field, makes the <b>next one costlier</b> — a single global, escalating price —
          so the <b>order you research is the strategy</b>, and you can never master all {FIELD_COUNT}.
          Assign researchers on the <Link href="/train">Workers</Link> page; switching fields
          forfeits <b>{pc(RESEARCH_SWITCH_LOSS)}</b> of the progress banked toward the current one. {RANKED_FIELDS.length}{" "}
          fields also raise your ranking score; the {SHADOW_FIELDS.length} that do not are{" "}
          <b>{SHADOW_FIELDS.map((f) => f.name).join(", ")}</b> — it would be a strange ladder that
          advertised how deep your spy service runs. <b>Statecraft</b> multiplies your{" "}
          <i>tax income</i>, not your workshops.
        </p>
        <p className="guide-tip">
          💡 Early game: raise housing + production, keep food positive, pick <b>one</b> research
          lane, and stay under your shield while you build a base.
        </p>
      </Guide>

      <Guide id="army" title="⚔️ Building an Army — troops, tiers, mercenaries" illo="units/footman">
        <p>
          Raise soldiers straight from idle peasants on <Link href="/troops">The Army</Link> — there
          is no warrior middle step. Pick one of the three combat classes at a light → medium → heavy
          tier (heavier = more power, more resources &amp; ore). Each tier needs only its trainer
          at that level, plus a free Muster Hall bed. The Forge sharpens every blade but gates no
          tier:
        </p>
        <ul>
          <li>
            <b>Footmen</b> — melee infantry; the backbone of any wall assault.
          </li>
          <li>
            <b>Archers</b> — fire before melee; damage spreads across the whole enemy army.
          </li>
          <li>
            <b>Cavalry</b> — strike from the flanks, hit hardest, best in open-field raids.
          </li>
          <li>
            <b>Siege engineers</b> — crew your siege train when you attack and your Tower Catapults
            and Springalds when you are attacked. You may raise one for every{" "}
            {Math.round(1 / ENGINEER_CAP)} regulars in your battle line, at the{" "}
            <Link href="/siege">Siege Works</Link>. They show on the ladder, and so do the Tower
            Catapults and Springalds they man; the siege train does not.
          </li>
        </ul>
        <h4>Mercenaries — rented muscle</h4>
        <p>
          Hire mercs on <Link href="/troops">The Army</Link> in the same arms and tiers as your own
          troops — a heavy-cavalry sellsword needs Knights&rsquo; Stables {TRAINER_LEVEL_FOR_TIER.heavy}, just like the
          real thing. They cost <b>only gold</b> (no peasants) and are a shield for your
          veterans <b>within their own arm</b>. Damage walks light → medium → heavy and a whole
          rank dies before the next is touched, so sellswords in a <i>cheaper</i> rank take
          everything before your heavier regulars are reached; in a rank they share with your own
          they take {Math.round(CASUALTY_SPLIT.MERC_SHARE * 100)}% of what lands. Hired footmen do
          nothing for your archers or cavalry: match the arm. Hiring is a <b>one-time price</b> — they draw no wage and
          cannot desert — but they are capped at{" "}
          <b>{Math.round(MERCENARIES.CAP_RATIO * 100)}% of the regulars of their own arm</b>, they
          take a Muster Hall bed like anyone else, and they are{" "}
          <b>paid off the moment too few of your own remain to command them</b>. They score{" "}
          <b>{pc(SCORE.MERC_POWER_FACTOR)}</b> of what a regular does on the ladder and never count toward the victory floors.
        </p>
        <h4 id="veterancy">Veterancy &amp; stamina</h4>
        <ul>
          <li>
            Veterancy is an <b>uncapped ledger of experience points</b>, not a bar that fills. Every{" "}
            <b>{fmt(EXPERIENCE.POINTS_PER_STEP)} points</b> is another <b>+{pc(EXPERIENCE.POINTS_PER_STEP / EXPERIENCE.POINTS_FOR_DOUBLE)}</b> to the{" "}
            <i>power and the health</i> of your regulars, so{" "}
            <b>{fmt(EXPERIENCE.POINTS_FOR_DOUBLE)}</b> is +100% and nothing stops it there. You earn
            it by killing and <b>spend it by dying</b> — veterancy lives in the veterans. Sellswords
            earn none and cost none when they die — but while they stand in your line they fight
            exactly as your own do, with your race, your veterancy and your steel.
          </li>
          <li>
            Fighting drains <b>stamina</b>, and the drain scales with the damage you{" "}
            <i>dealt</i> — swinging hard tires an army, holding a line does not. Low stamina weakens
            attack and defence alike. Rest costs turns + food, or it recovers passively at {STAMINA.PASSIVE_RECOVERY_PER_TURN}/turn.
          </li>
        </ul>
      </Guide>

      <Guide id="battle" title="🔥 Battle Strategies — attack modes, phases, warfare" illo="units/cavalry">
        <p>
          Every attack costs <b>{ACTION_TURNS.ATTACK_COST} action turns</b> (you earn {ACTION_TURNS.PER_GAME_TURN} per game turn, start with {ACTION_TURNS.START}). Find
          targets on the <Link href="/rankings">ladder</Link> — there&apos;s no map — and launch
          straight from each empire&apos;s row there — <b>⚔ Attack</b>, <b>🏹 Scout</b> and{" "}
          <b>🗡 Spy</b> each have their own button, and the sidebar&apos;s <b>Take Action</b> group
          opens the same ladder at your own rank with just that one order showing.
        </p>
        <h4>The four attack modes</h4>
        <ul>
          <li>
            <b>Raid</b> — steal goods left <i>outside</i> storage (never gold): a rolled share, at
            most <b>{Math.round(LOOT.PEACE_CEILING * 100)}%</b> in peace and {LOOT.WAR_SHARE >= 1 ? "all of it" : pc(LOOT.WAR_SHARE)} in a clan
            war. Field army vs field army: no walls, no siege phase. The bread-and-butter income
            raid.
          </li>
          <li>
            <b>Siege (&ldquo;castle attack&rdquo;)</b> — the main offensive: siege engines batter the
            walls, then you take the <b>gold outside their vault</b> — on the same terms as a raid.
            Gold only: goods are the raid&rsquo;s job.
          </li>
          <li>
            <b>Revenge</b> — to <b>kill troops</b>. Opens for {REVENGE_WINDOW_HOURS}h after you&apos;re attacked; ignores
            low stamina and broken walls, gives the defender <b>no chance to yield</b>, and{" "}
            <b>chains</b> (revenge re-arms the victim&apos;s window). It does <i>not</i> reach someone
            on vacation — but nobody may depart while owing you one, so the door was never open.
          </li>
          <li>
            <b>Bombard</b> — your trebuchets alone, following a <b>target list</b> you set. By
            default they shoot the Tower Catapults, then the wall down to the breach at{" "}
            <b>{Math.round(WALL_BREACH_PIVOT * 100)}%</b>, then the town behind it — all in the same
            bombardment. In the town you may aim at <b>Storehouses</b> or <b>Producers</b>, or let
            the stones fall at random. It takes no loot and no salvage. Your line army does not
            fight, but it must cover the gun-line: leave the engines uncovered and the garrison can
            sally at them. One exchange like any other attack, but it lands with{" "}
            <b>{BOMBARD_INTENSITY}× the weight</b> — a sustained barrage rather than a single throw.
            Pure sabotage of a rival&apos;s score, and the softening blow before a castle attack.
          </li>
        </ul>
        <h4>Standing orders</h4>
        <p>
          These decisions are made <i>before</i> the march, on{" "}
          <Link href="/strategy">Strategy</Link>, and they hold until you change them. A
          garrison has three more for its wall — where the Tower Catapults aim, what the Fire Pots
          are thrown at, and which job on the parapet is manned first — covered under{" "}
          <Link href="#defense">Defending the Realm</Link>.
        </p>
        <ul>
          <li>
            <b>Where your trebuchets aim</b> — a stone can only be thrown once, so you give them a
            list: Tower Catapults, Springalds, Hoardings and the wall, in the order you choose.
            They shoot the first until it is wrecked, and what is left goes to the next. Rank the catapults first and you duel them; rank
            the wall first and you take their fire unanswered to breach sooner. Either way the
            tower shoots first: your trebuchets answer only with what the catapults left
            standing, so an even duel goes to the defender. Of the stones
            that miss the Battlements, {pc(SIEGE_FIRE.MISS_ONTO_WALL)} strike the wall beneath them; stones that miss the
            wall are lost. You keep <b>two lists</b>: one for a castle attack or a revenge, one
            for a bombardment. A bombardment shoots the wall only down to the breach and sends
            everything left into the town, where you may tell it to look for{" "}
            <b>storehouses</b> or <b>producers</b>. That aim holds as often as your trebuchets
            find a building at all ({Math.round(SIEGE_ACCURACY.buildings.from * 100)}%, up to{" "}
            {Math.round(SIEGE_ACCURACY.buildings.to * 100)}% with Siegecraft); otherwise the stones
            fall at random.
          </li>
          <li>
            <b>The sortie</b> — whether your defenders ride out to meet an attacker or hold the
            wall. Cavalry gain nothing behind stone and everything in the open, so a cavalry-heavy
            defence wants it and a footman-heavy one almost certainly does not. Riding out is{" "}
            <b>not free</b>, and your captains will refuse it outright if the host is under{" "}
            <b>{SORTIE.MIN_STAMINA} stamina</b> or your hired horse and foot have fallen below{" "}
            <b>{Math.round(SORTIE.MIN_SCREEN * 100)}% of the hire cap</b> — tired men with no screen hold the wall instead. Even then, the gates only
            open if your horse and foot together outweigh their screen{" "}
            <b>{SORTIE.TRIGGER_RATIO}×</b>. Once they are out it is{" "}
            the <b>same fight as the open field</b>, with one edge: <b>surprise</b>. Everything
            your sallying horse and foot land is worth{" "}
            <b>+{Math.round(SORTIE.SURPRISE * 100)}%</b>. Their horse hold{" "}
            <b>{LINE_HOLD.CAVALRY} of your riders each</b>, their footmen{" "}
            <b>{LINE_HOLD.FOOTMEN_VS_CAVALRY} each</b> of those that get round the horse; your own
            footmen are held <b>{LINE_HOLD.FOOTMEN} each</b> by theirs and{" "}
            <b>{LINE_HOLD.CAVALRY_VS_FOOTMEN} each</b> by their horse — counted in <i>men</i>, so a
            screen protects a siege train by being NUMEROUS. Whatever gets past is in among the
            engines, and splits in two: {pc(SORTIE.ENGINE_SHARE)} wrecks them, at{" "}
            <b>{SORTIE.ENGINE_WRECK}×</b>, and the rest fights the archers and engineers standing
            there, who are caught out of their element and die as light footmen. That split
            is the default order, <b>Both</b>; you can instead send the riders at the{" "}
            <b>Engines and crews</b> or at the{" "}
            <b>Archers</b> alone (the engines and crews are spared while any archer is left). The
            besieger answers with an order of their own: archers who <b>stand</b> share the blow
            and so shield the engineers; archers who <b>fall back</b> take {pc(SORTIE.ARCHER_STEP)} as much, fight
            nobody, and leave the engineers to take the rest. Against a sally at the engines and
            crews, standing archers are hit at {pc(SORTIE.ARCHER_STEP)} and archers who fall back at {pc(SORTIE.ARCHER_STEP ** 2)}: a sally
            never spares them outright. There is
            no falling back from a sally aimed at the archers, or with no engine or engineer left
            to cover them.
            Engines are <b>battered, not burned</b>: it takes several sorties to put a trebuchet
            past repair. The same sally answers a <b>bombardment</b>: bring a siege train without a host to cover it and the garrison rides out at your gun-line. <b>A revenge is never met with a sortie</b> — an answering strike expects
            the gates shut.
          </li>
        </ul>
        <h4>How a battle resolves — one exchange, not a war</h4>
        <p>
          An attack is <b>a single exchange</b>. There are no rounds and nobody &ldquo;breaks&rdquo;:
          the two hosts trade blows once, down a fixed order of battle, and then you both go home
          and count the dead. That is deliberate. You draw <b>{ACTION_TURNS_PER_DAY()} action turns a
          day</b> and an attack costs <b>{ACTION_TURNS.ATTACK_COST}</b>, so a serious aggressor throws up to{" "}
          {Math.floor(ACTION_TURNS_PER_DAY() / ACTION_TURNS.ATTACK_COST)} strikes at
          the same target — <b>the campaign is the unit of war</b>, and one attack is a blow inside
          it. What used to be settled by grinding through rounds is now settled by coming back
          tomorrow.
        </p>
        <p>
          The order: <b>1. the engine duel</b> (their Battlements shoot at your engines and yours
          shoot back; Fire Pots are thrown) → <b>2. the climb</b> (Fork Poles push ladders off and
          Rocks come down on the ropes; whoever is still on a rope, ladder or tower gets over) →{" "}
          <b>3. the walls</b> (rams and trebuchets on the masonry, ballistae and Springalds on the
          troops) → <b>4. archers</b> → <b>5. the cavalry charge</b> → <b>6. the lines meet</b> —
          ram crews drop the beams and join in once the gate gives → <b>7. the sortie</b>, if the
          defender has ordered one. A standing wall makes its defenders{" "}
          <b>+{Math.round(WALL_EDGE.BASE * 100)}%</b> harder to kill — but only against attackers
          still climbing it: against troops who got over, it is worth nothing. A{" "}
          <b>raid skips everything before the archers</b>: it is open field, no walls, no engines.
        </p>
        <p>
          <b>Who wins:</b> whoever lost the <i>smaller share</i> of the health they marched in with.
          Not who is left standing, not who did more damage in absolute terms — the proportion. A
          tie goes to the defender, and a defender wiped out loses whatever the arithmetic says.
          Every battle carries <b>±{pc(LUCK_SWING)} luck</b> on each side.
        </p>
        <h4>When a defender lays down arms</h4>
        <p>
          Before a blow is struck, a garrison decides whether the fight is worth having. It{" "}
          <b>yields</b> if either is true:
        </p>
        <ul>
          <li>
            The attacker outweighs them by <b>{YIELD.WORTH_ADVANTAGE}×</b> on{" "}
            <b>power plus health together</b> — the whole worth of a host, so a glass-cannon army
            and a wall of shields are judged by the same measure.
          </li>
          <li>
            Or they are <b>spent</b>: stamina below <b>{STAMINA.MERCY_FLOOR}</b> (or{" "}
            <b>{STAMINA.MERCY_FLOOR_WAR}</b> in a declared clan war, where a host holds out
            longer). Slow, stubborn
            armies tend to break this way — they win the arithmetic long after they have run out of
            legs.
          </li>
        </ul>
        <p>
          A yield <b>saves the soldiers and surrenders the stores</b>: the garrison loses nobody,
          and the attacker takes what was outside the vault. <b>Revenge ignores it entirely</b> —
          it is the one blow that always draws blood, and therefore the only answer to a rival who
          turtles behind repeated surrenders.
        </p>
        <h4>Who dies, and who dodges</h4>
        <p>
          Damage walks <b>light → medium → heavy</b>, and <b>everyone in a rank dies before the
          next is touched</b>. Where hired blades and your own share a rank, the hired take{" "}
          <b>{Math.round(CASUALTY_SPLIT.MERC_SHARE * 100)}%</b> of what lands there. Then skill
          decides how many of those blows tell: a <b>footman turns{" "}
          {Math.round((1 - DAMAGE_TAKEN.footman) * 100)}%</b> of them behind his shield,{" "}
          <b>cavalry {Math.round((1 - DAMAGE_TAKEN.cavalry) * 100)}%</b>, and an{" "}
          <b>archer only {Math.round((1 - DAMAGE_TAKEN.archer) * 100)}%</b> — hands full of bow, no
          shield, standing still to shoot. A hired blade dodges exactly as well as your own: an
          archer is an archer whoever is paying. What your own have that no contract buys is each
          other — they are <b>hearthsworn</b>, fighting beside their neighbours and in front of
          their own roofs, and a man who goes down is dragged back behind the shields. It takes{" "}
          <b>{HEARTHSWORN.RESOLVE}×</b> the damage to kill one of your regulars; a sellsword who
          falls is stepped over.
        </p>
        <p>
          <b>Arms have their marks.</b> Archers hit footmen{" "}
          <b>+{Math.round(MATCHUP.ARCHERS_VS_FOOTMEN * 100)}%</b> and cavalry{" "}
          <b>+{Math.round(MATCHUP.ARCHERS_VS_CAVALRY * 100)}%</b> harder, and a garrison&rsquo;s
          archers another <b>+{Math.round(MATCHUP.ARCHERS_ON_WALL * 100)}%</b> from a standing
          wall. Cavalry that reach your archers hit them{" "}
          <b>+{Math.round(MATCHUP.CAVALRY_VS_ARCHERS * 100)}%</b> harder and footmen{" "}
          <b>+{Math.round(MATCHUP.FOOTMEN_VS_ARCHERS * 100)}%</b> — keep a line in front of the
          bows. In open country cavalry ride down footmen{" "}
          <b>+{Math.round(MATCHUP.CAVALRY_VS_FOOTMEN_IN_OPEN * 100)}%</b> harder; at a castle it
          is the footmen who have the edge on horse,{" "}
          <b>+{Math.round(MATCHUP.FOOTMEN_VS_CAVALRY_AT_WALLS * 100)}%</b>. And outside a declared
          clan war <b>{Math.round(PEACE_MERCY.FEWER_DEATHS * 100)}% fewer</b> die of any blow:
          raiders take prisoners, warring clans do not.
        </p>
        <p className="guide-tip">
          💡 Winning is binary and it is not the point. You win to take the loot; you attack{" "}
          <i>again and again</i> to grind their sellswords away and get at the regulars underneath.
        </p>
        <h4>Stripping the fallen</h4>
        <p>
          Whoever carries the field <b>strips the dead of both sides</b>:{" "}
          <b>{Math.round(SALVAGE.GOLD_SHARE * 100)}% of the gold</b> that hired the fallen
          sellswords and <b>{Math.round(SALVAGE.ORE_SHARE * 100)}% of the ore</b> that armed the
          fallen regulars. It comes off bodies, not out of storehouses, so it is{" "}
          <b>on top of the haul</b>, it is never cut to {pc(LOOT.YIELD_FACTOR)} by a surrender, and{" "}
          <b>a revenge that loots nothing still comes home with it</b>. Engineers are not stripped,
          and a bombard has no salvage at all, even when the garrison sallies.
        </p>
        <h4>Killing population — the real weapon</h4>
        <p>
          Killing <b>regular troops kills actual population</b> — the worst blow you can land (and
          hard, since mercs die first). And <b>scattering</b>: if a defender&apos;s troops fall below{" "}
          <b>{GUARD_PCT()}% of their civilians</b> at the daily reset, unprotected peasants flee down to that
          line. Bombard + revenge to scatter a leader&apos;s people is the classic{" "}
          <b>anti-Overlord</b> play — it cuts their score and can freeze their victory clock.
        </p>
        <h4 id="experience">What a battle pays in experience</h4>
        <p>
          Points are a <b>ledger</b>, tallied from what actually happened rather than awarded in
          flat lumps for showing up:
        </p>
        <ul>
          <li>
            <b>+{EXPERIENCE.PER_CASUALTY}</b> for every enemy you kill. If you were the{" "}
            <b>attacker</b>, each <i>veteran regular</i> among them pays{" "}
            <b>+{EXPERIENCE.ATTACKER_PER_VETERAN} more</b>, so{" "}
            {EXPERIENCE.PER_CASUALTY + EXPERIENCE.ATTACKER_PER_VETERAN} in all. A defender is paid{" "}
            {EXPERIENCE.PER_CASUALTY} for anyone he kills, regular or sellsword.
          </li>
          <li>
            <b>Experience lives in your veterans.</b> Lose a tenth of them and you lose a tenth of
            your points, whoever won. The share is taken from what you had before the battle, then
            the battle&apos;s award is added.
          </li>
          <li>
            A regular is a <b>recruit</b> for his first {EXPERIENCE.RECRUIT_HOURS} hours. He fights
            at plain strength with no veterancy bonus, costs no experience if he falls or is sent
            home, and pays his killer only {EXPERIENCE.PER_CASUALTY}. Recruits trained in the same
            hour come of age together.
          </li>
          <li>
            Sending veterans home costs <b>{pc(EXPERIENCE.DISCHARGE_FACTOR)}</b> of the share that losing them would. The newest
            recruits are sent first, and cost nothing.
          </li>
          <li>
            Then the whole thing is multiplied by <b>the matchup</b> — their ranking score against
            yours. An even fight (within roughly ±{pc(XP_EVEN_BAND())}) pays <b>×1</b>. Punching up pays{" "}
            <b>×{XP_UP_FROM()} rising to ×{XP_UP_TO()}</b> as you approach the refusal line. Attacking somebody{" "}
            <b>{pc(XP_BULLY_RATIO())} of your size or less the multiplier goes NEGATIVE</b>: massacring a minnow does not
            merely teach your army nothing, it costs you points, and it costs more the more
            thoroughly you do it.
          </li>
          <li>
            <b>Revenge never counts as bullying</b> — answering a blow you did not choose is floored
            at ×{EXPERIENCE.REVENGE_MATCHUP_FLOOR} however small they are.
          </li>
          <li>
            One battle pays at most <b>{Math.round(EXPERIENCE.CAP_SHARE * 100)}% of the experience
            you already hold</b>, and never less than <b>{fmt(EXPERIENCE.CAP_FLOOR)} points</b>, ±{pc(EXPERIENCE.LUCK)}
            luck. There is no limit on what a battle can cost you.
            Anyone <b>{Math.round((ATTACK_REFUSAL_RATIO - 1) * 100)}%+ stronger</b> than you, your
            troops simply refuse to march.
          </li>
        </ul>
        <p className="guide-tip">
          💡 Combo play: raid to drain stamina → bombard to breach walls → siege for the gold. And
          keep your own troops above {GUARD_PCT()}% of civilians, always.
        </p>
      </Guide>

      <Guide id="shadows" title="🗡️ Spies & Scouts — the shadow war" illo="units/spy">
        <p>
          Two arms share one pool of <b>spy turns</b>. <b>Scouts</b> read a rival from outside the
          walls and are never caught; the next chapter, <Link href="#scouting">Scouting</Link>, is
          theirs. <b>Spies</b> go over the wall to burn, steal and break, and they can be caught.
          Both are sent from any empire&apos;s row on the <Link href="/rankings">ladder</Link>, or
          from the War Council on their profile. You may keep spies up to{" "}
          <b>{pc(COVERT_CAPS.PER_ARM)}</b> of your people and scouts up to another{" "}
          <b>{pc(COVERT_CAPS.PER_ARM)}</b>; hired ones sit on top, in proportion to your own. Reports
          from both arms are kept for <b>{COVERT_LOG_DAYS} days</b>.
        </p>
        <h4>The {SPY_OPS.length} spy missions</h4>
        <p>
          One mission for each level of your <b>Shadow Guild</b>. Each spy costs{" "}
          {SPYING.TURNS_PER_LEVEL} spy turns per mission level, {times(SPYING.TURNS_PER_LEVEL / SCOUTING.TURNS_PER_LEVEL)} a scout.
        </p>
        <table className="tbl">
          <thead>
            <tr><th>Mission</th><th>Guild level</th><th>Turns for each spy</th><th>What it does</th></tr>
          </thead>
          <tbody>
            {SPY_OPS.map((o) => (
              <tr key={o.name}>
                <td><b>{o.name}</b></td>
                <td className="num">{o.level}</td>
                <td className="num">{o.level * SPYING.TURNS_PER_LEVEL}</td>
                <td>{o.desc}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h4>How a mission is decided</h4>
        <p>
          You pick three things: <b>a mission</b>, <b>how many spies</b>, and <b>how many spy turns</b>.
          There is no number you must send. What matters is your party&apos;s <b>strength</b>: its
          power against the spies that realm needs.
        </p>
        <ul>
          <li>
            <b>Spies needed</b> come from the size of the realm, on the same curve as scouts, times
            its <b>watch</b>, which runs from 1 to {SPYING.WATCH.MAX} (see below).
          </li>
          <li>
            <b>Your power</b> is your hired spies, plus your own counted {REGULAR_SPY_POWER} times
            over. A party fills from the hired first, so your own go only when you send more than
            you have hired.
          </li>
          <li>
            <b>At full strength</b> every spy does all of its work. A thinner party does a matching
            share of it. Sending more than is needed adds work, since the work is per spy.
          </li>
          <li>
            <b>Turns above the least they will go for</b> add power and save lives: +{pc(SPYING.PATIENCE.POWER)}{" "}
            power and {pc(SPYING.PATIENCE.DEATHS)} fewer spies caught at double, {times(PATIENCE_FULL_POWER())} the power and{" "}
            <b>{PATIENCE_FULL_SPARED() >= 1 ? "nobody caught" : `${pc(PATIENCE_FULL_SPARED())} fewer caught`}</b> at{" "}
            {times(SPYING.PATIENCE.MAX_MULTIPLE)}. Turns beyond that are not taken.
          </li>
        </ul>
        <h4>How many are caught</h4>
        <ul>
          <li>
            <b>At full strength:</b> {pc(SPYING.DEATHS.PER_LEVEL)} of the party per mission level,
            so {pc(SPYING.DEATHS.PER_LEVEL * SPY_OPS[0].level)} on {SPY_OPS[0].name} and {pc(SPYING.DEATHS.PER_LEVEL * SPY_OPS[SPY_OPS.length - 1].level)} on{" "}
            {SPY_OPS[SPY_OPS.length - 1].name}. A bigger party never takes it lower.
          </li>
          <li>
            <b>Short of full strength:</b> {pc(SPYING.DEATHS.SHORTFALL / 10)} more for every tenth
            you are short.
          </li>
          <li>
            <b>Tradecraft</b> divides it, to {pc(1 / TRADECRAFT_FULL())} at level {MAX_FIELD_LEVEL}. <b>A clan war</b> multiplies it by{" "}
            {SPYING.DEATHS.WAR}. <b>A watch set to hunt</b> multiplies it by {SPYING.WATCH.HUNT}.
          </li>
          <li>
            <b>A caught spy is dead.</b> While a hired spy is in the party, the one caught is hired{" "}
            {pc(SPYING.DEATHS.HIRED_SHARE)} of the time. Once the hired are gone, it is your own.
          </li>
          <li>
            <b>One caught spy names you.</b> Your victim learns who sent them and their revenge
            opens. A raid in which nobody is caught leaves no name.
          </li>
        </ul>
        <h4>When they refuse</h4>
        <ul>
          <li>
            <b>Too few turns.</b> They tell you the least they would have gone for.
          </li>
          <li>
            <b>Too dangerous.</b> If more than {pc(SPYING.DEATHS.REFUSE_ABOVE)} of them would be
            caught, they will not go. More spies, more turns or better Tradecraft changes their
            answer. They do not tell you how well that realm is watched.
          </li>
          <li>
            <b>Either way</b> you lose {SPYING.WASTED.TURNS} spy turns or{" "}
            {pc(SPYING.WASTED.SHARE)} of the turns you offered, whichever is more.
          </li>
        </ul>
        <h4>What one spy does</h4>
        <p>
          Your <b>Shadow Guild</b> level sets it, and each level of <b>Tradecraft</b> adds{" "}
          {pc(SPYING.TRADECRAFT_PER_LEVEL)}, {times(TRADECRAFT_FULL())} at level {MAX_FIELD_LEVEL}. Multiply by the spies you send.
        </p>
        <table className="tbl">
          <thead>
            <tr><th>Mission</th><th>Guild just unlocked</th><th>Guild {MAX_BUILDING_LEVEL}</th><th>Guild {MAX_BUILDING_LEVEL}, Tradecraft {MAX_FIELD_LEVEL}</th></tr>
          </thead>
          <tbody>
            {SPY_OPS.map((o) => (
              <tr key={o.name}>
                <td><b>{o.name}</b></td>
                <td className="num">{spyDoes(o.id, o.level, 1)}</td>
                <td className="num">{spyDoes(o.id, MAX_BUILDING_LEVEL, 1)}</td>
                <td className="num">{spyDoes(o.id, MAX_BUILDING_LEVEL, TRADECRAFT_FULL())}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <ul>
          <li>
            <b>Goods and gold:</b> spies take what lies outside the storehouses and the vault first.
            What is inside takes {SPYING.BANKED_SPIES} times the spies, so storing your goods cuts
            your losses to {pc(1 / SPYING.BANKED_SPIES)} but does not end them.
          </li>
          <li>
            <b>The wall</b> can never be brought below {pc(SPYING.WALL_FLOOR)} of its health by spies.
          </li>
          <li>
            <b>Engines</b> are wrecked whole, the lowest health first: rams ({SIEGE_GEAR.rams.health}),
            ballistae ({SIEGE_GEAR.ballistae.health}), trebuchets ({SIEGE_GEAR.trebuchets.health}), siege
            towers ({SIEGE_GEAR.siege_towers.health}). What is left of the blow damages the next ones.
            On the wall only Springalds, Tower Catapults and Hoardings can be reached; pots, oil, rocks
            and poles cannot.
          </li>
          <li>
            <b>Unrest and Doubt</b> can never have more than {SPYING.LINGER_HOURS_MAX} hours outstanding.
            Unrest cuts taxes and production by {pc(UNREST.TAX_PENALTY)} and stops settlers; Doubt cuts
            research by {pc(RESEARCH_DOUBT.RESEARCH_PENALTY)}.
          </li>
          <li>
            <b>Assassination</b> kills at most {pc(SPYING.ASSASSINATE_MAX)} of their scouts in one
            mission.
          </li>
          <li>
            <b>Stolen learning</b> copies one level of the field where they are furthest ahead of
            you. Stolen levels may be at most {pc(SPYING.STOLEN_RESEARCH_MAX)} of all the levels you
            hold.
          </li>
          <li>
            <b>A clan war</b> multiplies wall and engine damage by {SPYING.WAR_DAMAGE}. It changes nothing else a spy does.
          </li>
        </ul>
        <h4>Your scouts are your guard</h4>
        <p>
          Every scout you keep is on watch without being ordered. The watch multiplies the spies an
          enemy needs against you, from 1 up to {SPYING.WATCH.MAX}:
        </p>
        <table className="tbl">
          <thead>
            <tr><th>Your scouts</th><th>Balanced watch</th><th>On a focused mission</th><th>On the other missions</th></tr>
          </thead>
          <tbody>
            {[0, 50, 200, 500, 1000].map((scouts) => {
              const part = (SPYING.WATCH.SCOUTS_MAX * scouts) / (scouts + SPYING.WATCH.SCOUTS_HALF);
              const x = (f: number) => `×${(1 + part * f).toFixed(2)}`;
              return (
                <tr key={scouts}>
                  <td className="num">{scouts.toLocaleString("en-US")}</td>
                  <td className="num">{x(1)}</td>
                  <td className="num">{x(SPYING.WATCH.FOCUS)}</td>
                  <td className="num">{x(SPYING.WATCH.OFF_FOCUS)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p>
          Your Ranger&apos;s Lodge adds {SPYING.WATCH.PER_LODGE_LEVEL} a level and your Pathfinding{" "}
          {SPYING.WATCH.PER_RESEARCH_LEVEL} a level on top. On the <Link href="/strategy?tab=defending">Strategy</Link>{" "}
          page you choose what the scouts guard hardest:
        </p>
        <ul>
          {(Object.keys(SCOUT_ORDERS) as (keyof typeof SCOUT_ORDERS)[]).map((k) => (
            <li key={k}>
              <b>{SCOUT_ORDERS[k].name}.</b> {SCOUT_ORDERS[k].does}
            </li>
          ))}
        </ul>
        <p>
          An enemy who runs <b>Map Standing Orders</b> sees which you chose, and{" "}
          <b>Assassinate the Scouts</b> thins the watch for everything that follows.
        </p>
        <p>
          <b>A clan&apos;s Beacon widens the watch of every member</b> by{" "}
          {Math.round(CLAN_BEACON.WATCH_PER_LEVEL * 100)}% a level, on top of their own and past the
          ceiling of {SPYING.WATCH.MAX}. See <Link href="#clans">Clans</Link>.
        </p>
        <h4>Two reports for every mission</h4>
        <p>
          You get a report of what your spies did, how strong the party was and who was caught. Your
          victim gets one too: what was lost, how their watch stood, how many spies were taken, and
          your name if any were. They are never told how many came.
        </p>
        <p>
          <b>If your spies did any damage, your report also says what is left</b>: the goods and gold
          still there, loose and vaulted, the wall&apos;s health, the engines still standing or the
          scouts still alive. A party that achieved nothing learned nothing. In a clan you can share
          the report from its own page.
        </p>
        <p>
          Spies and scouts <b>count on the ladder</b>: {SCORE.PER_AGENT} points each,{" "}
          {times(SCORE.PER_AGENT / SCORE.PER_ENGINEER)} an engineer, and {SCORE.PER_MERC_AGENT} for hired ones. Tradecraft and Pathfinding score nothing.
        </p>
      </Guide>

      <Guide id="scouting" title="👁 Scouting — what you can learn, and what it costs">
        <p>
          With ten standing orders on each side, a battle is half decided before it starts. Scouts
          are how you read a rival before you march. You pick three things: <b>a mission</b>,{" "}
          <b>how many scouts</b> to send, and <b>how many spy turns</b> to give them. Scouts are{" "}
          <b>never caught</b>, and the target is never told.
        </p>
        <h4>The {SCOUT_OPS.length} missions</h4>
        <table className="tbl">
          <thead>
            <tr><th>Mission</th><th>Lodge level</th><th>Turns for each scout</th><th>What it shows</th></tr>
          </thead>
          <tbody>
            {SCOUT_OPS.map((o) => (
              <tr key={o.name}>
                <td><b>{o.name}</b></td>
                <td className="num">{o.level}</td>
                <td className="num">{o.level * SCOUTING.TURNS_PER_LEVEL}</td>
                <td>{o.desc}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h4>What decides the cost</h4>
        <ul>
          <li>
            <b>The size of the realm sets the scouts.</b> More people means more scouts, but the
            climb is steep for small realms and nearly flat for large ones. No realm needs more
            than {SCOUTING.SCOUTS_AT_MOST} before its watch is counted.
          </li>
          <li>
            <b>Their watch raises the scouts, up to {times(WATCH_FULL())}.</b> Their own scouts add up to{" "}
            {pc(SCOUTING.WATCH.SCOUTS_MAX)} (the first {SCOUTING.WATCH.SCOUTS_HALF} give half of that, and each one
            after gives less). Their Ranger&apos;s Lodge adds {pc(SCOUTING.WATCH.PER_LODGE_LEVEL)} a level and
            their Pathfinding {pc(SCOUTING.WATCH.PER_RESEARCH_LEVEL)} a level. If they are in a clan
            with a Beacon, all of that is {Math.round(CLAN_BEACON.WATCH_PER_LEVEL * 100)}% wider again
            for each Beacon level.
          </li>
          <li>
            <b>The mission sets the turns for each scout.</b> Each Lodge level unlocks one mission,
            and each mission costs more turns per scout than the one before.
          </li>
          <li>
            <b>Your Ranger&apos;s Lodge cuts the scouts you need</b> by {pc(SCOUTING.LODGE_RELIEF)} a level.
          </li>
          <li>
            <b>Your Pathfinding cuts the turns</b> by {pc(SCOUTING.RESEARCH_RELIEF)} a level.
          </li>
          <li>
            <b>Extra turns stand in for scouts.</b> Give a party twice the least it will ride for
            and it does the work of a party {pc(SCOUTING.EXTRA_TURNS_RELIEF)} larger than it is. Turns beyond{" "}
            {times(SCOUTING.TURNS_CAP_MULTIPLE)} the least are not taken.
          </li>
        </ul>
        <h4>A rough idea of the numbers</h4>
        <p>
          Scouts for a fully reliable report, before your own Lodge and Pathfinding are counted,
          on the fewest turns the party will ride for. The form does not tell you these for a given rival: their watch is
          for you to find out.
        </p>
        <table className="tbl">
          <thead>
            <tr>
              <th>Their people</th>
              <th>Scouts, unwatched</th>
              <th>Scouts, fully watched</th>
              <th>Turns, {SCOUT_OPS[0].name}</th>
              <th>Turns, {SCOUT_OPS[SCOUT_OPS.length - 1].name}</th>
            </tr>
          </thead>
          <tbody>
            {[500, 1500, 3000, 5000, 10000].map((people) => {
              const least = scoutsFor(people);
              const most = scoutsFor(people, WATCH_FULL());
              const turns = (scouts: number, difficulty: number) =>
                Math.ceil(scouts * SCOUTING.TURNS_PER_LEVEL * difficulty - 1e-9);
              return (
                <tr key={people}>
                  <td className="num">{people.toLocaleString("en-US")}</td>
                  <td className="num">{least}</td>
                  <td className="num">{most}</td>
                  <td className="num">{turns(least, 1)} to {turns(most, 1)}</td>
                  <td className="num">{turns(least, HARDEST)} to {turns(most, HARDEST)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p>
          A Lodge at level {SCOUTING.LODGE_LEVELS_COUNTED} takes {pc(SCOUTING.LODGE_RELIEF * SCOUTING.LODGE_LEVELS_COUNTED)} off the scouts
          in this table, and Pathfinding {MAX_FIELD_LEVEL} takes {pc(SCOUTING.RESEARCH_RELIEF * MAX_FIELD_LEVEL)} off the turns.
        </p>
        <h4>What can go wrong</h4>
        <ul>
          <li>
            <b>Too few turns: the scouts refuse to ride.</b> They tell you the least they would have
            gone for. That figure is only the least, and more buys a surer report.
          </li>
          <li>
            <b>Too few scouts: the mission fails.</b> A report that would be less than{" "}
            {pc(SCOUTING.MIN_RELIABILITY)} reliable is not filed at all.
          </li>
          <li>
            <b>Both cost the same:</b> {SCOUTING.WASTED.TURNS} spy turns or {pc(SCOUTING.WASTED.SHARE)} of the turns
            you offered, whichever is more.
          </li>
        </ul>
        <h4>How far to trust a report</h4>
        <p>
          Reliability is the share of the scouts needed that you actually sent, moved a few points
          either way by luck. Send a little over what is needed and the report is certain. Every
          report states its reliability, and every line carries its own margin:
        </p>
        <ul>
          <li>
            <b>A number</b> can be off by up to the missing share. At 90% reliable, ten trebuchets
            may read as nine, ten or eleven, and the line says <i>±10%</i>.
          </li>
          <li>
            <b>A level or an order</b> is right about as often as the report is reliable, and the
            line says <i>90% sure</i>. A wrong level is one step out. A wrong order shows some
            other order, and a wrong list has two neighbours swapped.
          </li>
          <li>
            <b>At {pc(SCOUTING.MIN_RELIABILITY)}</b>, {pc(1 - SCOUTING.MIN_RELIABILITY)} of orders are wrong and you cannot tell which.
            Treat such a report as a rumour.
          </li>
        </ul>
        <p>
          A report is what was true when the scouts looked. Orders can be changed in a moment, so
          scout close to the hour you mean to attack.
        </p>
      </Guide>

      <Guide id="clans" title="🛡️ Clans — strength in numbers" illo="clan/crest">
        <p>
          On the <Link href="/clan">Clan</Link> page you can <b>found a clan for {fmt(CLAN_FOUNDING_GOLD)} gold</b>{" "}
          or petition to join one. A clan pools goods in a shared Storage, shelters its members from
          part of their tax, makes war cheaper for all of them, and can win the age together. Once
          you fly a banner the page opens into six tabs: <Link href="/clan">Hall</Link> (roster, orders and
          the gate), <Link href="/clan/works">Works</Link>, <Link href="/clan/vault">Vault</Link>,{" "}
          <Link href="/clan/reports">Reports</Link>, <Link href="/clan/chat">Chat</Link> and{" "}
          <Link href="/clan/war">War Front</Link>.
        </p>

        <h4>Size and seats</h4>
        <p>
          The <b>Clan Hall</b> sets how many members a clan holds and how many Officers it seats.
          There is always one Leader and one Vice-Leader.
        </p>
        <table className="tbl">
          <thead>
            <tr><th>Hall</th><th>Members</th><th>Officers</th><th>Tax penalty members feel</th><th>Cost</th></tr>
          </thead>
          <tbody>
            {HALL.map((h) => {
              const cost = clanWorkCost("hall", h.level)!;
              return (
                <tr key={h.level}>
                  <td className="num">{h.level}</td>
                  <td className="num">{h.memberCap}</td>
                  <td className="num">{h.officers}</td>
                  <td className="num">{Math.round(h.taxPenaltyFelt * 100)}%</td>
                  <td>{h.level === 1 ? `${fmt(cost.gold)} gold, to found the clan` : `${fmt(cost.gold)} gold + ${fmt(cost.each)} each`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="guide-tip">
          &ldquo;Each&rdquo; in every cost here means that much wood, that much stone and that much ore.
        </p>
        <table className="tbl">
          <thead>
            <tr><th>Seat</th><th>May do</th></tr>
          </thead>
          <tbody>
            <tr><td><b>Leader</b></td><td>Everything below, and name the Vice and the Officers, and pass the leadership on.</td></tr>
            <tr><td><b>Vice-Leader</b></td><td>Admit, refuse and invite members. Declare war, make truces and alliances. Pin notices. Everything an Officer may.</td></tr>
            <tr><td><b>Officer</b></td><td>Raise and repair the works. Remove plain members. Silence a member in the hall.</td></tr>
            <tr><td><b>Member</b></td><td>Give to and take from Storage, send aid, share reports, fight, and bombard enemy works.</td></tr>
          </tbody>
        </table>
        <p>
          <b>Joining.</b> You petition; the Leader or Vice admits or refuses. A refusal is final
          unless they later invite you. <b>Leaving</b>, or being removed, leaves everything you gave
          in Storage, takes back the reports you shared, and bars you from any clan for {CHURN.REJOIN_COOLDOWN_HOURS} hours.{" "}
          {CHURN.MAX_DEPARTURES_PER_ERA} departures in an age and no clan will have you until the next.
        </p>

        <h4>The four works</h4>
        <p>
          All four are paid from <b>Clan Storage first</b>. Whatever Storage cannot cover comes from
          the stores of the Leader, Vice or Officer who gives the order, loose goods before vaulted,
          and that counts as a gift to the clan exactly as a deposit would. Repairs are paid the
          same way.
        </p>
        <table className="tbl">
          <thead>
            <tr><th>Work</th><th>Levels</th><th>What it gives</th><th>When it is cracked</th></tr>
          </thead>
          <tbody>
            <tr>
              <td><b>Storage</b></td><td className="num">{CLAN_STORAGE.MAX_LEVEL}</td>
              <td>The shared pool. Pays for the other works. Levels {listed(Object.values(WONDER_REQUIRES_STORAGE))} unlock Wonder {listed(Object.keys(WONDER_REQUIRES_STORAGE))}.</td>
              <td>It holds less. What is inside stays; nothing more goes in.</td>
            </tr>
            <tr>
              <td><b>Hall</b></td><td className="num">{HALL.length}</td>
              <td>Members, Officer seats, and shelter from the production penalty of your own tax rate.</td>
              <td>It shelters less tax. It still holds as many members.</td>
            </tr>
            <tr>
              <td><b>Beacon</b></td><td className="num">{CLAN_BEACON.MAX_LEVEL}</td>
              <td>
                More hours of grace when war is declared on you, and every member&apos;s watch against
                scouts and spies {Math.round(CLAN_BEACON.WATCH_PER_LEVEL * 100)}% wider per level.
              </td>
              <td>Fewer of the hours it adds, and less watch. The first {CLAN_BEACON.BASE_GRACE_HOURS} hours are never lost.</td>
            </tr>
            <tr>
              <td><b>Wonder</b></td><td className="num">{WONDER_MAX_LEVEL}</td>
              <td>Cheaper war, cheaper research, less lost when goods move. Complete, it is the price of clan victory.</td>
              <td>Every discount shrinks. Under {Math.round(WONDER_CLOCK_MIN_HEALTH * 100)}% health it holds no victory clock.</td>
            </tr>
          </tbody>
        </table>

        <h4>Clan Storage</h4>
        <table className="tbl">
          <thead>
            <tr><th>Level</th><th>Holds, each resource</th><th>Holds, gold</th><th>Cost: gold</th><th>Cost: each</th></tr>
          </thead>
          <tbody>
            {Array.from({ length: CLAN_STORAGE.MAX_LEVEL }, (_, i) => i + 1).map((l) => {
              const cost = clanWorkCost("storage", l)!;
              return (
                <tr key={l}>
                  <td className="num">{l}</td>
                  <td className="num">{fmt(clanStorageHolds(l, "wood"))}</td>
                  <td className="num">{fmt(clanStorageHolds(l, "gold"))}</td>
                  <td className="num">{fmt(cost.gold)}</td>
                  <td className="num">{fmt(cost.each)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <ul>
          <li>Only <b>loose</b> goods can be given. Draw them out of your own vault first.</li>
          <li>
            You may take up to <b>{WITHDRAW_MULTIPLE} times what you have given</b>, for each resource.
            What you paid toward a work counts as given. Someone who never gives can never take.
          </li>
          <li>
            A withdrawal loses <b>{Math.round(withdrawTaxAtWonder(0) * 100)}%</b> on the way, less with a
            Wonder. What you take counts in full against your allowance, not just what arrives.
          </li>
        </ul>

        <h4>Clan Wonder</h4>
        <table className="tbl">
          <thead>
            <tr>
              <th>Level</th><th>War costs</th><th>Research</th><th>Lost on a gift between members</th>
              <th>Lost on a withdrawal</th><th>Needs Storage</th><th>Cost</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: WONDER_MAX_LEVEL + 1 }, (_, l) => l).map((l) => {
              const cost = clanWorkCost("wonder", l);
              return (
                <tr key={l}>
                  <td className="num">{l === 0 ? "none" : l}</td>
                  <td className="num">{l === 0 ? "—" : `−${Math.round(WONDER_DISCOUNT_PER_LEVEL * l * 100)}%`}</td>
                  <td className="num">{l === 0 ? "—" : `−${Math.round(WONDER_RESEARCH_DISCOUNT_PER_LEVEL * l * 100)}%`}</td>
                  <td className="num">{Math.round(giftTaxAtWonder(l) * 100)}%</td>
                  <td className="num">{Math.round(withdrawTaxAtWonder(l) * 100)}%</td>
                  <td className="num">{l === 0 ? "—" : wonderStorageNeed(l)}</td>
                  <td>{cost ? `${fmt(cost.gold)} gold + ${fmt(cost.each)} each` : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p>
          &ldquo;War costs&rdquo; are mercenaries, troop training and siege gear. The clan victory clock
          needs Wonder {WONDER_MAX_LEVEL} standing at <b>{Math.round(WONDER_CLOCK_MIN_HEALTH * 100)}% health or better</b>.
          Below that the clock stops; it does not reset, and starts again when the Wonder is mended.
        </p>

        <h4>Clan Beacon</h4>
        <table className="tbl">
          <thead>
            <tr><th>Level</th><th>Grace when war is declared on you</th><th>Members&apos; watch</th><th>Cost</th></tr>
          </thead>
          <tbody>
            {Array.from({ length: CLAN_BEACON.MAX_LEVEL + 1 }, (_, l) => l).map((l) => {
              const cost = clanWorkCost("beacon", l);
              return (
                <tr key={l}>
                  <td className="num">{l === 0 ? "none" : l}</td>
                  <td className="num">{beaconGraceHours(l)} hours</td>
                  <td className="num">{l === 0 ? "—" : `+${Math.round(CLAN_BEACON.WATCH_PER_LEVEL * l * 100)}%`}</td>
                  <td>{cost ? `${fmt(cost.gold)} gold + ${fmt(cost.each)} each` : "free"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <ul>
          <li>
            <b>Grace.</b> While it lasts, blows against your members land at peacetime rates and your
            works cannot be bombarded. It guards <i>your</i> side only: burn higher than your enemy
            and you strike at war rates while they still cannot.
          </li>
          <li>
            <b>Watch.</b> It multiplies each member&apos;s own watch, so scouts and spies sent against
            any of you need bigger parties. It is not held to the ceiling a realm&apos;s own watch
            stops at.
          </li>
        </ul>

        <h4>Sending goods to another ruler</h4>
        <table className="tbl">
          <thead>
            <tr><th>To</th><th>Lost on the way</th><th>Limits</th></tr>
          </thead>
          <tbody>
            <tr>
              <td><b>A member of your clan</b></td>
              <td>{CLAN_TAX.GIFT_BY_WONDER.map((t) => `${Math.round(t * 100)}%`).join(", ")} by Wonder level</td>
              <td>
                You may send {WITHDRAW_MULTIPLE} times what you have taken from the clan, and they may be
                given {WITHDRAW_MULTIPLE} times what they have put in.
              </td>
            </tr>
            <tr>
              <td><b>A member of an allied clan</b></td>
              <td>{Math.round(CLAN_TAX.OUTSIDE_GIFT * 100)}%, whatever Wonder either clan has</td>
              <td>
                Each day you may send {fmt(OUTSIDE_AID.PER_ERA_DAY)} of a resource for every day the era
                has run ({fmt(OUTSIDE_AID.PER_ERA_DAY * 10)} on day 10, {fmt(OUTSIDE_AID.PER_ERA_DAY * 30)} on
                day 30), and {OUTSIDE_AID.GOLD_MULTIPLE} times that in gold. Nobody may be sent more than {fmt(OUTSIDE_AID.ERA_TOTAL)} of
                a resource, or {fmt(OUTSIDE_AID.ERA_TOTAL * OUTSIDE_AID.GOLD_MULTIPLE)} gold, from outside
                their clan in an era, whoever sends it.
              </td>
            </tr>
          </tbody>
        </table>
        <p>
          Either way only loose goods can be sent, and both empires must be within{" "}
          <b>{Math.round(AID_SCORE_BAND * 100)}%</b> of each other&apos;s ranking score. Everything lost is
          burned. Aid is sent from the clan roster: open the clan&apos;s page and choose Help beside a name.
        </p>

        <h4>The four stances between clans</h4>
        <table className="tbl">
          <thead>
            <tr><th>Stance</th><th>How it starts</th><th>What it means</th><th>How it ends</th></tr>
          </thead>
          <tbody>
            <tr>
              <td><b>Neutral</b></td><td>The default.</td><td>Nothing.</td><td>—</td>
            </tr>
            <tr>
              <td><b>Allied</b></td>
              <td>One Leader or Vice offers, the other clan&apos;s accepts.</td>
              <td>
                Members cannot attack or spy on each other. They see each other&apos;s roster as their own
                clan does, share reports, and can send each other aid.
              </td>
              <td>Either side ends it. Sharing stops at once; the bar on striking holds {ALLIANCE.ENDING_HOURS} hours more.</td>
            </tr>
            <tr>
              <td><b>At war</b></td>
              <td>A Leader or Vice declares. No consent is asked.</td>
              <td>
                Once each side&apos;s grace is spent: {times(1 + WAR.DAMAGE_BONUS)} damage both ways, raids take everything left
                outside the storehouses, and clan works can be bombarded.
              </td>
              <td>
                One side is {fmt(WAR.NET_REGULAR_KILLS_TO_WIN)} regular kills ahead, a truce holds, or no
                blow lands for {WAR.STALE_HOURS} hours.
              </td>
            </tr>
            <tr>
              <td><b>Truce</b></td>
              <td>Two clans at war: one offers, the other accepts.</td>
              <td>No blow for {TRUCE.HARD_HOURS} hours; then one blow ends it.</td>
              <td>It becomes peace after {TRUCE.TOTAL_HOURS} hours, or it is broken.</td>
            </tr>
          </tbody>
        </table>

        <h4>Alliances</h4>
        <ul>
          <li>A clan may hold <b>{ALLIANCE.MAX}</b>. An alliance that is ending still counts until it is gone.</li>
          <li>
            None can be made with a clan you are at war with, within <b>{ALLIANCE.AFTER_WAR_DAYS} days</b>{" "}
            of a war between you, or while a revenge is still owed between your members and theirs.
          </li>
          <li>
            You cannot declare war on an ally. End the alliance, wait out the {ALLIANCE.ENDING_HOURS}{" "}
            hours, then declare.
          </li>
          <li>Scouts may still ride against an ally; they only look.</li>
        </ul>

        <h4>War, and what the winner takes</h4>
        <p>
          A clan may fight as many wars as it likes. A clan&apos;s score is the enemy{" "}
          <b>regulars its members kill in their own attacks</b>. What a defender kills at his own
          wall is on nobody&apos;s tally, and mercenaries never count. The first clan to be{" "}
          <b>{fmt(WAR.NET_REGULAR_KILLS_TO_WIN)} ahead</b> wins.
        </p>
        <p>
          Not every war has a winner. If a truce holds, or no blow lands for {WAR.STALE_HOURS} hours,
          the war ends in peace and nothing goes on either record.
        </p>
        <p>When a war is won:</p>
        <ul>
          <li>
            Every loser gives up <b>{Math.round(WAR.XP_TRANSFER * 100)}%</b> of their army&apos;s
            experience. It is added together and <b>split equally</b> among the winning members.
          </li>
          <li>
            <b>Reparations.</b> For {WAR.TRIBUTE_HOURS} hours,{" "}
            {Math.round(WAR.TRIBUTE_RATE * 100)}% of what each loser&apos;s realm makes each turn goes
            into the winner&apos;s Clan Storage, even when it is full. It is taken from loose goods
            first, then the vault.
          </li>
          <li>
            The share is measured against what your realm made <b>when the war was declared</b> as
            well as what it makes now, and whichever is more counts. Idling your workers saves you
            nothing.
          </li>
          <li>
            Anyone who was in the losing clan in the {WAR.LOSER_LOOKBACK_HOURS} hours before the
            defeat pays both, wherever they are now.
          </li>
          <li>
            Until the reparations are paid, nobody may join or leave the losing clan or be removed
            from it, and nobody paying may go on vacation. A leaving, a removal or a vacation asked
            for in that time waits, and happens when the last reparation ends.
          </li>
          <li>The loser&apos;s victory clocks are frozen for {WAR.NO_REDECLARE_HOURS} hours.</li>
        </ul>
        <p>
          However a war ends, the two clans cannot declare on each other for{" "}
          <b>{WAR.NO_REDECLARE_HOURS} hours</b> or ally for <b>{ALLIANCE.AFTER_WAR_DAYS} days</b>.
        </p>

        <h4>A truce, step by step</h4>
        <table className="tbl">
          <thead>
            <tr><th>Stage</th><th>How long</th><th>What may happen</th></tr>
          </thead>
          <tbody>
            <tr>
              <td><b>Waiting</b></td>
              <td>until no revenge is owed, {TRUCE.QUEUE_HOURS} hours at most</td>
              <td>
                No new fight may start. Two rulers with a revenge between them may go on striking each
                other until they stop. If it has not begun in {TRUCE.QUEUE_HOURS} hours it lapses and the
                war goes on.
              </td>
            </tr>
            <tr>
              <td><b>Closed</b></td>
              <td>hours 0 to {TRUCE.HARD_HOURS}</td>
              <td>No attack, no spies, no bombardment between the two clans.</td>
            </tr>
            <tr>
              <td><b>Open</b></td>
              <td>hours {TRUCE.HARD_HOURS} to {TRUCE.TOTAL_HOURS}</td>
              <td>A blow can land, and the first one breaks the truce. You are warned and asked to confirm.</td>
            </tr>
            <tr>
              <td><b>Peace</b></td>
              <td>at hour {TRUCE.TOTAL_HOURS}</td>
              <td>The war is over. No victor, no spoils, nothing on either record.</td>
            </tr>
          </tbody>
        </table>
        <p>
          <b>Spies in the open stage.</b> They may go. If none is caught, the truce stands and nobody
          knows. If one is caught, the truce is broken and it is on you.
        </p>
        <p><b>Breaking a truce costs:</b></p>
        <ul>
          <li>The war resumes at once.</li>
          <li>
            Your clan loses its Beacon grace: blows against your members land at war rates from that
            moment, while the other clan&apos;s grace starts afresh.
          </li>
          <li>
            Your clan takes <b>{TRUST.CLAN_POINTS_PER_BREAK} untrustworthy mark</b> and the ruler who
            struck takes <b>{TRUST.MEMBER_POINTS_PER_BREAK}</b>. They last until the era ends, and a
            ruler&apos;s marks follow them to any clan.
          </li>
          <li>No new truce in that war for {TRUCE.AFTER_BREAK_DAYS} days.</li>
          <li>The Herald names who did it.</li>
        </ul>
        <p>
          <b>What a mark costs.</b> Each is {Math.round(TRUST.TAX_PER_POINT * 100)}% more lost on what you{" "}
          <i>receive</i>, up to {Math.round(TRUST.TAX_CAP * 100)}%. On a withdrawal or a gift from a
          clanmate, your own marks count. On a gift from outside your clan, yours and your clan&apos;s
          both count.
        </p>

        <h4>Bombarding a clan&apos;s works</h4>
        <ul>
          <li>Only in a war, and only after the enemy clan&apos;s Beacon grace is spent. Any member may fire, from the War Front.</li>
          <li>It costs {ACTION_TURNS.CLAN_BOMBARD_COST} action turns and needs crewed trebuchets. Nothing shoots back.</li>
          <li>
            A clan work has <b>{CLAN_BUILDING_HEALTH_MULTIPLE} times the health</b> of a ruler&apos;s
            building of its level, so it takes many engines or many members. No work can be taken below{" "}
            {pc(BUILDING_INTEGRITY_FLOOR)} health.
          </li>
          <li>
            Each bombardment hands their clan <b>{CLAN_REVENGES_PER_BOMBARD} revenges</b> for{" "}
            {REVENGE_WINDOW_HOURS} hours. Any of them who were members when the stones fell may deliver
            one, on any member of your clan. They never hold more than {CLAN_REVENGES_PER_BOMBARD} at once.
          </li>
          <li>A cracked work cannot be raised until it is repaired, at {pc(CLAN_REPAIR_COST_FACTOR)} of its level&apos;s cost times the share that is damaged.</li>
        </ul>

        <h4>Shared reports and pinned notices</h4>
        <ul>
          <li>
            Open one of your own scout or spy reports and choose <b>Share</b>: with your clan, or with
            your clan and its allies. It appears on the clan&apos;s <Link href="/clan/reports">Reports</Link>{" "}
            tab, and a realm&apos;s own page links to the reports your clan holds on it.
          </li>
          <li>
            A shared report is kept {COVERT_LOG_DAYS} days from when it was filed, and a clan keeps its
            newest {CLAN_REPORTS_KEPT}. You can take one back at any time.
          </li>
          <li>
            The Leader or Vice can pin up to <b>{CLAN_PINS}</b> messages above the hall&apos;s talk. A
            pinned notice is kept even after the hall forgets the message; pinning another takes down
            the oldest.
          </li>
        </ul>
      </Guide>

      <Guide id="ai-rulers" title="🤖 AI Rulers — the same game, played by a machine">
        <p>
          Some empires are run by an AI. Each is marked <span className="ai-badge">AI</span> on the
          ladder, on clan rosters and on its own page. They play by the same rules as you, with the
          same turns and the same limits, and one of them can win the age.
        </p>
        <ul>
          <li>
            <b>In your clan.</b> A clan may hold <b>{AGENTS_PER_HUMAN_CLAN}</b> AI rulers. They do
            not petition: your Leader or Vice-Leader invites one, and the first clan to invite it
            gets it. It joins at its next login.
          </li>
          <li>
            <b>Sworn rulers.</b> Some AI rulers are sworn to a clan made wholly of AI rulers. They
            cannot be recruited, and that clan takes no one else.
          </li>
          <li>
            <b>Obedient members.</b> An AI ruler does what its clan asks: it follows the orders on
            the Hall, pays its deposits, trains and holds its posture when told, and never schemes
            for a seat. For a young clan short of hands, two of them are good members to have.
          </li>
          <li>
            <b>A temper of its own — and you never know which.</b> Every AI ruler has a character:
            some are friendly, some wary, some quick to anger and slow to forget. It is never shown.
            You learn it the way you would learn a stranger&apos;s: by how it treats you.
          </li>
          <li>
            <b>No seat.</b> In your clan an AI ruler is a plain member. It cannot be made Officer,
            Vice-Leader or Leader.
          </li>
          <li>
            <b>Orders and requests.</b> An AI ruler reads the orders on the clan&apos;s{" "}
            <Link href="/clan">Hall</Link> at its next login and follows them. It answers requests
            some of the time. What you write to it in chat or a letter does not command it.
          </li>
          <li>
            <b>Grudges.</b> An AI ruler keeps count of who attacks it, and turns on a ruler who
            keeps at it.
          </li>
          <li>
            <b>Letters.</b> You may send one AI ruler {LETTERS_TO_AGENT_PER_DAY} letters a day, one at a
            time: after each, wait for its answer (or a day). It remembers how you treat it, and a rude
            letter counts against you as an attack does. To
            stop a ruler&apos;s letters reaching you, press <b>Block letters</b> on their page or in
            your <Link href="/messages">letters</Link> with them. <b>Unblock</b> undoes it.
          </li>
        </ul>
      </Guide>

      <Guide id="defense" title="🏰 Defending the Realm — don't be easy prey" illo="buildings/walls">
        <ul>
          <li>
            <b>Raise your walls</b> (<Link href="/buildings">Buildings</Link>). Wall level² feeds
            your score, and a higher wall soaks far more punishment before it breaks. Walls also
            draw settlers: <b>+{POP_GROWTH.WALLS_PER_LEVEL} a day per level</b>, scaled by how
            intact they are — a damaged wall loses its share of them, so <b>repair them</b>.
          </li>
          <li>
            <b>Stock your Battlements</b> at the <Link href="/siege">Siege Works</Link> — everything
            your wall fights a siege with, in three kinds. <b>Wall Engines</b> are crewed by
            engineers: <b>Tower Catapults</b> shoot the besieger&rsquo;s trebuchets, ballistae and
            siege towers (which first is your standing order), <b>Springalds</b> are bolt-throwers
            that rake the attacking host. Ground below {pc(COUNTER_DUEL.SILENCE_FLOOR)} of their health, a Wall Engine&rsquo;s crew stands down
            until you mend it. <b>Wall Works</b> need no crew: {Math.round(1 / HOARDING.BALLISTAE_SHELTERED)} <b>Hoardings</b> shelter your
            garrison from one ballista, and are worn away by the fire they stop; each{" "}
            <b>Fork Pole</b> pushes one ladder off the wall and kills {pc(PARAPET.PUSHED_KILLED)} of the troops on it.{" "}
            <b>Wall Stores</b> are ammunition, spent when thrown: {WALL_STORES.POTS_PER_ENGINE} <b>Fire Pots</b> burn one
            siege tower or ram, every {PARAPET.ROCKS_PER_KILL} <b>Rocks</b> kill a soldier climbing a rope, and each
            cauldron of <b>Boiling Oil</b> scalds {pc(COUNTER_DUEL.OIL_SCALD_PER_CAULDRON)} of the troops pushing the rams. Fire
            Pots, Boiling Oil, Fork Poles and Rocks are worked by your footmen and cavalry, not your
            engineers,
            and a wall can only bring so many to bear in one attack. Troops who do get over — by
            rope, ladder or tower — fight your garrison with no wall bonus against them.
            A wall only holds so much per level, so restock after a siege.
          </li>
          <li>
            <b>Store your resources &amp; bank your gold</b> — a raid takes loose goods and a
            castle attack takes loose gold; what&apos;s sheltered is safe from both.
          </li>
          <li>
            <b>Keep troops above {GUARD_PCT()}% of civilians</b> so your people never scatter at the
            reset. Sitting exactly on the line is risky: one bad night puts you under it.
          </li>
          <li>
            <b>Vacation</b> is an option (Command View): <b>nothing reaches you at all</b> — no
            attack, no revenge, no ranger, no spy — but you can&apos;t attack either, your tax
            falls to {pc(VACATION_TAX_FACTOR)}, your production to {pc(VACATION_PRODUCTION_FACTOR)} and your research to{" "}
            {pc(VACATION_RESEARCH_FACTOR)}.
            Recruitment is the one thing that doesn&apos;t suffer: settlers keep arriving at the full
            rate, so <b>raise extra Hearthsteads before you go</b> or your town fills up and the
            intake stops. Come home after{" "}
            <b>{VACATION_RETURN_SHIELD_MIN_TICKS / TICKS_PER_HOUR} hours or more away</b> and you get a{" "}
            <b>{VACATION_RETURN_SHIELD_TICKS / TICKS_PER_HOUR}-hour shield</b> to set your house in order; a shorter hop earns nothing. Don&apos;t confuse
            any of it with <b>yielding</b> — a yield is decided for you on the battlefield when
            you&apos;re outmatched, and it saves your soldiers but not your stores.
          </li>
          <li>
            Every new empire gets a <b>{NEWCOMER_SHIELD_HOURS}-hour shield</b> from the moment it is founded:
            nobody can attack, scout or spy on it, and it drops early only if you attack. Use that time to build.
          </li>
        </ul>
      </Guide>

      <Guide id="strategy" title="🎯 Strategy & Your First Days — a veteran's counsel" illo="buildings/collegium">
        <h4>The first days</h4>
        <ul>
          <li>
            <b>Grow first, fight later.</b> Under your shield, raise housing and
            production so more settlers arrive each dawn — aim to lift your daily recruitment steadily.
          </li>
          <li>
            <b>Balance the three needs:</b> enough <b>farmers</b> to feed everyone, enough{" "}
            <b>miners</b> to arm your troops with ore, and enough <b>soldiers</b> that raiders
            can&apos;t just walk in. Too many of any one and something starves.
          </li>
          <li>
            <b>Pick a research lane</b> and commit — you can never master all {FIELD_COUNT} fields,
            so become the economist, the warlord, or the spymaster.
          </li>
        </ul>
        <h4>Fighting smart</h4>
        <ul>
          <li>
            <b>Punch slightly down.</b> The surest wins come against empires <b>10–20% weaker</b>{" "}
            than you. Even fights are coin-flips; anyone{" "}
            <b>{Math.round((ATTACK_REFUSAL_RATIO - 1) * 100)}%+ stronger, your troops refuse</b>.
          </li>
          <li>
            <b>Chase quality experience.</b> An even fight pays full points and a bold one — up to
            the {Math.round((ATTACK_REFUSAL_RATIO - 1) * 100)}% refusal line — pays ×{XP_UP_FROM()} to
            ×{XP_UP_TO()}. <b>Attacking somebody {pc(XP_BULLY_RATIO())} of your size or less costs you points outright</b>, and
            pays less loot too. Bullying is priced, not just discouraged.
          </li>
          <li>
            <b>Soften, then strike.</b> Raid to drain a target&apos;s stamina, bombard to crack the
            walls, rest your own army to full — <i>then</i> launch the castle attack for the gold.
          </li>
          <li>
            <b>Field the heaviest troops you can</b> — one heavy has roughly {times(HEAVY_VS_LIGHT())}{" "}
            the power and health of a light but fills a single barracks bed, so heavy armies pack more punch into the same housing.
          </li>
        </ul>
        <h4>Mercenaries &amp; the shadows</h4>
        <ul>
          <li>
            <b>Hire mercenaries when gold allows</b> — they die before your regulars, shielding your
            hard-won veterans. Keep them a tier <i>below</i> your regulars so the cheap meat falls
            first, and remember: dead mercs can be re-bought, dead regulars cannot.
          </li>
          <li>
            <b>Spies wreck siege engines</b>, theirs and yours alike. Keep scouts and a good
            Ranger&apos;s Lodge, and set the scouts to guard the works when a siege is coming.
            Cheap rams in the park are wrecked before your trebuchets are.
          </li>
        </ul>
        <h4>Allies &amp; enemies</h4>
        <ul>
          <li>
            <b>A clan is strength.</b> Join or found one to share storage, wage wars together, and
            climb toward a clan victory no soloist can reach.
          </li>
          <li>
            <b>Don&apos;t make needless enemies.</b> Hammering one rival relentlessly invites their
            clan to declare war on yours — pick your grudges, and keep your own banner-mates close.
          </li>
          <li>
            And above all — <b>it&apos;s a game</b>. Raid boldly, defend cleverly, and have fun.
          </li>
        </ul>
      </Guide>

      <Panel title="⚔️ The Advanced Manual — mastering the endgame">
        <p style={{ fontSize: 14.5, lineHeight: 1.6 }}>
          You know the rules; now the deep game. These chapters are how the crown is actually won —
          protecting your real population, striking where it hurts, and turning a bulk economy into
          a war chest.
        </p>
      </Panel>

      <Guide id="heralds" title="✉️ The Heralds — letters & halls" illo="buildings/collegium">
        <p>
          Two places to speak inside the game. Everything public lives on the Discord server.
        </p>
        <ul>
          <li>
            <b><Link href="/messages">Letters</Link></b> — a private thread with one other ruler,
            one thread per pair. Kept: letters outlive the age.
          </li>
          <li>
            <b><Link href="/clan/chat">The clan hall</Link></b> — your banner only. It keeps its
            last words and no more, apart from the {CLAN_PINS} notices its Leader or Vice may pin.
          </li>
        </ul>
        <h4>Limits, and why they exist</h4>
        <p>
          Any room can be shouted down by one person with a keyboard, so the halls hold you to{" "}
          <b>{CHAT_LIMITS.BURST.messages} messages every {CHAT_LIMITS.BURST.minutes} minutes</b>,{" "}
          <b>{CHAT_LIMITS.HOURLY.messages} an hour</b>, and{" "}
          <b>{CHAT_LIMITS.DAILY.messages} a day</b>. The windows slide rather than resetting on the
          hour, so the limit loosens as your oldest words age out. <b>Letters are exempt</b> — a
          private thread with one other player is not a room anyone can be shouted out of.
        </p>
        <p>
          A clan&apos;s leadership may also <b>silence</b> a member in the hall for{" "}
          <b>{CLAN_MUTE_DAYS.join(" or ")} days</b>. A silenced member still <b>reads</b>{" "}
          everything — someone who cannot see the hall cannot follow the war they are fighting in.
        </p>
      </Guide>

      <Guide id="charter" title="👑 The Royal Charter — the Steward" illo="buildings/counting_house">
        <p>
          The <Link href="/account/premium">Royal Charter</Link> is optional, and bought on your
          account, outside the game: for <b>one age</b>, or for <b>every age</b> (lifetime). It
          buys no troops, no resources and no combat advantage — it buys{" "}
          <b>not having to be at the keyboard</b>.
        </p>
        <p>
          It unlocks the <Link href="/steward">Steward</Link>: build and research{" "}
          <b>queues</b> of up to {WORK_QUEUE_CAP} entries each — managed on the{" "}
          <Link href="/buildings">Buildings</Link> and <Link href="/research">Collegium</Link> pages
          themselves, beside the thing you are queueing — plus {STEWARD_QUEUE_CAP}{" "}
          <b>standing orders</b> and{" "}
          <b>auto-banking</b> so your coin is sheltered while you sleep instead of sitting loose for
          the first raider who rides past.
        </p>
        <p className="guide-tip">
          💡 Everything the Steward does you can do by hand, on time, for free. What you are buying
          is the <i>on time</i>.
        </p>
      </Guide>

      <Guide id="regulars" title="💀 Saving & Killing Regulars — the population war" illo="units/footman">
        <p>
          <b>Regular troops are real population.</b> Every regular is a citizen who counts toward
          your score and the victory population floor, carries hard-won <b>experience</b>, and{" "}
          <b>cannot be re-bought</b> — kill one and it&apos;s gone for good, experience and all.
          Mercenaries are the opposite: pure gold, worth {pc(SCORE.MERC_POWER_FACTOR)} as much on the ladder, endlessly
          replaceable.
          The whole endgame turns on this asymmetry.
        </p>
        <h4>Saving your own regulars</h4>
        <ul>
          <li>
            <b>Put a merc shield in front — in the right arm.</b> Hire mercenaries in the{" "}
            <i>same arm</i> as the regulars you mean to protect, at the same rank or a cheaper one.
            A cheaper rank dies to the last man before yours is touched, and in a shared rank the
            hired take {Math.round(CASUALTY_SPLIT.MERC_SHARE * 100)}% of the blow. Regulars standing
            in a rank with no sellswords at that rank or below it are bare: they take everything
            themselves. Dead mercs you re-buy with gold; dead
            regulars take your veterancy to the grave. The Army page and the census flag every bare
            rank in red.
          </li>
          <li>
            <b>Fight rested, and don&apos;t bleed even wins.</b> An exchange kills some of the
            winning side too — pick fights you win <i>decisively</i> (punch 10–20% down), rest to
            full stamina first, and never grind an even fight that trades your veterans away.
          </li>
          <li>
            <b>Discharge only with a bed free.</b> Sending a soldier home needs an empty Hearthstead
            bed and holds the {GUARD_PCT()}% guard line — the Army page shows how many are safe to discharge.
          </li>
        </ul>
        <h4>Killing the enemy&apos;s regulars</h4>
        <ul>
          <li>
            <b>Punch through the merc shield.</b> Their mercenaries die before their regulars, so
            you must bring <i>enough</i> force — heavy troops, full stamina — to grind past the
            hirelings and into the real population.
          </li>
          <li>
            <b>Use Revenge</b> (next chapter) — the one mode built to kill troops rather than loot.
          </li>
          <li>
            <b>The reward is permanent.</b> Each regular you kill is population they can never
            re-buy: their score drops, their army loses experience, and if you push them below{" "}
            <b>{GUARD_PCT()}% troops-to-civilians</b>, the rest of their peasants <b>scatter</b> at the next
            dawn — a score collapse that can freeze a victory clock.
          </li>
        </ul>
      </Guide>

      <Guide id="clocks" title="👑 Ranking & Starting the Clocks — how the crown is held" illo="buildings/ironhold">
        <p>
          Winning is a <b>race on the ladder</b>, and the finish line is two clocks. But the clocks
          don&apos;t even start until you&apos;ve built a big enough <i>visible</i> empire.
        </p>
        <h4>1 · Build the score</h4>
        <p>
          Ranking score is the empire a besieger would see: <b>civilians</b> ({SCORE.PER_CIVILIAN}{" "}
          each), <b>regular troops</b> by their power, race and veterancy, <b>sellswords</b> at{" "}
          {pc(SCORE.MERC_POWER_FACTOR)}, <b>engineers</b> ({SCORE.PER_ENGINEER}), <b>spies and scouts</b> ({SCORE.PER_AGENT}),{" "}
          <b>walls</b> (level² × integrity), manned <b>Tower Catapults and Springalds</b>,{" "}
          <b>Hoardings</b>, and the <b>{RANKED_FIELDS.length} ranked research fields</b>. Your siege
          train, ammunition, gold, resources, buildings and the {SHADOW_FIELDS.length} shadow
          research fields add <b>nothing</b>.
        </p>
        <h4>2 · Cross the population floor</h4>
        <p>
          The clocks only tick while you sit at <b>#1</b> <i>and</i> hold above{" "}
          <b>{fmt(ARMY_FLOORS.INDIVIDUAL)}</b> people (everyone of your own — hired mercenaries
          never count). Below the floor the clocks <b>freeze</b> even at #1 (the ladder footer tells
          you when a leader is frozen).
        </p>
        <h4>3 · Run the two clocks</h4>
        <ul>
          <li>
            <b>{HOLD_CLOCKS.CUMULATIVE_HOURS}h cumulative</b> at #1 — this clock <b>never resets</b>,
            it just adds up every hour you spend on top.
          </li>
          <li>
            <b>{HOLD_CLOCKS.STREAK_HOURS}h unbroken</b> at #1 — this streak <b>resets to zero</b> the
            moment anyone knocks you off the throne.
          </li>
          <li>
            So the game isn&apos;t <i>reaching</i> #1 — it&apos;s <b>defending</b> it. Expect rivals
            to bombard your walls, kill your soldiers, and scatter your peasants to break
            your streak and drop you below the floor.
          </li>
        </ul>
        <h4>The clan clock</h4>
        <p>
          A clan wins on the same two clocks for the <b>#1 clan</b> (score = every member&apos;s
          score + clan buildings), held with <b>{fmt(ARMY_FLOORS.CLAN)}</b> people across its members and a{" "}
          <b>completed Clan Wonder</b> standing at {Math.round(WONDER_CLOCK_MIN_HEALTH * 100)}% health or
          better. Beating the leading clan in a <b>clan war freezes their clocks for{" "}
          {WAR.NO_REDECLARE_HOURS}h</b>, and bombarding their Wonder below that line <b>stops them
          until it is mended</b>. Both are direct plays against their win.
        </p>
      </Guide>

      <Guide id="revenge" title="🗡️ Effective Revenge — the troop-killer's tool" illo="units/cavalry">
        <p>
          <b>Revenge</b> opens for <b>{REVENGE_WINDOW_HOURS} hours</b> after <i>anyone</i> attacks
          you, and it&apos;s the single most surgical weapon in the game — launch it from that
          empire&apos;s row on the <Link href="/rankings">ladder</Link>.
        </p>
        <h4>Why it&apos;s special</h4>
        <ul>
          <li>
            It <b>ignores the rules that stop normal attacks</b>: their exhaustion, their broken
            walls, and even the &ldquo;too strong to attack&rdquo; refusal — so you can
            strike a target far <i>above</i> your weight. Alone among attacks, it also gives them{" "}
            <b>no chance to yield</b>: however beaten they are, the fight is real and their regulars
            die.
          </li>
          <li>
            It takes <b>no loot</b> — but it does <b>strip the fallen</b> like any other battle, so
            a revenge you win still pays for the armour of the men it killed. Its purpose is to{" "}
            <b>kill regulars</b>: the deepest wound in the game (permanent population, score, and
            veterancy loss for them).
          </li>
          <li>
            It <b>chains</b>: striking re-arms <i>their</i> revenge window back at you, so a revenge
            trade goes both ways — make yours count and be ready to defend the return blow.
          </li>
        </ul>
        <h4>Landing it well</h4>
        <ul>
          <li>
            Bring <b>enough force to punch through their mercs</b> into the regulars — rest to full
            stamina and field your heaviest troops for the most kills per bed.
          </li>
          <li>
            <b>Anti-Overlord combo:</b> revenge the leader repeatedly to drop their regulars below
            the <b>{GUARD_PCT()}%-of-civilians</b> guard line; their peasants then scatter at dawn, crashing
            the score and freezing the victory clock. This is how a pack pulls down a runaway #1.
          </li>
        </ul>
      </Guide>

      <Guide id="market-mastery" title="⚖️ Using the Market — the Grand Bazaar" illo="workers/merchants">
        <p>
          The <Link href="/market">Grand Bazaar</Link> is one <b>anonymous, server-wide</b> market —
          you always trade with <i>the Bazaar</i>, never a named player, and all supply is other
          empires&apos; caravans.
        </p>
        <h4>Selling</h4>
        <ul>
          <li>
            Assign <b>merchants</b> on the <Link href="/train">Workers</Link> page, then send a
            caravan: pick a resource, an amount (≤ capacity = <b>{fmt(CARAVAN_CAPACITY_PER_MARKET_LEVEL)} × Market Square level</b>),
            and an ask price per unit — a whole number in the <b>{MARKET_PRICE_MIN}–{MARKET_PRICE_MAX}</b>{" "}
            gold band. One merchant rides per caravan.
          </li>
          <li>
            <b>Caravans travel before they sell.</b> Goods don&apos;t hit the Bazaar the instant you
            dispatch — the road takes <b>{caravanDeliveryTurnsAt(1)} turns at Market Square level 1, down to{" "}
            {caravanDeliveryTurnsAt(MAX_BUILDING_LEVEL)} at level {MAX_BUILDING_LEVEL}</b>.
            The market page shows each caravan&apos;s journey and ETA; en-route goods aren&apos;t
            buyable and don&apos;t count toward price or supply yet.
          </li>
        </ul>
        <h4>Buying</h4>
        <ul>
          <li>
            Each resource shows one number — the <b>cheapest arrived ask</b>. You buy N units and it
            fills <b>cheapest-first</b>, climbing into pricier caravans as the cheap ones empty.
            Caravans still on the road can&apos;t fill you.
          </li>
          <li>
            A <b>{Math.round(MARKET_FEE * 100)}% fee on every sale is burned</b> — the gold sink that keeps
            prices meaningful. The Merchants&rsquo; Charter research cuts it, to {pc(Math.max(0, MARKET_FEE - MERCHANTS_CHARTER.FEE_PER_LEVEL * MAX_FIELD_LEVEL))} at mastery.
          </li>
          <li>
            <b>Recalling costs you {pc(MARKET_RECALL_LOSS)} of the load.</b> You can turn a caravan around at any point and
            the merchant is freed, but only <b>{pc(1 - MARKET_RECALL_LOSS)}</b> of the remaining goods reach your stores. The
            road is not a safe-deposit box: goods parked there to dodge a raid cost you more than
            the raid would have.
          </li>
        </ul>

        <h4>The Black Market — when you can&apos;t wait</h4>
        <p>
          The <Link href="/blackmarket">Black Market</Link> is the <b>fence</b>: you deal with the
          system, not another empire, and it settles <b>instantly</b>. No caravan, no road, no
          counterparty. You pay for that in price — it is the worst deal in the realm, on purpose.
        </p>
        <ul>
          <li>
            It <b>pays {BLACK_MARKET.SELL_PRICE}</b> gold a unit and <b>sells at{" "}
            {BLACK_MARKET.BUY_PRICE}</b>. The Bazaar trades between{" "}
            <b>{MARKET_PRICE_MIN}</b> and <b>{MARKET_PRICE_MAX}</b> — so a player caravan is{" "}
            <i>always</i> the better deal on both sides. Patience is literally worth gold.
          </li>
          <li>
            That spread also means there is <b>no way to farm it</b>: every round trip through the
            fence loses money. Use it when you need gold <i>this turn</i> to finish a building, or
            bread <i>this turn</i> to stop starving — never as a business.
          </li>
          <li>
            It also runs the <b>breaker&apos;s yard</b>: sell siege engines for{" "}
            {Math.round(SIEGE_SALVAGE_VALUE * 100)}% of their build cost. Only engines in full repair
            can be sold, so mend a battered one first.
          </li>
        </ul>
      </Guide>

      <Guide id="rich" title="💰 Getting Rich — turning bulk into a war chest" illo="resources/gold">
        <p>
          <b>Coin is plentiful; goods are not.</b> Taxes pour gold in, but the fastest fortunes
          are <i>traded</i>, not taxed — the market is how you convert a mountain of ore into the
          gold that buys armies.
        </p>
        <ul>
          <li>
            <b>Overproduce, then sell the surplus.</b> Stack farmers/quarrymen/miners/lumberjacks,
            keep tax moderate so producers stay productive, and ship everything you don&apos;t need
            to the Bazaar for gold you could never mint from tax alone.
          </li>
          <li>
            <b>Undercut to sell first.</b> Buyers fill the cheapest ask first, so set your price a
            hair <i>below</i> the current lowest — your caravan clears before pricier rivals&apos; do.
          </li>
          <li>
            <b>Buy low, sell high.</b> Peace-time gluts crash prices; war zones starve and prices
            spike. Watch the <Link href="/market">price-history charts</Link>: stockpile cheap in
            quiet times, dump into the wartime spike.
          </li>
          <li>
            <b>Invest in the Market Square.</b> Each level means bigger caravans <i>and</i> a faster
            road — you flip more goods, more often. It compounds: a merchant empire out-earns a
            tax-only one many times over.
          </li>
          <li>
            <b>Bank your winnings.</b> Gold sitting loose is lootable — park it in the{" "}
            <b>Counting House</b> so a castle attack can&apos;t take it, then spend on troops, mercs, and
            siege gear.
          </li>
        </ul>
        <p className="guide-tip">
          💡 The merchant&apos;s loop: mass producers → moderate tax → undercut the market →
          bank the gold → raise the Market Square → repeat, bigger each time.
        </p>
      </Guide>

      <Panel title="Ready?">
        <p style={{ fontSize: 14.5 }}>
          Head back to your <Link href="/">Command View</Link> and watch the{" "}
          <Link href="/guide#winning">race to the throne</Link>. The ladder is the world.
        </p>
      </Panel>
    </>
  );
}
