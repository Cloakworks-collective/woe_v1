// The clan roster table (spec/clans.md) — Name / Race / Troops / Population /
// Rank, with Online rows highlighted and ✗ marking recently-attacked members.
// Exact troop counts are clan business: members of this clan see numbers,
// everyone else sees the same qualitative label as the public ladder.
//
// PRESENCE IS CLAN BUSINESS TOO. The Seen column, the Online chip and the
// row highlight are shown to members and to ALLIED clans, and to nobody else.
// Knowing exactly when a banner goes quiet is raiding intelligence: it tells an
// outsider which four hours to attack in. Members and allies need it to
// coordinate; nobody else is entitled to it.
//
// Rulers can also AID one another here. Inside a clan, aid is written to the
// same book Storage uses and capped both ways (see giftToMember). To a member
// of an allied clan it is dearer and bounded by a daily and an era limit (see
// giftToAlly). Leadership can silence a member in the hall without stopping
// them reading it.

import { ladderScores, listedPlayers } from "@/lib/server/ladder";
import Link from "next/link";
import { Art } from "@/components/Art";
import { Btn } from "@/components/Btn";
import { CmdForm } from "@/components/CmdForm";
import { ReqTip } from "@/components/CostTip";
import { AID_SCORE_BAND, CLAN_MUTE_DAYS, CLAN_TAX, RACE_NAMES, TRUST, WITHDRAW_MULTIPLE, trustTax } from "@/lib/constants";
import {
  areAllied,
  eraDay,
  giftTax,
  isLeadership,
  military,
  outsideDailyLimit,
  outsideEraLimit,
  outsideGiftTax,
  outsideSendableNow,
  withinAidBand,
  totalPopulation,
  troopStrengthLabel,
  type Clan,
} from "@/lib/engine";
import type { World } from "@/lib/server/store";
import { REVENGE_WINDOW_TICKS, isOnline } from "@/lib/server/world";
import { fmt } from "@/lib/format";

