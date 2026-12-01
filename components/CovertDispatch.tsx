import Link from "next/link";
import { SCOUTING } from "@/lib/constants";
import { scoutTrust, type CovertFact, type CovertRecord } from "@/lib/engine";

const n = (x: number) => x.toLocaleString("en-US");
const count = (x: number, one: string, many: string) => `${n(x)} ${x === 1 ? one : many}`;

/** Lines under their headings, in the order they were filed. */
function grouped(facts: CovertFact[]): [string, CovertFact[]][] {
  const out: [string, CovertFact[]][] = [];
  for (const f of facts) {
    const g = f.group ?? "";
    const last = out[out.length - 1];
    if (last && last[0] === g) last[1].push(f);
    else out.push([g, [f]]);
  }
  return out;
}

/** The lines of a report. Scout reports carry a margin on every line. */
function Lines({ facts, margins }: { facts: CovertFact[]; margins: boolean }) {
  return (
    <>
      {grouped(facts).map(([group, lines], gi) => (
        <section key={`${group}-${gi}`} className="dsp-group">
          {group && <h4 className="dsp-h">{group}</h4>}
          <table className="dsp-facts">
            <tbody>
              {lines.map((f, i) => (
                <tr key={`${f.label}-${i}`}>
                  <th scope="row">{f.label}</th>
                  <td className="dsp-val">
                    {f.value}
                    {f.note && <small>{f.note}</small>}
                  </td>
                  {margins && (
                    <td className="dsp-margin">
                      {f.margin ? <span>{f.margin}</span> : <span className="is-sure">exact</span>}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </>
  );
}

/** What kind of letter this is: who is writing, and how it turned out. */
function reading(r: CovertRecord) {
  const scout = r.arm === "scout";
  if (r.outcome === "refused") {
    return {
      tone: "refused",
      eyebrow: scout ? "The scouts refused" : "The spies refused",
      lesson: scout
        ? "Nobody rode and nothing was learned. Offer them more turns, or send a smaller party."
        : "Nobody went and nothing was done. More turns, more spies or better Tradecraft would change their answer.",
    };
  }
  if (r.outcome === "failed") {
    return {
      tone: "failed",
      eyebrow: "The mission failed",
      lesson: "Nothing they saw was worth filing. Send more scouts, or give them longer: turns above the least they will ride for stand in for scouts.",
    };
  }
  if (scout) {
    const reliability = r.reliability ?? 1;
    const pct = Math.round(reliability * 100);
    const trust = scoutTrust(reliability);
    const floor = SCOUTING.MIN_RELIABILITY * 100;
    return {
      tone: trust.band,
      eyebrow: "Scouts’ report",
      seal: { big: `${pct}%`, small: "reliable", label: `Reliability ${pct} percent` },
      // The meter runs from the failure line to certainty, not from zero: a
      // report that exists at all is already past the first three fifths.
      meter: Math.max(4, ((pct - floor) / (100 - floor)) * 100),
      verdict: trust.line,
      after: pct < 100
        ? `Any number below may be off by up to ${100 - pct}%, and about ${100 - pct} in every 100 levels or orders are wrong.`
        : "Every figure below is exact.",
    };
  }
  // A spy report's seal is the RESULT: what was done, at a glance.
  const result = r.seal ? { ...r.seal, label: `${r.seal.big} ${r.seal.small}` } : undefined;
  const caught = r.intercepted > 0 ? count(r.intercepted, "spy caught", "spies caught") : "nobody caught";
  if (r.side === "suffered") {
    return {
      tone: r.exposed ? "good" : "poor",
      eyebrow: "Report of the watch",
      seal: result,
      tag: { text: caught, good: r.intercepted > 0 },
      verdict: r.exposed ? "They talked." : "No one was taken.",
      after: r.exposed ? "" : "We do not know who sent them, and there is no one to answer for it.",
    };
  }
  return {
    tone: r.exposed ? "rough" : "sure",
    eyebrow: "Spies\u2019 report",
    seal: result,
    tag: { text: caught, good: r.intercepted === 0 },
    verdict: r.exposed ? `${r.targetName} knows it was you.` : "They have no name to put to it.",
    after: r.exposed ? "Their revenge is open against you." : "",
  };
}

/**
 * One covert mission as a letter: the telling, a seal with the result (how
 * reliable a scout report is; what a spy mission did), a line of judgement,
 * then the figures. Three writers share it — your scoutmaster, your guild
 * master, and the captain of your own watch reporting what was done to you.
 * A refusal or a failed mission is the same letter with no figures.
 */
export function CovertDispatch({ r, when }: { r: CovertRecord; when: string }) {
  const look = reading(r);
  const suffered = r.side === "suffered";
  const done = r.outcome === "report" || r.outcome === "done";
  const agents = r.arm === "scout" ? ["scout", "scouts"] : ["spy", "spies"];

  return (
    <article className={`dsp dsp-${look.tone}`}>
      <header className="dsp-top">
        <div className="dsp-words">
          <p className="dsp-eyebrow">{look.eyebrow}</p>
          <p className="dsp-story">{r.story}</p>
        </div>
        {look.seal && (
          <div className="dsp-seal" role="img" aria-label={look.seal.label}>
            <b>{look.seal.big}</b>
            <span>{look.seal.small}</span>
          </div>
        )}
      </header>

      {look.lesson && <p className="dsp-lesson">{look.lesson}</p>}

      {look.verdict && (
        <div className="dsp-trust">
          {look.meter !== undefined && (
            <div className="dsp-meter" aria-hidden="true">
              <i style={{ width: `${look.meter}%` }} />
            </div>
          )}
          <p>
            {look.tag && <span className={look.tag.good ? "dsp-tag is-good" : "dsp-tag is-bad"}>{look.tag.text}</span>}
            <b>{look.verdict}</b> {look.after}
            {suffered && r.exposed && r.targetId && (
              <>
                <Link href={`/empire/${r.targetId}`}>{r.targetName}</Link> sent them, and your revenge
                is open.
              </>
            )}
          </p>
        </div>
      )}

      {done && <Lines facts={r.facts ?? []} margins={r.arm === "scout"} />}

      <p className="dsp-foot">
        {!suffered && <span>{count(r.sent, agents[0], agents[1])}</span>}
        {!suffered && <span>{n(r.turnsSpent)} spy turns {done ? "spent" : "lost"}</span>}
        {!suffered && r.arm === "spy" && done && r.strength !== undefined && r.strength < 1 && (
          <span>too few for their watch: {Math.round(r.strength * 100)}% of the work was done</span>
        )}
        <span>{when}</span>
      </p>
    </article>
  );
}
