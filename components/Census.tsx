import { STAMINA } from "@/lib/constants";
import { bareTiers, civilians, mercTotal, military, totalPopulation, troopTotal, type Player } from "@/lib/engine";
import { Art } from "./Art";
import { TiredArt, tiredLabel } from "./TiredArt";
import { BareBadge } from "./BareBadge";

const fmt = (n: number) => n.toLocaleString("en-US");

type Row = {
  key: string;
  art?: string;
  glyph?: string;
  label: string;
  count: number;
  muted?: boolean;
  /** The RANKS of this arm with no sellswords beside them, if any. */
  bare?: string[];
  /** Fighting men wear the army's stamina on their backs; civilians don't. */
  tires?: boolean;
};

/** One arm of the realm's forces: its own men beside the ones it hired. */
type Force = {
  key: string;
  art: string;
  label: string;
  regular: number;
  hired: number;
  /** The RANKS of this arm with no sellswords beside them, if any. */
  bare?: string[];
  /** Fighting men wear the army's stamina on their backs. */
  tires?: boolean;
};

/**
 * The census — who your population actually is. Workers and peasants on the
 * left; on the right every armed or covert role, your OWN men in one column
 * and the HIRED ones of the same kind beside them, so the screen in front of
 * each arm reads at a glance. Hired hands count as neither population nor
 * ranking; spies and scouts are your own people, counted as civilians.
 */
export function Census({ player: p }: { player: Player }) {
  const workerRows: Row[] = [
    { key: "idle", art: "workers/idle", label: "Idle peasants", count: p.idlePeasants, muted: p.idlePeasants === 0 },
    { key: "farmers", art: "workers/farmers", label: "Farmers", count: p.workers.farmers },
    { key: "quarrymen", art: "workers/quarrymen", label: "Quarrymen", count: p.workers.quarrymen },
    { key: "miners", art: "workers/miners", label: "Miners", count: p.workers.miners },
    { key: "lumberjacks", art: "workers/lumberjacks", label: "Lumberjacks", count: p.workers.lumberjacks },
    { key: "merchants", art: "workers/merchants", label: "Merchants", count: p.workers.merchants },
    { key: "researchers", art: "workers/researchers", label: "Researchers", count: p.workers.researchers },
  ];
  const workforce = workerRows.reduce((a, r) => a + r.count, 0);

  const m = p.army.mercenaries;
  const mercs = mercTotal(m);
  // An arm whose regulars have no hired blades of the same arm in front of them
  // is BARE — in battle those blows land on real population. See `bareTiers`.
  const forces: Force[] = [
    { key: "footmen", art: "units/footman", label: "Footmen", regular: troopTotal(p.army.footmen), hired: troopTotal(m.footmen), bare: bareTiers(p, "footmen"), tires: true },
    { key: "archers", art: "units/archer", label: "Archers", regular: troopTotal(p.army.archers), hired: troopTotal(m.archers), bare: bareTiers(p, "archers"), tires: true },
    { key: "cavalry", art: "units/cavalry", label: "Cavalry", regular: troopTotal(p.army.cavalry), hired: troopTotal(m.cavalry), bare: bareTiers(p, "cavalry"), tires: true },
    { key: "engineers", art: "units/engineer", label: "Siege engineers", regular: p.army.siegeEngineers, hired: m.engineers ?? 0, tires: true },
    { key: "spies", art: "units/spy", label: "Spies", regular: p.army.spies, hired: m.spies ?? 0 },
    { key: "scouts", art: "units/scout", label: "Scouts", regular: p.army.scouts, hired: m.scouts ?? 0 },
  ];
  const ownForces = forces.reduce((a, f) => a + f.regular, 0);

  const pic = (art: string, label: string, tires?: boolean) =>
    tires ? (
      <TiredArt path={art} stamina={p.army.stamina} size={65} title={label} race={p.race} />
    ) : (
      <Art path={art} size={65} title={label} race={p.race} />
    );

  return (
    <div className="census">
      <div className="census-col">
        <div className="census-col-head">
          <span>🏘 Workers &amp; peasants</span>
          <span className="census-col-total">{fmt(workforce)}</span>
        </div>
        <ul className="census-list">
          {workerRows.map((r) => (
            <li key={r.key} className={`census-row${r.muted ? " muted" : ""}`}>
              <span className="census-ic">{r.art && pic(r.art, r.label)}</span>
              <span className="census-label">{r.label}</span>
              <span className="census-count">{fmt(r.count)}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="census-col census-forces">
        <div className="census-col-head">
          <span>⚔ Your forces</span>
          <span className="census-col-total">{fmt(ownForces)} own · {fmt(mercs)} hired</span>
        </div>
        <div className="census-stamina">
          Stamina <b>{p.army.stamina}</b>/{STAMINA.MAX} — the host looks <b>{tiredLabel(p.army.stamina)}</b>.
          Rest them and the kit comes back with them.
        </div>
        <table className="census-table">
          <thead>
            <tr>
              <th scope="col" colSpan={2}>Arm</th>
              <th scope="col">Your own</th>
              <th scope="col">Hired</th>
            </tr>
          </thead>
          <tbody>
            {forces.map((f) => (
              <tr key={f.key} className={f.regular + f.hired === 0 ? "muted" : ""}>
                <td className="census-ic">{pic(f.art, f.label, f.tires)}</td>
                <th scope="row" className="census-label">
                  {f.label}
                  {f.bare && <BareBadge arm={f.label.toLowerCase()} tiers={f.bare} />}
                </th>
                <td className="census-count">{fmt(f.regular)}</td>
                <td className={`census-count census-hired${f.hired === 0 ? " is-zero" : ""}`}>{fmt(f.hired)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="census-merc-note">
          <b>Your own</b> are your people: they count toward population, the ladder and the
          victory floor. <b>Hired</b> hands are sellswords: they <b>die first</b> in battle,
          shielding your own, take a Muster Hall bed, and count for <b>neither</b> population nor
          the victory floor. Spies and scouts are counted with your civilians.
        </div>
      </div>

      <div className="census-foot">
        Population <b>{fmt(totalPopulation(p))}</b> — {fmt(civilians(p))} civilians (spies and scouts
        among them) + {fmt(military(p))} under arms.
        {mercs > 0 && (
          <>
            {" "}
            Plus <b>{fmt(mercs)}</b> hired, uncounted.
          </>
        )}
      </div>
    </div>
  );
}