/** "3m ago" · "5h ago" · "2d ago" · "unknown" — for a clanmate's last sighting. */
function lastSeenLabel(lastSeenAtMs: number | undefined, now: number): string {
  if (!lastSeenAtMs) return "not yet seen";
  const s = Math.floor((now - lastSeenAtMs) / 1000);
  if (s < 60) return "moments ago";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

export function ClanMembers({
  world,
  clan,
  viewerId,
  path = "/clan",
}: {
  world: World;
  clan: Clan;
  viewerId: string;
  /** Where the aid/silence forms return to. */
  path?: string;
}) {
  const tick = world.meta.tickNumber;
  const member = clan.members.includes(viewerId);
  // The viewer's own empire, for the ±30% aid band.
  const viewer = world.players[viewerId];
  const ally = !member && areAllied(viewer?.clanId ? world.clans[viewer.clanId] : undefined, clan, tick);
  // Members and allies see presence and may send aid; nobody else does.
  const insider = member || ally;
  const day = eraDay(tick, world.meta.eraStartedAtTick);
  const pct = (n: number) => `${Math.round(n * 100)}%`;
  const ranks = new Map(
    listedPlayers(world)
      .map((p) => ({ id: p.id, score: (ladderScores(world).get(p.id) ?? 0) }))
      .sort((a, b) => b.score - a.score)
      .map((e, i) => [e.id, i + 1]),
  );
  const members = clan.members
    .map((id) => world.players[id])
    .filter((m) => !!m)
    .sort((a, b) => (ranks.get(a.id) ?? 0) - (ranks.get(b.id) ?? 0));

  const role = (id: string) =>
    clan.leaderId === id
      ? "👑 Leader"
      : clan.viceLeaderId === id
        ? "Vice"
        : clan.officerIds.includes(id)
          ? "Officer"
          : "";

  const now = Date.now();
  /** What one member may hand another. Food included — a starving ally is the
   *  commonest reason to need help at all. */
  const GIFTABLE = ["gold", "food", "wood", "stone", "ore"] as const;
  const mutedUntil = (id: string) => clan.chatMutedUntilTick?.[id] ?? 0;
  const canMute = member && isLeadership(clan, viewerId);

  return (
    <>
      {insider && (
        <p style={{ fontSize: 13.5, color: "var(--ink-soft)", margin: "2px 0 6px" }}>
          <span className="online-chip"><span className="online-dot" /> Online now</span>
          {" · otherwise the last time each banner was seen"}
          {" · "}
          <b style={{ color: "var(--warn)" }}>✗</b> recently attacked
          <br />
          <i>
            {member
              ? "Shared with your clan and its allies. Nobody else can see when your banners sleep."
              : "You see this because your clans are allied."}
          </i>
        </p>
      )}
      <table className="tbl">
        <thead>
          <tr>
            <th>Name</th>
            <th>Race</th>
            <th className="num">Troops</th>
            <th className="num">Population</th>
            <th className="num">Rank</th>
            {insider && <th>Seen</th>}
            {insider && <th>Aid</th>}
          </tr>
        </thead>
        <tbody>
          {members.map((m) => {
            const attacked =
              insider && m.recentAttackers.some((r) => tick - r.tick <= REVENGE_WINDOW_TICKS);
            // Gated with the column: the row highlight is the same fact in CSS,
            // and leaving it on would hand an outsider the answer anyway.
            const online = insider && isOnline(m, now);
            return (
              <tr key={m.id} className={online ? "row-online" : undefined}>
                <td>
                  <span className="race-cell">
                    <span className="race-avatar">
                      <Art path={`races/${m.race}`} size={28} title={RACE_NAMES[m.race]} />
                    </span>
                    <span>
                      {attacked && <b style={{ color: "var(--warn)" }} title="Recently attacked">✗ </b>}
                      <Link href={`/empire/${m.id}`}>{m.name}</Link>
                      {m.isAgent && <span className="ai-badge" title="An AI ruler">AI</span>}
                      {m.id === viewerId && " (you)"}
                      {m.onVacation && " 🏳"}
                      {insider && (m.trustPoints ?? 0) > 0 && (
                        <b
                          style={{ color: "var(--warn)" }}
                          title={`${m.trustPoints} untrustworthy marks for breaking truces: ${pct(trustTax(m.trustPoints ?? 0))} more is lost on anything sent to them`}
                        >
                          {" "}⚑{m.trustPoints}
                        </b>
                      )}
                      {role(m.id) && <i> ({role(m.id)})</i>}
                    </span>
                  </span>
                </td>
                <td>{RACE_NAMES[m.race]}</td>
                <td className="num">{member ? fmt(military(m)) : troopStrengthLabel(m)}</td>
                <td className="num">{fmt(totalPopulation(m))}</td>
                <td className="num">{ranks.get(m.id)}</td>
                {insider && (
                  <td>
                    {online ? (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontWeight: 700 }}>
                        <span className="online-dot" /> Online
                      </span>
                    ) : (
                      <span className="last-seen">{lastSeenLabel(m.lastSeenAtMs, now)}</span>
                    )}
                  </td>
                )}
                {insider && (
                  <td>
                    {m.id === viewerId ? (
                      <span style={{ color: "var(--ink-soft)", fontSize: 12.5 }}>—</span>
                    ) : (
                      <details className="aid">
                        <summary className="btn act-ghost aid-btn">🤝 Help</summary>
                        <div className="aid-menu">
                          <div className="aid-title">Send aid to {m.name}</div>
                          {viewer && !withinAidBand(viewer, m) && (
                            <div className="aid-barred">
                              Out of reach — aid only flows between empires within{" "}
                              <b>{Math.round(AID_SCORE_BAND * 100)}%</b> of each other&apos;s ranking
                              score, so a small account cannot bankroll a large one (or the reverse).
                            </div>
                          )}
                          <CmdForm name="clanGift" path={path}>
                            <input type="hidden" name="toId" value={m.id} />
                            <div className="aid-row">
                              <select name="what" aria-label="What to send" className="aid-select">
                                {GIFTABLE.map((r) => (
                                  <option key={r} value={r}>
                                    {r}
                                  </option>
                                ))}
                              </select>
                              <input
                                name="amount"
                                placeholder="amount"
                                aria-label={`Amount to send ${m.name}`}
                                inputMode="numeric"
                                className="aid-input"
                              />
                            </div>
                            <ReqTip
                              heading={`Send aid to ${m.name}`}
                              body={
                                member
                                  ? `Straight from your stores to theirs. It does not touch Clan Storage, but it is written to the same book and capped both ways: you may send ${WITHDRAW_MULTIPLE}× what you have taken from the clan, and they may be given ${WITHDRAW_MULTIPLE}× what they have put in. Both empires must be within ${pct(AID_SCORE_BAND)} of each other's ranking score.`
                                  : `Aid to an ally. Today you may send ${fmt(outsideSendableNow(viewer!, "wood", day))} more of each resource and ${fmt(outsideSendableNow(viewer!, "gold", day))} more gold outside your clan (the day's limit is ${fmt(outsideDailyLimit("wood", day))} and ${fmt(outsideDailyLimit("gold", day))}, and grows each day of the era). Nobody may be sent more than ${fmt(outsideEraLimit("wood"))} of a resource or ${fmt(outsideEraLimit("gold"))} gold from outside their clan in an era. Both empires must be within ${pct(AID_SCORE_BAND)} of each other's ranking score.`
                              }
                              note={
                                member
                                  ? `Only LOOSE goods can be sent. ${pct(giftTax(clan) + trustTax(m.trustPoints ?? 0))} is lost on the way${(m.trustPoints ?? 0) > 0 ? `, ${pct(trustTax(m.trustPoints ?? 0))} of it for their broken truces` : ""}. A Clan Wonder lowers the loss.`
                                  : `Only LOOSE goods can be sent. ${pct(outsideGiftTax(m, clan))} is lost on the way: ${pct(CLAN_TAX.OUTSIDE_GIFT)} of everything that crosses between clans, plus ${pct(TRUST.TAX_PER_POINT)} for every untrustworthy mark they or their clan carry. Both limits count what you send, not what arrives.`
                              }
                            >
                              <Btn className="btn aid-go">Send</Btn>
                            </ReqTip>
                          </CmdForm>

                          {canMute && !role(m.id) && (
                            <div className="aid-mute">
                              <div className="aid-mute-head">Hall silence</div>
                              {mutedUntil(m.id) > tick ? (
                                <CmdForm name="clanMute" path={path}>
                                  <input type="hidden" name="playerId" value={m.id} />
                                  <input type="hidden" name="days" value="0" />
                                  <Btn className="btn act-ghost">Lift silence</Btn>
                                </CmdForm>
                              ) : (
                                <div className="aid-row">
                                  {CLAN_MUTE_DAYS.map((d) => (
                                    <CmdForm key={d} name="clanMute" path={path}>
                                      <input type="hidden" name="playerId" value={m.id} />
                                      <input type="hidden" name="days" value={String(d)} />
                                      <ReqTip
                                        heading={`Silence ${m.name} for ${d} day${d === 1 ? "" : "s"}`}
                                        body="They can still READ the hall — a member who cannot follow the war they are fighting in is no use to anyone. They simply cannot add to it."
                                      >
                                        <Btn className="btn act-ghost">{d}d</Btn>
                                      </ReqTip>
                                    </CmdForm>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </details>
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}
