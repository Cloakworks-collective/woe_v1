import Link from "next/link";
import "../codex.css";
import { RefTables } from "@/components/RefTables";
import { buildingCost } from "@/lib/engine/costs";
import {
  HOUSING_PER_HEARTHSTEAD,
  TROOPS_PER_MUSTER_HALL,
  TRAINING_COSTS,
  TRAINING_COST_BY_TIER,
  TIER_COST_MULT,
  MERC_PRICE_BY_ARM,
  UNIT_STATS,
  SIEGE_GEAR,
  SIEGE_COUNTERS,
  SCORE,
  maxLevel,
} from "@/lib/constants";
import { WARWORKS_BONUS_PER_LEVEL } from "@/lib/constants/balance";
import { wallBonusAtLevel, wallHealthAtLevel, workerOutputAtLevel } from "@/lib/constants/derived";
import type { RefTable } from "@/lib/balance/catalog";
import type { BuildingId } from "@/lib/constants/buildings";

export const metadata = {
  title: "The Quartermaster's Ledger — War of Empires",
  description: "The price of everything: every building at every level, every soldier at every tier, every engine of war.",
};

const fmt = (n: number) => n.toLocaleString("en-US");

/** Level-by-level cost rows for one building, straight from the engine. */
function costRows(id: BuildingId, extra?: (level: number) => (string | number)[]): (string | number)[][] {
  const rows: (string | number)[][] = [];
  for (let l = 1; l <= maxLevel(id); l++) {
    const c = buildingCost(id, l);
    rows.push([l, fmt(c.gold), fmt(c.wood), fmt(c.stone), c.ore ? fmt(c.ore) : "—", ...(extra ? extra(l) : [])]);
  }
  return rows;
}

const COST_HEADERS = ["Level", "🪙 Gold", "🪵 Wood", "🪨 Stone", "⚒️ Ore"];

function buildingTable(
  key: string,
  title: string,
  id: BuildingId,
  desc: string,
  opts?: { extraHeaders?: string[]; extra?: (level: number) => (string | number)[] },
): RefTable {
  return {
    key,
    title,
    group: "",
    desc,
    headers: [...COST_HEADERS, ...(opts?.extraHeaders ?? [])],
    rows: costRows(id, opts?.extra),
    // Leave `wide` to RefTables' own >4-column default — forcing false here
    // crushed the five-column cost tables into grid cells with the ore column
    // scrolled out of sight.
  };
}

/** Base training bill per unit — TRAINING_COSTS × tier, with the named
 *  per-tier overrides applied exactly as trainingCost() does (minus the
 *  King's Roads discount, which is per-empire). */
function troopCost(type: keyof typeof TRAINING_COSTS, tier: keyof typeof TIER_COST_MULT) {
  const base = TRAINING_COSTS[type];
  const mult = TIER_COST_MULT[tier];
  const over = (TRAINING_COST_BY_TIER as Record<string, Partial<Record<string, Partial<Record<string, number>>>>>)[type]?.[tier];
  return {
    gold: over?.gold ?? base.gold * mult,
    wood: over?.wood ?? base.wood * mult,
    ore: over?.ore ?? base.ore * mult,
  };
}

const GEAR_NAME: Record<string, string> = {
  ropes: "Ropes & Grapples",
  ladders: "Ladders",
  rams: "Battering Ram",
  ballistae: "Ballista",
  trebuchets: "Trebuchet",
  siege_towers: "Siege Tower",
};

