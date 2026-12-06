import { Fragment, type ReactNode } from "react";
import { Panel } from "@/components/Panel";
import { STAMINA } from "@/lib/constants";
import { battleChronicle, buildingName } from "@/lib/engine/chronicle";
import type { BattleForces, BattleReport, TroopCounts, UnitLosses } from "@/lib/engine";
import { fmt } from "@/lib/format";

const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
const pretty = (s: string) => s.replace(/_/g, " ");

/**
 * The full account of a single battle, in three parts.
 *
 *   THE CHRONICLE   the battle told step by step, by NAME — nobody is "us" —
 *                   so the same text serves both commanders and a passer-by.
 *                   Every step that kills says what it cost in regulars.
 *   THE RECKONING   three tables: walls and siege, troops, gold and goods.
 *   THE COMMANDERS  what each side has left, and the experience won. Shown
 *                   only to the two rulers who fought (`viewer`).
 *
 * The text comes from lib/engine/chronicle.ts, which reads the report's step
 * numbers; this file only lays it out.
 */

/** A plate from the pixel kit. */
function Ico({ name, size = 22 }: { name: string; size?: number }) {
  return (
    <img
      src={`/art/ui/icons/${name}.png`}
      alt=""
      width={size}
      height={size}
      className="br-ico"
      style={{ width: size, height: size }}
    />
  );
}

/** A section heading with its plate. */
function H({ icon, children }: { icon: string; children: ReactNode }) {
  return (
    <h4 className="br-h">
      <Ico name={icon} size={24} />
      {children}
    </h4>
  );
}

/** Siege pieces as counted nouns, one name everywhere in the report. */
const ENGINE: Record<string, string> = {
  ropes: "rope teams", ladders: "ladders", siege_towers: "siege towers", rams: "battering rams",
  ballistae: "ballistae", trebuchets: "trebuchets", counter_engine: "Tower Catapults", springalds: "Springalds",
  hoardings: "Hoardings", forkpoles: "fork poles", fire_pots: "fire pots", boiling_oil: "cauldrons of oil", rocks: "rocks",
};

/**
 * Who marched — the muster roll, before any of the dead are counted.
 *
 * Without this the losses are unreadable: 853 fallen is a rout or a scratch
 * depending on whether five thousand came or nine hundred, and the report gave
 * the reader no way to tell which.
 *
 * `full` is a raid or an assault, where the whole host turns out. A BOMBARD
 * passes false: no soldier is present, so listing footmen and cavalry would be
 * describing an army that stayed at home.
 */
