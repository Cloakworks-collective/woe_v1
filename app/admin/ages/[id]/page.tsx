import Link from "next/link";
import { notFound } from "next/navigation";
import { listAges, type Age } from "@/lib/server/ages";
import {
  DEFAULT_RULES,
  OPENING_RULES,
  changedPaths,
  editableValue,
  normalizeRules,
  ruleNames,
  type RuleValues,
} from "@/lib/constants/rules";
import { AREA_ORDER, RULE_AREAS, RULE_NOTES } from "@/lib/constants/ruleAreas";
import { adminAgeOpen, adminAgeRename, adminAgeResetKnob, adminAgeSaveKnobs } from "../../ageActions";

export const dynamic = "force-dynamic";

type Step = "name" | "opening" | "knobs" | "review" | "open";
const STEPS: { key: Step; label: string }[] = [
  { key: "name", label: "1 · Name" },
  { key: "opening", label: "2 · Opening" },
  { key: "knobs", label: "3 · The knobs" },
  { key: "review", label: "4 · Review" },
  { key: "open", label: "5 · Open" },
];

const json = (v: unknown) => JSON.stringify(v);
const show = (v: unknown) => (typeof v === "string" ? v : json(v));

/** The age to compare against: the most recent other age that has run. */
function previousOf(age: Age, ages: Age[]): Age | undefined {
  return ages
    .filter((a) => a.id !== age.id && a.status !== "draft")
    .sort((a, b) => (b.openedAt ?? "").localeCompare(a.openedAt ?? ""))[0];
}

function areaRules(area: string): string[] {
  return ruleNames().filter((n) => RULE_AREAS[n] === area);
}

