import fs from "node:fs";
import path from "node:path";
import Link from "next/link";
import { ART_VERSION } from "@/components/Art";
import { RACE_NAMES } from "@/lib/constants";
import { ADVISORS, ADVISOR_NAMES } from "@/lib/constants/advisors";
import type { Race } from "@/lib/constants/races";

// The art gallery: every picture the game draws, read straight from
// public/art so a new file shows up without touching this page. Grouped the
// way the game uses them — a unit by race and stamina, a building by level and
// damage — so a missing or mismatched state stands out as a gap in its row.

export const dynamic = "force-dynamic";
export const metadata = { title: "Art · Crown Chamber" };

const ROOT = path.join(process.cwd(), "public", "art");
const RACES: Race[] = ["human", "elf", "dwarf", "orc", "troll", "gnoll"];
const TABS = [
  { key: "units", label: "Units" },
  { key: "buildings", label: "Buildings" },
  { key: "advisors", label: "Advisors" },
  { key: "workers", label: "Workers" },
  { key: "other", label: "Siege, clan & icons" },
] as const;
type Tab = (typeof TABS)[number]["key"];

const UNITS = ["footman", "archer", "cavalry", "engineer", "mercenary", "spy", "scout"];
const UNIT_STATES = [
  { suffix: "", label: "Rested" },
  { suffix: "-worn", label: "Tired" },
  { suffix: "-spent", label: "Spent" },
];
const DAMAGE = [
  { suffix: "", label: "Whole" },
  { suffix: "-hurt", label: "Damaged" },
  { suffix: "-wreck", label: "Wrecked" },
];

const exists = (rel: string) => fs.existsSync(path.join(ROOT, rel));
const list = (rel: string) => {
  try {
    return fs.readdirSync(path.join(ROOT, rel), { withFileTypes: true });
  } catch {
    return [];
  }
};
const title = (id: string) => id.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

