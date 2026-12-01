import Link from "next/link";
import { Btn } from "@/components/Btn";
import { CmdForm } from "@/components/CmdForm";
import { ReqTip } from "@/components/CostTip";
import { ALLIANCE, TICKS_PER_HOUR } from "@/lib/constants";
import { allianceEndsAt, bond, type Clan } from "@/lib/engine";
import type { World } from "@/lib/server/store";

/**
 * Who this banner stands WITH — offered, sealed, and ended.
 *
 * It lives on the war page beside the enemies list on purpose: an alliance and a
 * war are the same decision pointed in opposite directions, and both are the
 * Leader's or the Vice's alone.
 *
 * An alliance is a wall, not a promise: members of allied clans cannot strike
 * each other at all, and ending one takes a day to stop binding.
 */
export function ClanAlliances({
  world,
  clan,
  canLead,
  path,
}: {
  world: World;
  clan: Clan;
  /** Leader or Vice only. */
  canLead: boolean;
  path: string;
}) {
  const tick = world.meta.tickNumber;
  const bonds = (clan.friendly ?? [])
    .map((id) => world.clans[id])
    .filter((c): c is Clan => Boolean(c))
    .map((c) => ({ c, state: bond(clan, c, tick) }))
    .filter((b) => b.state !== "none");
  const full = bonds.length >= ALLIANCE.MAX;

  const offersIn = (clan.allianceOffers ?? [])
    .map((o) => world.clans[o.fromClanId])
    .filter((c): c is Clan => Boolean(c));

  // Clans we have already written to, so the form can say so rather than
  // bounce with "your offer already stands".
  const offeredOut = Object.values(world.clans).filter((c) =>
    (c.allianceOffers ?? []).some((o) => o.fromClanId === clan.id),
  );

  const candidates = Object.values(world.clans).filter(
    (c) =>
      c.id !== clan.id &&
      !clan.wars.some((w) => w.clanId === c.id) &&
      !bonds.some((b) => b.c.id === c.id) &&
      !offeredOut.some((o) => o.id === c.id) &&
      (clan.noAllianceUntilTick?.[c.id] ?? 0) <= tick,
  );
  const hours = (untilTick: number) => Math.max(1, Math.ceil((untilTick - tick) / TICKS_PER_HOUR));

  return (
    <div className="ally-panel">
      <p className="ally-note">
        Members of allied clans <b>cannot attack or spy on each other</b>. They see each other&apos;s roster
        as you see your own, can share scout and spy reports, and can send each other aid. A clan may hold{" "}
        <b>{ALLIANCE.MAX}</b> alliances. Only the <b>Leader or the Vice</b> may offer, accept or end one.
      </p>

      {bonds.length > 0 ? (
        <ul className="ally-list">
          {bonds.map(({ c, state }) => (
            <li key={c.id}>
              <span className="ally-name">
                🤝 <Link href={`/clan/${c.id}`}>{c.name}</Link>
              </span>
              <span className="ally-meta">{c.members.length} members</span>
              {state === "ending" ? (
                <span className="ally-meta" style={{ color: "var(--warn)" }}>
                  ending — binds for {hours(allianceEndsAt(clan, c)!)}h more, nothing is shared
                </span>
              ) : (
                canLead && (
                  <CmdForm name="clanAllyEnd" path={path}>
                    <input type="hidden" name="clanId" value={c.id} />
                    <ReqTip
                      heading={`End the alliance with ${c.name}`}
                      body={`Reports and aid stop at once. For ${ALLIANCE.ENDING_HOURS} more hours neither side may strike the other; after that nothing binds you.`}
                      note="Either side's Leader or Vice may end an alliance at any time. It cannot be called back; it would have to be offered and accepted again."
                    >
                      <Btn className="btn btn-no is-small">End alliance</Btn>
                    </ReqTip>
                  </CmdForm>
                )
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="ally-empty">This banner stands alone — no alliances.</p>
      )}

      {offersIn.length > 0 && (
        <div className="ally-block">
          <h4>Offers awaiting your answer</h4>
          <ul className="ally-list">
            {offersIn.map((from) => (
              <li key={from.id}>
                <span className="ally-name">✉ {from.name}</span>
                <span className="ally-meta">{from.members.length} members</span>
                {canLead ? (
                  <>
                    <CmdForm name="clanAllyAccept" path={path}>
                      <input type="hidden" name="clanId" value={from.id} />
                      <ReqTip
                        heading={`Ally with ${from.name}`}
                        body="From this moment your members and theirs cannot strike each other."
                        note={`Refused if either clan already holds ${ALLIANCE.MAX} alliances, or while a revenge is owed between your members and theirs.`}
                        disabledReason={full ? `Your clan already holds ${ALLIANCE.MAX} alliances.` : undefined}
                      >
                        <Btn className={full ? "btn btn-no is-small" : "btn is-small"} disabled={full}>Accept</Btn>
                      </ReqTip>
                    </CmdForm>
                    <CmdForm name="clanAllyDecline" path={path}>
                      <input type="hidden" name="clanId" value={from.id} />
                      <Btn className="btn btn-no is-small">Decline</Btn>
                    </CmdForm>
                  </>
                ) : (
                  <span className="ally-meta">your Leader or Vice must answer this</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {offeredOut.length > 0 && (
        <div className="ally-block">
          <h4>Your standing offers</h4>
          <ul className="ally-list">
            {offeredOut.map((c) => (
              <li key={c.id}>
                <span className="ally-name">✉ {c.name}</span>
                <span className="ally-meta">awaiting their leadership</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {canLead && candidates.length > 0 && (
        <div className="ally-block">
          <h4>Offer an alliance</h4>
          <CmdForm name="clanAllyOffer" path={path}>
            <select name="clanId" aria-label="Clan to offer an alliance" className="calc-select" disabled={full}>
              {candidates.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.members.length})
                </option>
              ))}
            </select>
            <ReqTip
              heading="Offer an alliance"
              body="Their Leader or Vice must accept before it takes effect. If they have already offered YOU, this seals it on the spot."
              note={`Not with a clan you are at war with, nor within ${ALLIANCE.AFTER_WAR_DAYS} days of a war between you, nor while a revenge is owed between your members and theirs.`}
              disabledReason={full ? `Your clan already holds ${ALLIANCE.MAX} alliances. End one first.` : undefined}
            >
              <Btn className={full ? "btn btn-no" : "btn"} disabled={full}>Send offer</Btn>
            </ReqTip>
          </CmdForm>
        </div>
      )}
    </div>
  );
}