export default function CostsPage() {
  // ── Buildings ────────────────────────────────────────────────────────────
  const producerTables: RefTable[] = [
    buildingTable(
      "producers",
      "The Four Producers — Grange · Sawyer's Mill · Mason's Quarry · Deepvein Mine",
      "grange",
      "All four share one ladder — a deeper mine is the same mine. Each level lifts every worker's output; the last column is what one worker digs per turn at 0% tax.",
      { extraHeaders: ["Output/worker"], extra: (l) => [fmt(workerOutputAtLevel(l))] },
    ),
    buildingTable(
      "stores",
      "The Five Storehouses — Granary · Timberyard · Mason's Yard · Ironhold · Counting House",
      "granary",
      `All five share one ladder, ${maxLevel("granary")} levels deep. What a store is made of does not change as it grows — it is the same building, deeper.`,
    ),
  ];

  const supportTables: RefTable[] = [
    buildingTable("market", "Market Square", "market_square", "Each level adds capacity to every caravan and shortens its road to the Bazaar."),
    buildingTable("collegium", "The Collegium", "collegium", "Each level lifts every scholar's research output."),
    buildingTable("guild", "Shadow Guild", "shadow_guild", "Each level unlocks a deeper spy operation and sharpens every knife."),
    buildingTable("lodge", "Ranger's Lodge", "rangers_lodge", "Each level unlocks a deeper scout operation. The watch itself works at any level."),
  ];

  const militaryTables: RefTable[] = [
    {
      ...buildingTable(
        "walls",
        "The Walls",
        "walls",
        "The one structure priced dearer in coin than in materials. Defence is what the garrison gains fighting behind it; health is what a siege must batter down.",
        {
          extraHeaders: ["Defence", "Health"],
          extra: (l) => [`+${Math.round(wallBonusAtLevel(l) * 100)}%`, fmt(wallHealthAtLevel(l))],
        },
      ),
    },
    {
      key: "trainers",
      title: "The Trainers — Drill Yard · Fletcher's Range · Knights' Stables",
      group: "",
      desc: "All three share one price. Each level unlocks the next tier of its arm — a tier gate costs more than the first batch of troops it opens, on purpose.",
      headers: ["Level", "Unlocks", ...COST_HEADERS.slice(1)],
      rows: ([1, 2, 3] as const).map((l) => {
        const c = buildingCost("drill_yard", l);
        const tier = ["Light tier", "Medium tier", "Heavy tier"][l - 1];
        return [l, tier, fmt(c.gold), fmt(c.wood), fmt(c.stone), c.ore ? fmt(c.ore) : "—"];
      }),
      wide: true,
    },
    buildingTable(
      "warworks",
      "The War-Works — Forge · Armoury",
      "forge",
      `Identically priced, ore-heavy, ${maxLevel("forge")} levels each. The Forge adds +${Math.round(WARWORKS_BONUS_PER_LEVEL * 100)}% attack per level to every regular you field; the Armoury adds +${Math.round(WARWORKS_BONUS_PER_LEVEL * 100)}% defence.`,
    ),
    {
      ...buildingTable(
        "foundry",
        "The Engine Yard",
        "war_foundry",
        "The siege ladder. Each level is permission: the engines and counters it unlocks are listed beside the rung that grants them.",
        {
          extraHeaders: ["Unlocks"],
          extra: (l) => {
            const gear = Object.entries(SIEGE_GEAR)
              .filter(([, g]) => g.foundryLevel === l)
              .map(([k]) => GEAR_NAME[k]);
            const counters = Object.values(SIEGE_COUNTERS)
              .filter((c) => c.foundryLevel === l)
              .map((c) => c.name);
            return [[...gear, ...counters].join(", ") || "—"];
          },
        },
      ),
    },
    {
      key: "housing",
      title: "Homes & Barracks — flat per instance",
      group: "",
      desc: "Counted buildings, not levelled ones: every copy costs the same, however many you already own.",
      headers: ["Building", "🪙 Gold", "🪵 Wood", "🪨 Stone", "Houses"],
      rows: [
        (() => {
          const c = buildingCost("hearthstead", 1);
          return ["Hearthstead", fmt(c.gold), fmt(c.wood), fmt(c.stone), `${HOUSING_PER_HEARTHSTEAD} civilians`];
        })(),
        (() => {
          const c = buildingCost("muster_hall", 1);
          return ["Muster Hall", fmt(c.gold), fmt(c.wood), fmt(c.stone), `${TROOPS_PER_MUSTER_HALL} troops`];
        })(),
      ],
    },
  ];

  // ── Units ────────────────────────────────────────────────────────────────
  const ARMS = [
    ["footman", "Footman"],
    ["archer", "Archer"],
    ["cavalry", "Cavalry"],
  ] as const;
  const TIERS = ["light", "medium", "heavy"] as const;

  const unitTables: RefTable[] = [
    {
      key: "battle-line",
      title: "The Battle Line — regulars",
      group: "",
      desc: "Power decides what a soldier deals; health decides what he survives. Costs are per soldier raised, before race bonuses and the King's Roads discount. No troop costs stone — quarries feed masonry, forges feed war.",
      headers: ["Unit", "Power", "Health", "🪙 Gold", "🪵 Wood", "⚒️ Ore"],
      rows: ARMS.flatMap(([id, label]) =>
        TIERS.map((tier) => {
          const s = UNIT_STATS[id][tier];
          const c = troopCost(id, tier);
          return [
            `${tier[0].toUpperCase()}${tier.slice(1)} ${label.toLowerCase()}`,
            s.power,
            s.health,
            fmt(c.gold),
            fmt(c.wood),
            fmt(c.ore),
          ];
        }),
      ),
      wide: true,
    },
    {
      key: "specialists",
      title: "The Specialists",
      group: "",
      desc: "Engineers crew the engines; if a sortie reaches the siege lines they fight and die as light footmen. Spies and scouts cost coin alone — no timber, no ore, no barracks bed.",
      headers: ["Unit", "Power", "Health", "🪙 Gold"],
      rows: [
        ["Siege engineer", UNIT_STATS.footman.light.power, UNIT_STATS.footman.light.health, fmt(TRAINING_COSTS.siegeEngineer.gold)],
        ["Spy", "—", "—", fmt(TRAINING_COSTS.spy.gold)],
        ["Scout", "—", "—", fmt(TRAINING_COSTS.scout.gold)],
      ],
    },
    {
      key: "sellswords",
      title: "The Sellswords — hire price by arm and tier",
      group: "",
      desc: `Gold only, no peasants — then multiplied by your race's mercenary factor and any Clan Wonder discount. They fight as their type and tier, die before your matching regulars, and are not population. On the ladder they score ${Math.round(SCORE.MERC_POWER_FACTOR * 100)}% of what a regular does.`,
      headers: ["Arm", "Light", "Medium", "Heavy"],
      rows: [
        ...ARMS.map(([id, label]) => [
          label,
          fmt(MERC_PRICE_BY_ARM[id]),
          fmt(MERC_PRICE_BY_ARM[id] * TIER_COST_MULT.medium),
          fmt(MERC_PRICE_BY_ARM[id] * TIER_COST_MULT.heavy),
        ]),
        ["Engineer", fmt(MERC_PRICE_BY_ARM.engineer), "—", "—"],
      ],
    },
  ];

  // ── Engines ──────────────────────────────────────────────────────────────
  // What in the Battlements answers each engine of the train.
  const counterOf: Record<string, string> = {
    trebuchets: "Tower Catapults",
    ballistae: "Tower Catapults · Hoardings shelter from it",
    siege_towers: "Fire Pots · Tower Catapults",
    rams: "Fire Pots · Boiling Oil on the pushers",
    ladders: "Fork Poles",
    ropes: "Rocks",
  };
  const GROUP_NAME = { engine: "Wall Engine", work: "Wall Work", store: "Wall Store" } as const;

  const siegeTables: RefTable[] = [
    {
      key: "gear",
      title: "The Siege Train",
      group: "",
      desc: "Forged at the Engine Yard and crewed by engineers. Escalade tools deal no damage — they carry troops over the wall.",
      headers: ["Engine", "Yard", "Crew", "Power", "Health", "🪙 Gold", "🪵 Wood", "⚒️ Ore", "Answered by"],
      rows: Object.entries(SIEGE_GEAR).map(([k, g]) => [
        GEAR_NAME[k],
        g.foundryLevel,
        g.crew,
        g.power || "—",
        g.health ? fmt(g.health) : "—",
        fmt(g.gold),
        fmt(g.wood),
        fmt(g.ore),
        counterOf[k] ?? "—",
      ]),
      wide: true,
    },
    {
      key: "counters",
      title: "The Battlements",
      group: "",
      desc: "Your wall's defences. Wall Engines are crewed by engineers and wear under fire; Wall Works need no engineers; Wall Stores are ammunition, spent when thrown, and a wall holds only so many per level. Fire Pots, Boiling Oil, Fork Poles and Rocks are worked by your footmen and cavalry.",
      headers: ["Piece", "Kind", "Yard", "Crew", "Health", "🪙 Gold", "🪵 Wood", "🪨 Stone", "⚒️ Ore", "What it does"],
      rows: Object.values(SIEGE_COUNTERS).map((c) => [
        c.name,
        GROUP_NAME[c.group],
        c.foundryLevel,
        c.crew || "—",
        c.health ? fmt(c.health) : "—",
        fmt(c.gold),
        c.wood ? fmt(c.wood) : "—",
        c.stone ? fmt(c.stone) : "—",
        c.ore ? fmt(c.ore) : "—",
        c.does,
      ]),
      wide: true,
    },
  ];

  return (
    <main className="almanac">
      <header className="almanac-head">
        <div className="almanac-crest" aria-hidden>
          🧾
        </div>
        <div className="almanac-title">
          <p className="almanac-kicker">The price of everything</p>
          <h1>The Quartermaster&apos;s Ledger</h1>
          <p className="almanac-lede">
            Every building at every level, every soldier at every tier, every engine of war — costs and
            fighting figures alike, drawn live from the same numbers the engine runs on.
          </p>
        </div>
        <nav className="almanac-nav">
          <Link href="/almanac">⚖ Codex of Balance</Link>
          <Link href="/guide">📜 Field Manual</Link>
        </nav>
      </header>

      <section className="almanac-cat">
        <h2 className="ledger-head">🏗 Buildings — the realm</h2>
        <p className="almanac-cat-blurb">
          Producers and storehouses ride shared ladders; the support buildings each climb at their own
          rate. Gold rides beside the materials on every bill.
        </p>
        <RefTables tables={producerTables} />
        <RefTables tables={supportTables} />

        <h2 className="ledger-head">⚔ Buildings — the war</h2>
        <p className="almanac-cat-blurb">
          Walls buy defence and health, trainers buy permission, the war-works buy percentage, and the
          Engine Yard buys the siege game itself.
        </p>
        <RefTables tables={militaryTables} />

        <h2 className="ledger-head">🛡 Units</h2>
        <p className="almanac-cat-blurb">
          Regulars are population: they count toward your score, carry experience, and can never be
          re-bought. Sellswords are gold, and gold only.
        </p>
        <RefTables tables={unitTables} />

        <h2 className="ledger-head">🏰 Engines of War</h2>
        <p className="almanac-cat-blurb">
          Most engines have one job. The trebuchet has three — walls, buildings and the Battlements — and each engine&apos;s answers are listed beside it.
        </p>
        <RefTables tables={siegeTables} />
      </section>

      <footer className="almanac-foot">
        <span>Figures reflect the current age. The Crown may retune them at each rollover.</span>
        <Link href="/almanac">Back to the Codex of Balance →</Link>
      </footer>
    </main>
  );
}