function ForcesTable({
  a,
  d,
  aName,
  dName,
  full,
  siege,
  title = "Who marched",
}: {
  a: BattleForces;
  d: BattleForces;
  aName: string;
  dName: string;
  full: boolean;
  /** The table's own heading: who marched, or who was left. */
  title?: string;
  /** Is masonry in play at all? A RAID is open field — no wall, no engines, no
   *  emplaced works — so those rows are not "none", they are not applicable,
   *  and printing them as empty invites the reader to wonder what went wrong. */
  siege: boolean;
}) {
  const tiers = (t: TroopCounts) => t.light + t.medium + t.heavy;
  const spread = (t: TroopCounts) => `${t.light} / ${t.medium} / ${t.heavy}`;
  const ENGINE_NAME = ENGINE;
  /**
   * Engines as a LIST, one per line.
   *
   * Joined with commas this was "30 battering rams, 40 grapple teams, 30 ladder
   * parties, 24 ballistae, 40 trebuchets, 18 siege towers" — a wall of text in
   * a table cell, wrapping mid-phrase, with no way to compare one side's train
   * against the other's without reading both end to end.
   */
  const engineList = (g: BattleForces["gear"] | BattleForces["counters"]) => {
    const rows = Object.entries(g).filter(([, n]) => (n ?? 0) > 0);
    if (rows.length === 0) return <span className="br-none">none</span>;
    return (
      <ul className="br-engines">
        {rows.map(([k, n]) => (
          <li key={k}>
            <b>{fmt(n ?? 0)}</b> {ENGINE_NAME[k] ?? pretty(k)}
          </li>
        ))}
      </ul>
    );
  };

  const ARMS = [
    { label: "Footmen", icon: "army", reg: "footmen", merc: "mercFootmen" },
    { label: "Archers", icon: "target", reg: "archers", merc: "mercArchers" },
    { label: "Cavalry", icon: "horse", reg: "cavalry", merc: "mercCavalry" },
  ] as const;

  return (
    <div className="tbl-scroll">
      <table className="tbl br-forces">
        <thead>
          <tr>
            <th>{title}</th>
            <th className="num">{aName}</th>
            <th className="num">{dName}</th>
          </tr>
        </thead>
        <tbody>
          {full &&
            ARMS.map((arm) => (
              <tr key={arm.reg}>
                <td>
                  <Ico name={arm.icon} size={18} />
                  {arm.label}
                  <span className="br-sub"> — light / medium / heavy</span>
                </td>
                {[a, d].map((side, i) => (
                  <td className="num" key={i}>
                    <b>{fmt(tiers(side[arm.reg]))}</b>
                    <span className="br-forces-spread">{spread(side[arm.reg])}</span>
                    {tiers(side[arm.merc]) > 0 && (
                      <span className="br-forces-merc">
                        +{fmt(tiers(side[arm.merc]))} hired ({spread(side[arm.merc])})
                      </span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          {siege && (
          <tr>
            <td>
              <Ico name="wrench" size={18} />
              Engineers
            </td>
            <td className="num">{fmt(a.engineers)}</td>
            <td className="num">{fmt(d.engineers)}</td>
          </tr>
          )}
          {/* Two rows, not one cell with both crammed in. The train you bring
              and the works you have emplaced are different kinds of thing, and
              the defender fields both. */}
          {siege && (
          <>
          <tr>
            <td>
              <Ico name="siege" size={18} />
              Siege train
            </td>
            <td className="br-forces-list">{engineList(a.gear)}</td>
            <td className="br-forces-list">{engineList(d.gear)}</td>
          </tr>
          <tr>
            <td>
              <Ico name="clan" size={18} />
              Battlements
            </td>
            <td className="br-forces-list">{engineList(a.counters)}</td>
            <td className="br-forces-list">{engineList(d.counters)}</td>
          </tr>
          <tr>
            <td>
              <Ico name="brick" size={18} />
              Wall
            </td>
            <td className="num">
              {a.wallLevel > 0 ? `Level ${a.wallLevel} · ${Math.round(a.wallIntegrity * 100)}%` : "—"}
            </td>
            <td className="num">
              {d.wallLevel > 0 ? `Level ${d.wallLevel} · ${Math.round(d.wallIntegrity * 100)}%` : "none"}
            </td>
          </tr>
          </>
          )}
          <tr>
            <td>
              <Ico name="fire" size={18} />
              Stamina
            </td>
            <td className="num">{a.stamina} of {STAMINA.MAX}</td>
            <td className="num">{d.stamina} of {STAMINA.MAX}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/** One side of the verdict bar. */
function LossBar({ name, share, won }: { name: string; share: number; won: boolean }) {
  return (
    <div className={`br-side${won ? " is-victor" : ""}`}>
      <div className="br-side-head">
        <b>{name}</b>
        <span className="br-side-pct">gave up {pct(share)}</span>
      </div>
      <span className="br-track">
        {/* Scaled against 50%, not 100%: a battle is decided long before either
            host loses half of what it brought, so a bar drawn to 100% renders
            every real fight as two near-empty slivers. */}
        <i style={{ width: `${Math.min(100, share * 200)}%` }} />
      </span>
      {won && (
        <span className="br-crown">
          <Ico name="medal" size={15} /> carried the field
        </span>
      )}
    </div>
  );
}

/** A paragraph of the chronicle: `**this**` is emphasis. */
function Told({ text }: { text: string }) {
  return (
    <p className="br-told">
      {text.split("**").map((bit, i) => (i % 2 ? <b key={i}>{bit}</b> : <Fragment key={i}>{bit}</Fragment>))}
    </p>
  );
}

const SECTION_ICON: Record<string, string> = {
  "The engines speak": "siege",
  "The climb": "castle",
  "The gate": "fire",
  "The wall": "brick",
  "The town": "fire",
  "Bolt and timber": "target",
  "The archers": "target",
  "The charge": "horse",
  "The lines": "army",
  "The crews": "wrench",
  "The sally": "castle",
  "No battle is joined": "banner",
};

const STORES = new Set(["fire_pots", "boiling_oil", "rocks"]);

/** "3 siege towers, 2 rams" from a count map; "none" when empty. */
function counted(m: Partial<Record<string, number>> | undefined, keep: (k: string) => boolean = () => true): string {
  const rows = Object.entries(m ?? {}).filter(([k, n]) => (n ?? 0) > 0 && keep(k));
  return rows.length ? rows.map(([k, n]) => `${fmt(n as number)} ${ENGINE[k] ?? pretty(k)}`).join(", ") : "none";
}
function worn(m: Partial<Record<string, number>> | undefined): string {
  // A kind worn right through was destroyed, and is listed there instead.
  const rows = Object.entries(m ?? {}).filter(([, x]) => (x ?? 0) >= 0.005 && (x ?? 0) < 0.995);
  return rows.length ? rows.map(([k, x]) => `${ENGINE[k] ?? pretty(k)} ${Math.round((x as number) * 100)}%`).join(", ") : "none";
}

/** A two-sided table of the reckoning. `strong` rows are the ones that matter. */
function Reckoning({
  title, a, d, rows,
}: {
  title: string;
  a: string;
  d: string;
  rows: { label: ReactNode; a: ReactNode; d: ReactNode; strong?: boolean; muted?: boolean }[];
}) {
  return (
    <div className="tbl-scroll">
      <table className="tbl br-losses br-reckoning">
        <thead>
          <tr>
            <th>{title}</th>
            <th className="num">{a}</th>
            <th className="num">{d}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className={r.muted ? "br-merc-row" : undefined}>
              <td>{r.strong ? <b>{r.label}</b> : r.label}</td>
              <td className={`num${r.strong ? " br-reg" : ""}`}>{r.a}</td>
              <td className={`num${r.strong ? " br-reg" : ""}`}>{r.d}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function BattleReportPanel({
  report,
  viewer = null,
}: {
  report: BattleReport;
  /** Which side the reader fought on, or null for anyone else. Only a
   *  commander is shown what each army has left. */
  viewer?: "attacker" | "defender" | null;
}) {
  const A = report.attackerName;
  const D = report.defenderName;
  const won = report.victor === "attacker";
  const share = report.healthLostShare;
  const chronicle = battleChronicle(report);
  const isBombard = report.mode === "bombard";
  const hasWalls = report.mode !== "raid";

  // Regulars each side LOST, from its own ledger — soldiers and engineers.
  const regularsLost = (l: UnitLosses) => l.footmen + l.archers + l.cavalry + l.engineers;
  const none = (n: number, unit = "") => (n > 0 ? `${fmt(n)}${unit}` : "none");

  const wallBefore = report.forces?.defender.wallIntegrity ?? 0;
  const wallLevel = report.forces?.defender.wallLevel ?? 0;
  const wallAfter = Math.max(0, wallBefore - report.wallIntegrityDamage);
  const goods = (["food", "wood", "stone", "ore"] as const)
    .filter((k) => report.loot.resources[k] > 0)
    .map((k) => `${fmt(report.loot.resources[k])} ${k}`);
  const looted = [...(report.loot.gold > 0 ? [`${fmt(report.loot.gold)} gold`] : []), ...goods].join(", ") || "nothing";
  const s = report.salvage;
  const stripped =
    s && s.gold + s.ore > 0
      ? [...(s.gold > 0 ? [`${fmt(s.gold)} gold`] : []), ...(s.ore > 0 ? [`${fmt(s.ore)} ore`] : [])].join(", ")
      : "nothing";

  return (
    <Panel title={`Battle Report — ${A} against ${D}`}>
      {/* ── The verdict ──────────────────────────────────────────────────── */}
      <div className={`br-verdict tone-${report.victor === "none" ? "none" : won ? "win" : "loss"}`}>
        <div className="br-headline">
          <Ico name={report.victor === "none" ? "blast" : won ? "trophy" : "castle"} size={30} />
          {chronicle.title}
        </div>
        <p className="br-why">{chronicle.preamble}</p>
        {share && !report.yielded && report.victor !== "none" && (
          <div className="br-bars">
            <LossBar name={A} share={share.attacker} won={won} />
            <LossBar name={D} share={share.defender} won={!won} />
          </div>
        )}
      </div>

      {/* ── The chronicle ────────────────────────────────────────────────── */}
      {chronicle.sections.map((section, i) => (
        <section key={i} className="br-chapter">
          <H icon={SECTION_ICON[section.heading] ?? (i === chronicle.sections.length - 1 ? "skull" : "banner")}>
            {section.heading}
          </H>
          {section.paragraphs.map((text, j) => (
            <Told key={j} text={text} />
          ))}
        </section>
      ))}

      {/* A report filed before battles recorded their steps has no chronicle
          to tell: fall back to the lines written at the time, which speak from
          the attacker's side. */}
      {!report.steps && !report.yielded && !isBombard && report.log.length > 0 && (
        <section className="br-chapter">
          <H icon="banner">As {A}&rsquo;s captains told it</H>
          {report.log.map((l, i) => (
            <p key={i} className="br-told">{l.text}</p>
          ))}
        </section>
      )}

      {/* ── The reckoning ────────────────────────────────────────────────── */}
      <H icon="medal">The reckoning</H>
      {hasWalls && (
        <Reckoning
          title="Walls and siege"
          a={A}
          d={D}
          rows={[
            {
              label: "Wall",
              a: "—",
              d: wallLevel > 0
                ? `${Math.round(wallAfter * 100)}% standing (${(report.wallIntegrityDamage * 100).toFixed(1)}% lost)`
                : "no wall",
            },
            { label: "Destroyed in the fight", a: counted(report.siegeGearLost), d: counted(report.siegeCountersLost, (k) => !STORES.has(k)) },
            { label: "Damaged", a: worn(report.siegeGearWorn), d: worn(report.siegeCountersWorn) },
            { label: "Stores spent", a: "—", d: counted(report.siegeCountersLost, (k) => STORES.has(k)), muted: true },
            ...(report.buildingDamage?.length
              ? [{
                  label: "Buildings damaged",
                  a: "—",
                  d: report.buildingDamage
                    .filter((b) => b.integrityLost >= 0.005)
                    .map((b) => `${buildingName(b.building)} ${Math.round(b.integrityLost * 100)}%`)
                    .join(", ") || "none",
                }]
              : []),
          ]}
        />
      )}
      <Reckoning
        title="Troops"
        a={A}
        d={D}
        rows={[
          { label: "Regulars lost", a: none(regularsLost(report.attackerLosses)), d: none(regularsLost(report.defenderLosses)), strong: true },
          ...(isBombard && !report.sortied
            ? []
            : [
                { label: "— footmen", a: fmt(report.attackerLosses.footmen), d: fmt(report.defenderLosses.footmen), muted: true },
                { label: "— archers", a: fmt(report.attackerLosses.archers), d: fmt(report.defenderLosses.archers), muted: true },
                { label: "— cavalry", a: fmt(report.attackerLosses.cavalry), d: fmt(report.defenderLosses.cavalry), muted: true },
              ]),
          ...(hasWalls
            ? [{ label: "— engineers", a: fmt(report.attackerLosses.engineers), d: fmt(report.defenderLosses.engineers), muted: true }]
            : []),
          { label: "Sellswords lost", a: none(report.attackerLosses.mercenaries), d: none(report.defenderLosses.mercenaries) },
          ...(report.attackerLosses.mercenariesDisbanded + report.defenderLosses.mercenariesDisbanded > 0
            ? [{ label: "Sellswords paid off afterwards", a: none(report.attackerLosses.mercenariesDisbanded), d: none(report.defenderLosses.mercenariesDisbanded), muted: true }]
            : []),
          ...((report.woundedRecovered ?? 0) > 0
            ? [{ label: "Wounded saved by surgeons", a: "—", d: fmt(report.woundedRecovered ?? 0), muted: true }]
            : []),
          { label: "Stamina lost", a: fmt(report.staminaLoss.attacker), d: fmt(report.staminaLoss.defender) },
          ...(report.civiliansDisplaced > 0
            ? [{ label: "Civilians who fled", a: "—", d: fmt(report.civiliansDisplaced) }]
            : []),
        ]}
      />
      {!isBombard && (
        <Reckoning
          title="Gold and goods"
          a={A}
          d={D}
          rows={[
            { label: "Looted", a: looted, d: "—" },
            { label: "Stripped from the fallen", a: won ? stripped : "nothing", d: won ? "nothing" : stripped },
          ]}
        />
      )}

      {/* ── For the two commanders only ──────────────────────────────────── */}
      {viewer && report.forces && report.after && (
        <section className="br-private">
          <H icon="banner">For the two commanders only</H>
          <p className="br-note">
            Hidden from anyone who did not fight in this battle. You were the{" "}
            <b>{viewer}</b>.
          </p>
          <Reckoning
            title="When it was over"
            a={A}
            d={D}
            rows={[
              {
                label: "Stamina remaining",
                a: `${report.after.attacker.stamina} of ${STAMINA.MAX}`,
                d: `${report.after.defender.stamina} of ${STAMINA.MAX}`,
                strong: true,
              },
              {
                label: "Experience gained",
                a: fmt(report.experienceChange.attacker),
                d: fmt(report.experienceChange.defender),
              },
              ...(report.siegeExperienceChange &&
              report.siegeExperienceChange.attacker + report.siegeExperienceChange.defender !== 0
                ? [{
                    label: "Siege experience gained",
                    a: fmt(report.siegeExperienceChange.attacker),
                    d: fmt(report.siegeExperienceChange.defender),
                  }]
                : []),
            ]}
          />
          <ForcesTable
            title="Who was left"
            a={report.after.attacker}
            d={report.after.defender}
            aName={A}
            dName={D}
            full={!isBombard}
            siege={hasWalls}
          />
          <ForcesTable
            title="Who marched"
            a={report.forces.attacker}
            d={report.forces.defender}
            aName={A}
            dName={D}
            full={!isBombard}
            siege={hasWalls}
          />
        </section>
      )}
    </Panel>
  );
}