/** One area's knobs as a form. */
function KnobForm({
  age,
  area,
  values,
  previous,
  back,
}: {
  age: Age;
  area: string;
  values: RuleValues;
  previous?: RuleValues;
  back: string;
}) {
  const amend = age.status === "open";
  const readOnly = age.status === "ended";
  const names = areaRules(area);
  return (
    <form action={adminAgeSaveKnobs}>
      <input type="hidden" name="id" value={age.id} />
      <input type="hidden" name="back" value={back} />
      <table className="flat-tbl">
        <tbody>
          {names.map((n) => {
            const v = values[n];
            const locked = readOnly || (amend && OPENING_RULES.has(n));
            const fromDefault = changedPaths(n, editableValue(n, v), editableValue(n, DEFAULT_RULES[n]));
            const fromPrev = previous ? changedPaths(n, editableValue(n, v), editableValue(n, previous[n])) : [];
            const isNumber = typeof DEFAULT_RULES[n] === "number";
            const text = JSON.stringify(editableValue(n, v), null, 1);
            return (
              <tr key={n}>
                <td style={{ verticalAlign: "top", width: "38%" }}>
                  <code>{n}</code>
                  {fromDefault.length > 0 && (
                    <span className="flat-pill" style={{ marginLeft: 6 }} title={fromDefault.join(", ")}>
                      changed
                    </span>
                  )}
                  {previous && fromPrev.length > 0 && (
                    <span className="flat-pill" style={{ marginLeft: 6 }} title={fromPrev.join(", ")}>
                      differs from last age
                    </span>
                  )}
                  {RULE_NOTES[n] && <div className="flat-hint">{RULE_NOTES[n]}</div>}
                  {fromDefault.length > 0 && isNumber && (
                    <div className="flat-hint">Default: {show(DEFAULT_RULES[n])}</div>
                  )}
                  {locked && amend && <div className="flat-hint">Set when the age opened; not changeable now.</div>}
                </td>
                <td>
                  {isNumber ? (
                    <input
                      name={locked ? undefined : `r:${n}`}
                      type="number"
                      step="any"
                      defaultValue={v as number}
                      disabled={locked}
                      style={{ width: 160 }}
                    />
                  ) : (
                    <textarea
                      name={locked ? undefined : `r:${n}`}
                      defaultValue={text}
                      disabled={locked}
                      rows={Math.min(18, Math.max(3, text.split("\n").length))}
                      spellCheck={false}
                      style={{ width: "100%", fontFamily: "ui-monospace, monospace", fontSize: 12.5 }}
                    />
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!readOnly && (
        <div className="flat-row" style={{ gap: 8, marginTop: 10, flexWrap: "wrap" }}>
          {amend && (
            <input
              name="reason"
              required
              placeholder="Why the rules are changing (players read this in the Codex)"
              style={{ flex: 1, minWidth: 320 }}
            />
          )}
          <button className={amend ? "flat-btn is-danger" : "flat-btn"} type="submit">
            {amend ? `Amend ${area} in the running age` : `Save ${area}`}
          </button>
        </div>
      )}
    </form>
  );
}

function ResetButtons({ age, area, values, back }: { age: Age; area: string; values: RuleValues; back: string }) {
  const changed = areaRules(area).filter(
    (n) => changedPaths(n, editableValue(n, values[n]), editableValue(n, DEFAULT_RULES[n])).length > 0,
  );
  if (age.status !== "draft" || changed.length === 0) return null;
  return (
    <div className="flat-row" style={{ gap: 6, flexWrap: "wrap", marginTop: 8 }}>
      <span className="flat-hint">Back to the default:</span>
      {changed.map((n) => (
        <form key={n} action={adminAgeResetKnob}>
          <input type="hidden" name="id" value={age.id} />
          <input type="hidden" name="name" value={n} />
          <input type="hidden" name="back" value={back} />
          <button className="flat-btn is-ghost is-small" type="submit">
            {n}
          </button>
        </form>
      ))}
    </div>
  );
}

function Differences({ values, against, label }: { values: RuleValues; against: RuleValues; label: string }) {
  const rows = ruleNames().flatMap((n) =>
    changedPaths(n, editableValue(n, values[n]), editableValue(n, against[n])).map((p) => ({ n, p })),
  );
  const at = (v: RuleValues, p: string) =>
    p.split(".").reduce<unknown>((x, k) => (x && typeof x === "object" ? (x as Record<string, unknown>)[k] : undefined), v);
  return (
    <>
      <h3>
        {label} — {rows.length === 0 ? "none" : `${rows.length} value${rows.length === 1 ? "" : "s"}`}
      </h3>
      {rows.length > 0 && (
        <table className="flat-tbl">
          <thead>
            <tr>
              <th>Area</th>
              <th>Rule</th>
              <th>Was</th>
              <th>Now</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ n, p }) => (
              <tr key={p}>
                <td>{RULE_AREAS[n]}</td>
                <td>
                  <code>{p}</code>
                </td>
                <td>
                  <code>{show(at(against, p))}</code>
                </td>
                <td>
                  <code>{show(at(values, p))}</code>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

export default async function AgePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ step?: string; area?: string; err?: string; ok?: string }>;
}) {
  const { id } = await params;
  const { step: stepParam, area: areaParam, err, ok } = await searchParams;
  const ages = await listAges({ fresh: true });
  const age = ages.find((a) => a.id === id);
  if (!age) notFound();

  const values = normalizeRules(age.rules);
  const prevAge = previousOf(age, ages);
  const previous = prevAge ? normalizeRules(prevAge.rules) : undefined;
  const draft = age.status === "draft";
  const step: Step = draft ? ((STEPS.find((s) => s.key === stepParam)?.key ?? "name") as Step) : "knobs";
  const areas = AREA_ORDER.filter((a) => a !== "Opening" || !draft).filter((a) => areaRules(a).length > 0);
  const area = areas.includes(areaParam ?? "") ? areaParam! : areas[0];
  const knobsBack = `/admin/ages/${id}?step=knobs&area=${encodeURIComponent(area)}`;
  const openingBack = `/admin/ages/${id}?step=opening`;
  const openNow = ages.find((a) => a.status === "open");

  return (
    <>
      <p>
        <Link href="/admin/ages">← Ages</Link>
      </p>
      <h1>
        {age.name}{" "}
        <span style={{ opacity: 0.7, fontSize: "0.6em" }}>
          {age.beta ? "beta" : `age ${age.number}`} · {age.status}
          {age.status !== "draft" && ` · rules v${age.rulesVersion}`}
        </span>
      </h1>
      {(err || ok) && <p className={`flat-notice ${err ? "is-bad" : "is-good"}`}>{err ?? ok}</p>}

      {age.status === "open" && (
        <p className="flat-notice is-bad">
          ⚠️ <b>This age has started.</b> Players are living under these rules right now. A change takes effect at
          once, is logged with your reason, and is shown to everyone in the Codex. The opening rules (starting
          empire, late-joiner head start, bot plan, opening charges) are fixed once an age opens.
        </p>
      )}
      {age.status === "ended" && (
        <p className="flat-notice">This age has ended. Its rules are kept as they were, for the record.</p>
      )}

      {draft && (
        <div className="flat-row" style={{ gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
          {STEPS.map((s) => (
            <Link
              key={s.key}
              href={`/admin/ages/${id}?step=${s.key}`}
              className={`flat-btn is-small ${s.key === step ? "" : "is-ghost"}`}
            >
              {s.label}
            </Link>
          ))}
        </div>
      )}

      {draft && step === "name" && (
        <div className="flat-card">
          <h2>Name the age</h2>
          <form action={adminAgeRename} className="flat-row" style={{ gap: 8, flexWrap: "wrap" }}>
            <input type="hidden" name="id" value={age.id} />
            <input name="name" defaultValue={age.name} required minLength={3} style={{ minWidth: 280 }} />
            <label>
              <input type="checkbox" name="beta" defaultChecked={age.beta} /> Beta — free, never sealed into the Annals
            </label>
            <button className="flat-btn" type="submit">
              Save and go on
            </button>
          </form>
          <p className="flat-hint">
            {age.beta ? "A beta takes no number." : `It will be age ${age.number} in the Annals.`}
          </p>
        </div>
      )}

      {draft && step === "opening" && (
        <div className="flat-card">
          <h2>The opening</h2>
          <p className="flat-sub">
            How a ruler begins: the newcomer shield, the starting empire, the late joiner&apos;s head start, the
            opening charges, and how many AI rulers the bot server founds. These are fixed once the age opens.
          </p>
          <KnobForm age={age} area="Opening" values={values} previous={previous} back={openingBack} />
          <ResetButtons age={age} area="Opening" values={values} back={openingBack} />
          <p style={{ marginTop: 12 }}>
            <Link className="flat-btn" href={`/admin/ages/${id}?step=knobs`}>
              Next: the knobs →
            </Link>
          </p>
        </div>
      )}

      {(step === "knobs" || !draft) && (
        <div className="flat-card">
          <h2>{draft ? "The knobs" : "The rules"}</h2>
          <div className="flat-row" style={{ gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
            {(draft ? areas : ["Opening", ...areas.filter((a) => a !== "Opening")]).map((a) => (
              <Link
                key={a}
                href={`/admin/ages/${id}?step=knobs&area=${encodeURIComponent(a)}`}
                className={`flat-btn is-small ${a === area ? "" : "is-ghost"}`}
              >
                {a}
              </Link>
            ))}
          </div>
          <KnobForm age={age} area={area} values={values} previous={previous} back={knobsBack} />
          <ResetButtons age={age} area={area} values={values} back={knobsBack} />
          {draft && (
            <p style={{ marginTop: 12 }}>
              <Link className="flat-btn" href={`/admin/ages/${id}?step=review`}>
                Next: review →
              </Link>
            </p>
          )}
        </div>
      )}

      {(step === "review" || !draft) && (
        <div className="flat-card">
          <h2>{draft ? "Review" : "How these rules differ"}</h2>
          <Differences values={values} against={DEFAULT_RULES} label="Set apart from the defaults" />
          {previous && prevAge && <Differences values={values} against={previous} label={`Changed since ${prevAge.name}`} />}
          {draft && (
            <p style={{ marginTop: 12 }}>
              <Link className="flat-btn" href={`/admin/ages/${id}?step=open`}>
                Next: open →
              </Link>
            </p>
          )}
        </div>
      )}

      {age.amendments.length > 0 && (
        <div className="flat-card">
          <h2>Amendments</h2>
          <table className="flat-tbl">
            <thead>
              <tr>
                <th>When</th>
                <th>Why</th>
                <th>What</th>
              </tr>
            </thead>
            <tbody>
              {[...age.amendments].reverse().map((a) => (
                <tr key={a.at}>
                  <td>{a.at.slice(0, 16).replace("T", " ")}</td>
                  <td>{a.reason}</td>
                  <td>
                    {a.changes.map((c) => (
                      <div key={c.path}>
                        <code>{c.path}</code>: {show(c.from)} → {show(c.to)}
                      </div>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {draft && step === "open" && (
        <div className="flat-card">
          <h2>Open {age.name}</h2>
          {openNow ? (
            <p className="flat-notice is-bad">
              {openNow.name} is still open. <Link href="/admin/ages">End it first</Link>.
            </p>
          ) : (
            <>
              <p className="flat-sub">
                Opening freezes the full ruleset onto the age and starts a new, empty world at turn 0. Every ruler
                founds into it under the newcomer shield. The rules can still be changed afterwards, but only as
                amendments, each logged and shown in the Codex.
                {age.beta && " As a beta it is free, and when it ends it leaves no page in the Annals."}
              </p>
              <form action={adminAgeOpen} className="flat-row" style={{ gap: 8, flexWrap: "wrap" }}>
                <input type="hidden" name="id" value={age.id} />
                <label>
                  <input type="checkbox" name="confirm" /> Open {age.name} now
                </label>
                <button className="flat-btn is-danger" type="submit">
                  Open the age
                </button>
              </form>
            </>
          )}
        </div>
      )}

      {age.status !== "open" && (
        <p style={{ marginTop: 16 }}>
          <Link href={`/admin/ages/${id}/delete`}>Delete this {draft ? "draft" : "age"}…</Link>
        </p>
      )}
    </>
  );
}