function Pic({ rel, label, size = 240 }: { rel: string; label?: string; size?: number }) {
  const ok = exists(rel);
  return (
    <figure className="ag-pic" title={rel}>
      {ok ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/art/${rel}?v=${ART_VERSION}`} alt={rel} width={size} height={size} loading="lazy" />
      ) : (
        <span className="ag-missing" style={{ width: size, height: size }}>missing</span>
      )}
      {label && <figcaption>{label}</figcaption>}
    </figure>
  );
}

function Units({ by }: { by: "race" | "unit" }) {
  if (by === "race") {
    return RACES.map((r) => (
      <section key={r} className="flat-card">
        <h3>{RACE_NAMES[r]}</h3>
        <table className="ag-table">
          <thead>
            <tr>
              <th />
              {UNIT_STATES.map((s) => <th key={s.label}>{s.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {UNITS.map((u) => (
              <tr key={u}>
                <th>{title(u)}</th>
                {UNIT_STATES.map((s) =>
                  s.suffix && !exists(`units/${r}/${u}${s.suffix}.png`) && !exists(`units/${r}/${u}-worn.png`) ? (
                    <td key={s.label} className="ag-na">—</td>
                  ) : (
                    <td key={s.label}><Pic rel={`units/${r}/${u}${s.suffix}.png`} /></td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    ));
  }
  // Side by side across races: the way to spot one people drawn off-style.
  return UNITS.map((u) => (
    <section key={u} className="flat-card">
      <h3>{title(u)}</h3>
      <table className="ag-table">
        <thead>
          <tr>
            <th />
            {RACES.map((r) => <th key={r}>{RACE_NAMES[r]}</th>)}
          </tr>
        </thead>
        <tbody>
          {UNIT_STATES.filter((s) => !s.suffix || RACES.some((r) => exists(`units/${r}/${u}${s.suffix}.png`))).map((s) => (
            <tr key={s.label}>
              <th>{s.label}</th>
              {RACES.map((r) => <td key={r}><Pic rel={`units/${r}/${u}${s.suffix}.png`} /></td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  ));
}

function Buildings() {
  const ids = list("buildings").filter((d) => d.isDirectory()).map((d) => d.name).sort();
  return (
    <>
      <p className="flat-sub">
        Buildings are shared by every race. Each is drawn at three stages of growth, and each stage whole, damaged
        (bombarded) and wrecked. The first picture is the plain icon used in lists.
      </p>
      <div className="ag-cards">
      {ids.map((id) => {
        const files = list(`buildings/${id}`).map((f) => f.name);
        const levels = [...new Set(files.map((f) => f.match(/^(\d+)/)?.[1]).filter(Boolean))].sort();
        // A building a bombard cannot touch has no damage art by design — say
        // so, rather than flag two empty columns as missing.
        const damaged = files.some((f) => f.includes("-hurt") || f.includes("-wreck"));
        const states = damaged ? DAMAGE : DAMAGE.slice(0, 1);
        return (
          <section key={id} className="flat-card">
            <h3>
              {title(id)} {!damaged && <small className="ag-note">cannot be bombarded — no damage art</small>}
            </h3>
            <div className="ag-bld">
              <Pic rel={`buildings/${id}.png`} label="Icon" />
              <table className="ag-table">
                <thead>
                  <tr>
                    <th />
                    {states.map((d) => <th key={d.label}>{d.label}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {levels.map((l) => (
                    <tr key={l}>
                      <th>Stage {l}</th>
                      {states.map((d) => <td key={d.label}><Pic rel={`buildings/${id}/${l}${d.suffix}.png`} /></td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
      </div>
    </>
  );
}

function Advisors() {
  return (
    <section className="flat-card">
      <table className="ag-table">
        <thead>
          <tr>
            <th />
            {ADVISORS.map((a) => <th key={a.key}>{a.name}</th>)}
          </tr>
        </thead>
        <tbody>
          {RACES.map((r) => (
            <tr key={r}>
              <th>{RACE_NAMES[r]}</th>
              {ADVISORS.map((a) => (
                <td key={a.key}><Pic rel={`advisors/${r}/${a.key}.png`} label={ADVISOR_NAMES[r][a.key]} size={300} /></td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Workers() {
  const roles = [...new Set(RACES.flatMap((r) => list(`workers/${r}`).map((f) => f.name.replace(/\.png$/, ""))))].sort();
  return (
    <section className="flat-card">
      <table className="ag-table">
        <thead>
          <tr>
            <th />
            {RACES.map((r) => <th key={r}>{RACE_NAMES[r]}</th>)}
          </tr>
        </thead>
        <tbody>
          {roles.map((w) => (
            <tr key={w}>
              <th>{title(w)}</th>
              {RACES.map((r) => <td key={r}><Pic rel={`workers/${r}/${w}.png`} /></td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** Every other folder, flat: a heading per folder, its sub-folders inline. */
function Other() {
  const skip = new Set(["units", "buildings", "advisors", "workers"]);
  const walk = (rel: string): string[] =>
    list(rel).flatMap((e) => (e.isDirectory() ? walk(`${rel}/${e.name}`) : e.name.endsWith(".png") ? [`${rel}/${e.name}`] : []));
  return list("")
    .filter((d) => d.isDirectory() && !skip.has(d.name))
    .map((d) => {
      const files = walk(d.name).sort();
      return (
        <section key={d.name} className="flat-card">
          <h3>
            {title(d.name)} <small className="flat-sub">{files.length}</small>
          </h3>
          <div className="ag-flow">
            {files.map((f) => (
              <Pic key={f} rel={f} label={f.slice(d.name.length + 1).replace(/\.png$/, "")} size={d.name === "ui" ? 160 : 220} />
            ))}
          </div>
        </section>
      );
    });
}

export default async function ArtPage({ searchParams }: { searchParams: Promise<{ tab?: string; by?: string }> }) {
  const sp = await searchParams;
  const tab: Tab = (TABS.find((t) => t.key === sp.tab)?.key ?? "units") as Tab;
  const by = sp.by === "unit" ? "unit" : "race";
  if (!fs.existsSync(ROOT)) {
    return <div className="flat-card">The art folder is not on this server&apos;s disk. Open this page on a local build.</div>;
  }
  return (
    <>
      <div className="flat-card">
        <h2>Art gallery</h2>
        <p className="flat-sub">Every picture in public/art, as the game uses it. Hover a picture for its file path; a red box is a picture the game asks for that does not exist.</p>
        <nav className="ag-tabs">
          {TABS.map((t) => (
            <Link scroll={false} key={t.key} href={`/admin/art?tab=${t.key}`} className={`flat-btn${t.key === tab ? " is-on" : ""}`}>
              {t.label}
            </Link>
          ))}
        </nav>
        {tab === "units" && (
          <p className="ag-sub-tabs">
            Group by:{" "}
            <Link scroll={false} href="/admin/art?tab=units&by=race" className={by === "race" ? "is-on" : ""}>race</Link> ·{" "}
            <Link scroll={false} href="/admin/art?tab=units&by=unit" className={by === "unit" ? "is-on" : ""}>unit (races side by side)</Link>
          </p>
        )}
      </div>
      {tab === "units" && <Units by={by} />}
      {tab === "buildings" && <Buildings />}
      {tab === "advisors" && <Advisors />}
      {tab === "workers" && <Workers />}
      {tab === "other" && <Other />}
    </>
  );
}
