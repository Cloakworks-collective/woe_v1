import Link from "next/link";
import { Btn } from "./Btn";
import { CmdForm } from "./CmdForm";
import { TICKS_PER_HOUR, TURNS_PER_DAY, WAR } from "@/lib/constants";
import { reparationDue, YIELD_KINDS, type Clan, type Reparation, type TurnYield, type WarResult } from "@/lib/engine";
import { fmt } from "@/lib/format";

// What a won war pays and a lost one costs: the reparations still running in
// either direction, and the roll of wars this clan has won and lost.

const ICON: Record<string, string> = { gold: "🪙", food: "🌾", wood: "🪵", stone: "🪨", ore: "⛏" };
const hoursLeft = (untilTick: number, tick: number) => Math.max(1, Math.ceil((untilTick - tick) / TICKS_PER_HOUR));
const NOTHING: TurnYield = { gold: 0, food: 0, wood: 0, stone: 0, ore: 0 };

/** "🪙 1,200 · 🌾 300", leaving out what is nothing. */
function Goods({ of }: { of: TurnYield }) {
  const kinds = YIELD_KINDS.filter((k) => of[k] > 0);
  if (kinds.length === 0) return <span style={{ color: "var(--ink-soft)" }}>nothing yet</span>;
  return (
    <>
      {kinds.map((k, i) => (
        <span key={k} title={k} style={{ whiteSpace: "nowrap" }}>
          {i > 0 && " · "}
          {ICON[k]} {fmt(of[k])}
        </span>
      ))}
    </>
  );
}

/** Reparations flowing INTO this clan's Storage. */
export function ReparationsIn({ reparations, tick }: { reparations: Reparation[]; tick: number }) {
  if (reparations.length === 0) return null;
  return (
    <table className="tbl">
      <thead>
        <tr>
          <th>Paid by</th>
          <th className="num">Rulers paying</th>
          <th>Into your Storage so far</th>
          <th className="num">Ends in</th>
        </tr>
      </thead>
      <tbody>
        {reparations.map((r) => (
          <tr key={r.fromClanId + r.endsAtTick}>
            <td>
              <b>
                <Link href={`/clan/${r.fromClanId}`}>{r.fromClanName}</Link>
              </b>
            </td>
            <td className="num">{Object.keys(r.payers).length}</td>
            <td>
              <Goods of={r.collected} />
            </td>
            <td className="num">{hoursLeft(r.endsAtTick, tick)}h</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * Reparations this ruler is paying. `clan` is the losing clan if they are
 * still in it: its gate is shut, and anyone waiting to go is listed.
 */
export function ReparationsOut({
  owed,
  playerId,
  tick,
  clan,
  names,
  canLead,
  path,
}: {
  owed: { to: Clan; reparation: Reparation }[];
  playerId: string;
  tick: number;
  clan?: Clan;
  names?: Record<string, string>;
  canLead?: boolean;
  path: string;
}) {
  if (owed.length === 0) return null;
  const share = Math.round(WAR.TRIBUTE_RATE * 100);
  const waiting = clan?.pendingExits ?? [];
  return (
    <>
      <table className="tbl">
        <thead>
          <tr>
            <th>Paid to</th>
            <th>You pay each turn, at least</th>
            <th>Your clan has paid</th>
            <th className="num">Ends in</th>
          </tr>
        </thead>
        <tbody>
          {owed.map(({ to, reparation: r }) => {
            const held = r.payers[playerId];
            return (
              <tr key={to.id + r.endsAtTick}>
                <td>
                  <b>
                    <Link href={`/clan/${to.id}`}>{to.name}</Link>
                  </b>
                </td>
                <td>{held ? <Goods of={reparationDue(NOTHING, held)} /> : "you are not held to it"}</td>
                <td>
                  <Goods of={r.collected} />
                </td>
                <td className="num">{hoursLeft(r.endsAtTick, tick)}h</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p style={{ fontSize: 13, color: "var(--ink-soft)", marginTop: 6 }}>
        Each turn you pay {share}% of what your realm makes, or of what it made when the war was declared if that
        was more. It comes from your loose goods first, then your vault. Until it ends you cannot go on vacation
        {clan ? `, and nobody may join, leave or be removed from ${clan.name}` : ""}.
      </p>
      {waiting.length > 0 && (
        <ul style={{ fontSize: 14, margin: "6px 0 0", paddingLeft: 18 }}>
          {waiting.map((x) => {
            const mine = x.id === playerId && !x.byId;
            return (
              <li key={x.id}>
                <b>{names?.[x.id] ?? "A member"}</b>{" "}
                {x.byId ? "will be removed" : "will leave"} when the reparations are paid.{" "}
                {(mine || canLead) && (
                  <CmdForm name="clanStay" path={path} inline>
                    <input type="hidden" name="targetId" value={x.id} />
                    <Btn className="btn is-small">{mine ? "Stay after all" : "Call it off"}</Btn>
                  </CmdForm>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

/** The wars this clan has won and lost, newest first. */
export function WarRoll({ history, tick }: { history: WarResult[]; tick: number }) {
  if (history.length === 0) {
    return (
      <p className="panel-lede">
        No war won or lost yet. A war that ends in a truce, or goes quiet, leaves nothing here.
      </p>
    );
  }
  return (
    <table className="tbl">
      <thead>
        <tr>
          <th>Result</th>
          <th>Against</th>
          <th className="num">Killed in your attacks</th>
          <th className="num">Killed in theirs</th>
          <th>Experience</th>
          <th className="num">When</th>
        </tr>
      </thead>
      <tbody>
        {history.map((h) => {
          const days = Math.floor((tick - h.atTick) / TURNS_PER_DAY);
          return (
            <tr key={h.clanId + h.atTick}>
              <td style={{ fontWeight: 700, color: h.won ? "var(--pos)" : "var(--neg)" }}>
                {h.won ? "🏆 Won" : "Lost"}
              </td>
              <td>
                <Link href={`/clan/${h.clanId}`}>{h.clanName}</Link>
              </td>
              <td className="num">{fmt(h.kills)}</td>
              <td className="num">{fmt(h.losses)}</td>
              <td>
                {h.won
                  ? `+${fmt(h.experienceEach)} to each member`
                  : `−${Math.round(WAR.XP_TRANSFER * 100)}% from each member (${fmt(h.experienceTaken)} in all)`}
              </td>
              <td className="num">{days === 0 ? "today" : `${days}d ago`}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
