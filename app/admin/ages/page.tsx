import Link from "next/link";
import { ageInPlayOf, listAges, type Age } from "@/lib/server/ages";
import { diffRules, normalizeRules } from "@/lib/constants/rules";
import { adminAgeCreateDraft, adminAgeEnd } from "../ageActions";

export const dynamic = "force-dynamic";

const when = (iso: string | null) => (iso ? new Date(iso).toISOString().slice(0, 16).replace("T", " ") : "—");

function Label({ age }: { age: Age }) {
  return (
    <>
      <b>{age.name}</b>
      <span style={{ opacity: 0.7 }}>
        {" "}
        · {age.beta ? "beta" : `age ${age.number}`}
      </span>
    </>
  );
}

// The ages (spec/ages.md §12). The open age, the drafts being prepared for the
// next one, and the ended ones. Opening, changing, ending and deleting all
// start here.
export default async function AgesPage({ searchParams }: { searchParams: Promise<{ err?: string; ok?: string }> }) {
  const { err, ok } = await searchParams;
  const ages = await listAges({ fresh: true });
  const open = ages.find((a) => a.status === "open");
  const inPlay = ageInPlayOf(ages);
  const drafts = ages.filter((a) => a.status === "draft");
  const ended = ages.filter((a) => a.status === "ended").sort((a, b) => (b.endedAt ?? "").localeCompare(a.endedAt ?? ""));

  return (
    <>
      <h1>Ages</h1>
      {(err || ok) && <p className={`flat-notice ${err ? "is-bad" : "is-good"}`}>{err ?? ok}</p>}

      <div className="flat-card">
        <h2>The open age</h2>
        {open ? (
          <>
            <p>
              <Label age={open} /> — opened {when(open.openedAt)}. Rules version {open.rulesVersion},{" "}
              {Object.keys(diffRules(normalizeRules(open.rules))).length} rules set apart from the defaults,{" "}
              {open.amendments.length} amendment{open.amendments.length === 1 ? "" : "s"}.
            </p>
            <div className="flat-row" style={{ gap: 8, flexWrap: "wrap" }}>
              <Link className="flat-btn" style={{ width: "auto", flex: "0 0 auto" }} href={`/admin/ages/${open.id}`}>
                Its rules — view or change
              </Link>
            </div>
            <hr style={{ border: 0, borderTop: "1px solid var(--flat-line)", margin: "14px 0" }} />
            <form action={adminAgeEnd} className="flat-row" style={{ gap: 8, flexWrap: "wrap" }}>
              <input type="hidden" name="id" value={open.id} />
              <label>
                <input type="checkbox" name="confirm" /> End {open.name}:{" "}
                {open.beta
                  ? "the world stops; as a beta it leaves no page in the Annals."
                  : "the world stops and the age is sealed into the Annals."}
              </label>
              <button className="flat-btn is-danger" type="submit">
                End the age
              </button>
            </form>
            <p className="flat-hint">
              Ending is separate from opening the next. The ended world stays up, frozen, until another age opens.
            </p>
          </>
        ) : (
          <p className="flat-sub">
            No age is open.{" "}
            {inPlay ? (
              <>
                Players see <b>{inPlay.name}</b>, ended and frozen.
              </>
            ) : (
              <>Players see a notice that the next age has not begun.</>
            )}{" "}
            Open one from a draft below.
          </p>
        )}
      </div>

      <div className="flat-card">
        <h2>Start a new age</h2>
        <p className="flat-sub">
          A draft first: name it, set the opening and the knobs, review what differs, then open it. Drafts are
          saved as you go and can be left and come back to.
        </p>
        <form action={adminAgeCreateDraft} className="flat-row" style={{ gap: 8, flexWrap: "wrap" }}>
          <input name="name" placeholder="The age's name" required minLength={3} style={{ minWidth: 240 }} />
          <label>
            <input type="checkbox" name="beta" /> Beta (free, never sealed into the Annals)
          </label>
          <label>
            Start from{" "}
            <select name="from" defaultValue={open?.id ?? ended[0]?.id ?? "defaults"}>
              <option value="defaults">the defaults</option>
              {[...(open ? [open] : []), ...ended].map((a) => (
                <option key={a.id} value={a.id}>
                  the rules of {a.name}
                </option>
              ))}
            </select>
          </label>
          <button className="flat-btn" type="submit">
            Start a draft
          </button>
        </form>
        {drafts.length > 0 && (
          <table className="flat-tbl" style={{ marginTop: 12 }}>
            <thead>
              <tr>
                <th>Draft</th>
                <th>Created</th>
                <th>Set apart from defaults</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {drafts.map((a) => (
                <tr key={a.id}>
                  <td>
                    <Label age={a} />
                  </td>
                  <td>{when(a.createdAt)}</td>
                  <td className="num">{Object.keys(diffRules(normalizeRules(a.rules))).length}</td>
                  <td>
                    <Link href={`/admin/ages/${a.id}`}>Continue →</Link>{" "}
                    <Link href={`/admin/ages/${a.id}/delete`} style={{ marginLeft: 10 }}>
                      Delete
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="flat-card">
        <h2>Ended ages</h2>
        {ended.length === 0 ? (
          <p className="flat-sub">None yet.</p>
        ) : (
          <table className="flat-tbl">
            <thead>
              <tr>
                <th>Age</th>
                <th>Opened</th>
                <th>Ended</th>
                <th>Annals</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {ended.map((a) => (
                <tr key={a.id}>
                  <td>
                    <Label age={a} />
                  </td>
                  <td>{when(a.openedAt)}</td>
                  <td>{when(a.endedAt)}</td>
                  <td>{a.annals ? `sealed${a.annals.winnerName ? `, won by ${a.annals.winnerName}` : ""}` : "none"}</td>
                  <td>
                    <Link href={`/admin/ages/${a.id}`}>Rules</Link>{" "}
                    <Link href={`/admin/ages/${a.id}/delete`} style={{ marginLeft: 10 }}>
                      Delete
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {open && (
          <p className="flat-hint">
            To delete the open age, end it first — or delete it directly from{" "}
            <Link href={`/admin/ages/${open.id}/delete`}>its delete page</Link>, which warns twice.
          </p>
        )}
      </div>
    </>
  );
}
