import { ageInPlayOf, listAges } from "@/lib/server/ages";
import { DEFAULT_RULES, changedPaths, editableValue, normalizeRules, ruleNames } from "@/lib/constants/rules";
import { RULE_AREAS } from "@/lib/constants/ruleAreas";

const show = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v));
const at = (v: Record<string, unknown>, p: string) =>
  p.split(".").reduce<unknown>((x, k) => (x && typeof x === "object" ? (x as Record<string, unknown>)[k] : undefined), v);

/**
 * The age's own rules, for the Codex (spec/ages.md §5): what this age sets
 * apart from the defaults, and every amendment made since it opened, with its
 * reason. Everything else on the page already reads the rules in force.
 */
export async function AgeRulesNotice() {
  let age;
  try {
    age = ageInPlayOf(await listAges());
  } catch {
    return null; // before the ages table exists there is nothing to say
  }
  if (!age) return null;
  const values = normalizeRules(age.rules);
  const rows = ruleNames().flatMap((n) =>
    changedPaths(n, editableValue(n, values[n]), editableValue(n, DEFAULT_RULES[n])).map((p) => ({ n, p })),
  );
  return (
    <section className="almanac-cat" style={{ marginBottom: 18 }}>
      <h2 style={{ margin: "0 0 6px" }}>The rules of {age.name}</h2>
      {rows.length === 0 ? (
        <p className="almanac-cat-blurb">This age plays every rule at its default — the figures below.</p>
      ) : (
        <>
          <p className="almanac-cat-blurb">
            This age sets {rows.length} figure{rows.length === 1 ? "" : "s"} apart from the defaults. The pages below
            already show them as they stand.
          </p>
          <table className="ref-table">
            <thead>
              <tr>
                <th>Area</th>
                <th>Rule</th>
                <th>Default</th>
                <th>This age</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ n, p }) => (
                <tr key={p}>
                  <td>{RULE_AREAS[n]}</td>
                  <td>
                    <code>{p}</code>
                  </td>
                  <td>{show(at(DEFAULT_RULES, p))}</td>
                  <td>
                    <b>{show(at(values, p))}</b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {age.amendments.length > 0 && (
        <>
          <h3 style={{ margin: "14px 0 6px" }}>Changed while the age ran</h3>
          <ul>
            {[...age.amendments].reverse().map((a) => (
              <li key={a.at}>
                <b>{a.at.slice(0, 10)}</b> — {a.reason}{" "}
                <span style={{ opacity: 0.8 }}>
                  ({a.changes.map((c) => `${c.path}: ${show(c.from)} → ${show(c.to)}`).join("; ")})
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
