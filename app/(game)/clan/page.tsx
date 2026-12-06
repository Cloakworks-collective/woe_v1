import { ladderScores } from "@/lib/server/ladder";
import { Btn } from "@/components/Btn";
import Link from "next/link";
import { Art } from "@/components/Art";
import { ClanManage } from "@/components/ClanManage";
import { ClanMembers } from "@/components/ClanMembers";
import { ClanOrders } from "@/components/ClanOrders";
import { ClanPetitions } from "@/components/ClanPetitions";
import { ClanTabs } from "@/components/ClanTabs";
import { CmdForm } from "@/components/CmdForm";
import { ReqTip } from "@/components/CostTip";
import { Flash } from "@/components/Flash";
import { LearnLink } from "@/components/LearnLink";
import { Panel } from "@/components/Panel";
import { ResIcon } from "@/components/ResIcon";
import { ReparationsOut } from "@/components/ClanWarSpoils";
import { ACTION_INFO, ARMY_FLOORS, CHURN, CLAN_FOUNDING_GOLD, TICKS_PER_HOUR, WAR } from "@/lib/constants";
import {
  beaconWatch,
  canAdmit,
  clanRevengeAgainst,
  hallPenaltyFactor,
  hasRequested,
  invitedTo,
  isRefused,
  liveReparations,
  memberCap,
  purseGold,
  reparationsEndAt,
  reparationsPaidBy,
  truceStage,
  wonderDiscount,
} from "@/lib/engine";
import { clanBadges, getClanView, isClanLeadership } from "@/lib/server/clanView";
import { clanScore } from "@/lib/server/world";
import { fmt } from "@/lib/format";

export const metadata = { title: "Clan" };

/** A word for where a truce stands, for the war bar. */
function truceLabel(stage: string): string {
  return stage === "hard" || stage === "soft"
    ? ", at truce"
    : stage === "queued"
      ? ", truce agreed"
      : stage === "offered"
        ? ", truce on offer"
        : "";
}

export const dynamic = "force-dynamic";

export default async function ClanHallPage({
  searchParams,
}: {
  searchParams: Promise<{ err?: string; ok?: string }>;
}) {
  const { err, ok } = await searchParams;
  const { world, p, clan, tick } = await getClanView();

  if (!clan) {
    // No tab strip here on purpose — tabs to pages that don't apply to you are
    // worse than a long page. Bannerless players get the joining flow, whole.
    const invitations = Object.values(world.clans).filter((c) => invitedTo(c, p.id));
    const stillPaying = reparationsPaidBy(world.clans, p.id, tick);
    const joinBlocked = (c: (typeof invitations)[number]) =>
      reparationsEndAt(world.clans, c.id, tick)
        ? "This clan is paying war reparations and takes nobody in until they end."
        : (p.clanJoinableAtTick ?? 0) > tick
        ? `On cooldown — you can join again at turn ${p.clanJoinableAtTick}.`
        : p.clanDepartures >= CHURN.MAX_DEPARTURES_PER_ERA
          ? `Departed ${CHURN.MAX_DEPARTURES_PER_ERA} times — no clan will have you until the era turns.`
          : c.members.length >= memberCap(c)
            ? "This clan is full."
            : undefined;
    // Joining any clan, even for a day, gives up the solo crown for the whole
    // age (spec/overview.md, "Never clanned"). Asked once: after the first
    // banner there is nothing left to give up.
    const crownWarning = (what: string, go: string) =>
      p.everJoinedClan
        ? undefined
        : {
            title: "This gives up the Grand Overlord crown",
            body: (
              <>
                <p className="cdlg-lede">
                  {what} The <b>Grand Overlord</b> crown is only for a ruler who has <b>never</b> marched
                  under a banner this age. Once you join a clan — even for a day, even if you leave — you
                  cannot win it alone until the next age.
                </p>
                <p className="cdlg-note">
                  You can still win the age <b>with your clan</b>: the clan crown, for the #1 clan with{" "}
                  {fmt(ARMY_FLOORS.CLAN)} people across its members and a finished Wonder.
                </p>
              </>
            ),
            confirmLabel: go,
          };

    return (
      <>
        <Flash err={err} ok={ok} />
        <LearnLink href="/guide#clans">How clans work &amp; win together</LearnLink>
        {stillPaying.length > 0 && (
          <Panel title="Reparations you are paying" info={ACTION_INFO.clanReparations} guide="/guide#clans">
            <p className="panel-lede">
              The clan you left lost a war within {WAR.LOSER_LOOKBACK_HOURS} hours of your going. Leaving did not
              outrun it.
            </p>
            <ReparationsOut owed={stillPaying} playerId={p.id} tick={tick} path="/clan" />
          </Panel>
        )}
        <Panel title="No Banner Yet">
          <p style={{ fontSize: 14.5, marginBottom: 8 }}>
            You march alone. A clan pools resources in a shared Storage, shelters every member from part of
            their tax, discounts war for all, and can win the age together. Found your own ({fmt(CLAN_FOUNDING_GOLD)}{" "}
            gold) or petition an existing banner below.
            {p.clanDepartures > 0 &&
              ` You have departed ${p.clanDepartures}/${CHURN.MAX_DEPARTURES_PER_ERA} times this era.`}
            {(p.clanJoinableAtTick ?? 0) > tick &&
              ` Cooldown: joinable again at turn ${p.clanJoinableAtTick}.`}
          </p>
          <CmdForm name="clanCreate" path="/clan">
            <input name="name" placeholder="Clan name…" aria-label="Clan name" maxLength={40} style={{ font: "14.5px Verdana", padding: 3 }} />
            <ReqTip
              heading="Found a clan"
              body="Raise your own banner — a clan you lead. Members pool resources in a shared store and fight your wars together."
              rows={[{ icon: <ResIcon kind="gold" size={16} />, label: "Gold", need: CLAN_FOUNDING_GOLD, have: purseGold(p) }]}
              note="You become its leader, with a Hall that holds 4. Others may petition to join."
              disabledReason={purseGold(p) < CLAN_FOUNDING_GOLD ? `Not enough gold. Founding a clan costs ${fmt(CLAN_FOUNDING_GOLD)}.` : undefined}
            >
              <Btn className="btn" confirm={crownWarning("Founding a clan makes you its leader, and its member.", "Found it — I understand")}>
                Found ({fmt(CLAN_FOUNDING_GOLD)} gold)
              </Btn>
            </ReqTip>
          </CmdForm>
        </Panel>
        {invitations.length > 0 && (
          <Panel title={`✉ Invitations — ${invitations.length} banner${invitations.length > 1 ? "s" : ""} want you`}>
            <p className="panel-lede">
              These clans have asked you to join them. An invitation lets you walk straight in — no petition,
              no waiting on an answer.
            </p>
            <table className="tbl">
              <tbody>
                {invitations.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <b>
                        <Link href={`/clan/${c.id}`}>{c.name}</Link>
                      </b>
                    </td>
                    <td className="num">
                      {c.members.length}/{memberCap(c)}
                    </td>
                    <td>
                      <CmdForm name="clanAcceptInvite" path="/clan">
                        <input type="hidden" name="clanId" value={c.id} />
                        <ReqTip
                          heading={`Accept ${c.name}'s invitation`}
                          body="Take up this banner at once. You share its storage pool and fight its wars."
                          note={`Leaving a clan later forfeits your deposits and starts a ${CHURN.REJOIN_COOLDOWN_HOURS}-hour cooldown.`}
                          disabledReason={joinBlocked(c)}
                        >
                          <Btn className="btn" confirm={crownWarning(`Accepting puts you under ${c.name}'s banner at once.`, "Join them — I understand")}>
                            Accept
                          </Btn>
                        </ReqTip>
                      </CmdForm>
                    </td>
                    <td>
                      <CmdForm name="clanDeclineInvite" path="/clan">
                        <input type="hidden" name="clanId" value={c.id} />
                        <ReqTip heading={`Decline ${c.name}`} body="Turn down this invitation. They may invite you again later.">
                          <Btn className="btn">Decline</Btn>
                        </ReqTip>
                      </CmdForm>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        )}

        <Panel title="Standing Banners">
          {Object.keys(world.clans).length === 0 ? (
            <p style={{ fontSize: 14.5 }}>No banners fly yet — be the first to raise one.</p>
          ) : (
            <>
              <p className="panel-lede">
                You cannot simply walk into a clan — you <b>petition</b>, and its Leader or Vice-Leader answers.
                A refused petition is final: that banner will never take your request again, though its
                leadership may still invite you.
              </p>
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Clan</th>
                    <th className="num">Members</th>
                    <th>War record</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {Object.values(world.clans).map((c) => {
                    const petitioned = hasRequested(c, p.id);
                    const refused = isRefused(c, p.id);
                    return (
                      <tr key={c.id}>
                        <td>
                          <b>
                            <Link href={`/clan/${c.id}`}>{c.name}</Link>
                          </b>
                        </td>
                        <td className="num">
                          {c.members.length}/{memberCap(c)}
                        </td>
                        <td>
                          <span style={{ color: "var(--pos)" }}>{c.warRecord.wins} wins</span>
                          <span style={{ color: "var(--ink-soft)" }}> · </span>
                          <span style={{ color: "var(--neg)" }}>{c.warRecord.losses} losses</span>
                        </td>
                        <td>
                          {refused ? (
                            <span style={{ color: "var(--neg)", fontSize: 13.5 }} title="This banner turned you away — only an invitation can get you in now.">
                              ✕ Turned away
                            </span>
                          ) : petitioned ? (
                            <CmdForm name="clanWithdrawRequest" path="/clan">
                              <input type="hidden" name="clanId" value={c.id} />
                              <ReqTip
                                heading={`Withdraw your petition to ${c.name}`}
                                body="Take back your petition before they answer it."
                                note="Withdrawing is not a refusal — you may petition this banner again."
                              >
                                <Btn className="btn">⏳ Awaiting — withdraw</Btn>
                              </ReqTip>
                            </CmdForm>
                          ) : (
                            <CmdForm name="clanRequestJoin" path="/clan">
                              <input type="hidden" name="clanId" value={c.id} />
                              <ReqTip
                                heading={`Petition ${c.name}`}
                                body="Ask to march under this banner. Their Leader or Vice-Leader must let you in."
                                note="If they refuse, you can never petition this clan again — only an invitation from their leadership could bring you in."
                                disabledReason={joinBlocked(c)}
                              >
                                <Btn className="btn" confirm={crownWarning(`If ${c.name} lets you in, you join at once — you will not be asked again.`, "Petition — I understand")}>
                                  Petition
                                </Btn>
                              </ReqTip>
                            </CmdForm>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </>
          )}
        </Panel>
      </>
    );
  }

  const isLeadership = isClanLeadership(clan, p.id);
  const scores = ladderScores(world);
  const score = clanScore(world, clan, scores);
  const rank = Object.values(world.clans).map((c) => clanScore(world, c, scores)).filter((s) => s > score).length + 1;

  // Reparations: what a won war is paying us, and whether a lost one has shut the gate.
  const reparationsIn = liveReparations(clan, tick);
  const owedUntil = reparationsEndAt(world.clans, clan.id, tick);
  const owedHours = owedUntil ? Math.max(1, Math.ceil((owedUntil - tick) / TICKS_PER_HOUR)) : 0;
  const leaving = (clan.pendingExits ?? []).find((x) => x.id === p.id);

  // Revenges for bombarded works that this ruler may still deliver.
  const revenges = Object.keys(clan.clanRevenges ?? {})
    .map((id) => ({ against: world.clans[id], r: clanRevengeAgainst(clan, id, tick) }))
    .filter((x) => x.against && x.r?.memberSnapshot.includes(p.id));

  return (
    <>
      <Flash err={err} ok={ok} />
      <LearnLink href="/guide#clans">How clans work &amp; win together</LearnLink>
      <ClanTabs badges={await clanBadges(world, clan, p, tick)} />

      {/* ── Banner header ─────────────────────────────────────────────── */}
      <Panel title={`${clan.name}`}>
        <div className="clan-header">
          <span className="clan-crest">
            <Art path="clan/crest" size={96} title={`${clan.name} crest`} />
          </span>
          <div className="clan-header-facts">
            <div className="clan-stat">
              <span className="clan-stat-label">Rank</span>
              <span className="clan-stat-value">#{rank} <small>of {Object.keys(world.clans).length}</small></span>
            </div>
            <div className="clan-stat">
              <span className="clan-stat-label">Banners</span>
              <span className="clan-stat-value">{clan.members.length}<small>/{memberCap(clan)}</small></span>
            </div>
            <div className="clan-stat">
              <span className="clan-stat-label">Tax shelter</span>
              <span className="clan-stat-value">members feel {Math.round(hallPenaltyFactor(clan) * 100)}%</span>
            </div>
            <div className="clan-stat">
              <span className="clan-stat-label">War discount</span>
              <span className="clan-stat-value">−{Math.round(wonderDiscount(clan) * 100)}%</span>
            </div>
            {beaconWatch(clan) > 0 && (
              <div className="clan-stat">
                <span className="clan-stat-label">Shared watch</span>
                <span className="clan-stat-value">+{Math.round(beaconWatch(clan) * 100)}%</span>
              </div>
            )}
            {(clan.trustPoints ?? 0) > 0 && (
              <div className="clan-stat">
                <span className="clan-stat-label">Untrustworthy</span>
                <span className="clan-stat-value" style={{ color: "var(--warn)" }}>⚑ {clan.trustPoints}</span>
              </div>
            )}
            <div className="clan-stat">
              <span className="clan-stat-label">War record</span>
              <span className="clan-stat-value">
                <span style={{ color: "var(--pos)" }}>{clan.warRecord.wins}W</span>
                {" · "}
                <span style={{ color: "var(--neg)" }}>{clan.warRecord.losses}L</span>
              </span>
            </div>
            <div className="clan-stat">
              <span className="clan-stat-label">Clan score</span>
              <span className="clan-stat-value" style={{ color: "var(--coin)" }}>{fmt(score)}</span>
            </div>
          </div>
        </div>

        {clan.wars.length > 0 && (
          <div className="clan-warbar">
            ⚔ AT WAR ·{" "}
            {clan.wars.map((w, i) => {
              const net = w.regularKills - w.regularLosses;
              return (
                <span key={w.clanId}>
                  {i > 0 && " · "}
                  <b>{world.clans[w.clanId]?.name ?? "?"}</b> (lead {net >= 0 ? "+" : "−"}{fmt(Math.abs(net))}/{fmt(WAR.NET_REGULAR_KILLS_TO_WIN)}
                  {truceLabel(truceStage(clan, world.clans[w.clanId], tick))})
                </span>
              );
            })}
            {" · "}
            <Link href="/clan/war">the War Front →</Link>
          </div>
        )}
        {reparationsIn.length > 0 && (
          <div className="clan-warbar clan-warbar-rev">
            🏆 Reparations are flowing into your Storage from{" "}
            <b>{reparationsIn.map((r) => r.fromClanName).join(", ")}</b>. <Link href="/clan/war">See what has come in →</Link>
          </div>
        )}
        {owedHours > 0 && (
          <div className="clan-warbar">
            Your clan lost a war and is paying reparations for {owedHours}h more. Nobody may join, leave or be
            removed until then. <Link href="/clan/war">See what you owe →</Link>
          </div>
        )}
        {revenges.map(({ against, r }) => (
          <div key={against!.id} className="clan-warbar clan-warbar-rev">
            ⚔ Your clan holds <b>{r!.strikes} revenge{r!.strikes === 1 ? "" : "s"}</b> against {against!.name} for
            bombarding your works. Deliver one on any of their members from <Link href={`/clan/${against!.id}`}>their roster</Link>.
          </div>
        ))}
      </Panel>

      {/* ── Orders and requests — every member; AI rulers read them too ─ */}
      <ClanOrders world={world} clan={clan} viewerId={p.id} path="/clan" />

      {/* ── The gate — petitions & invitations (Leader/Vice only) ─────── */}
      {canAdmit(clan, p.id) && (
        <Panel
          title={`The Gate — ${(clan.joinRequests ?? []).length} petition${(clan.joinRequests ?? []).length === 1 ? "" : "s"} awaiting`}
          info="No one walks into a clan. Petitioners wait here for the Leader or Vice-Leader to admit or refuse them — a refusal is permanent. You may also invite any bannerless empire directly."
          guide="/guide#clans"
        >
          <ClanPetitions world={world} clan={clan} path="/clan" />
        </Panel>
      )}

      <Panel title={`Clan Members — ${clan.members.length}/${memberCap(clan)}`}>
        <ClanMembers world={world} clan={clan} viewerId={p.id} />
        {isLeadership && (
          <details className="clan-manage-wrap">
            <summary>⚜ Manage roster {clan.leaderId === p.id ? "(appoint, remove, pass the mantle)" : "(remove members below you)"}</summary>
            <ClanManage world={world} clan={clan} viewerId={p.id} path="/clan" />
          </details>
        )}
        {leaving ? (
          <CmdForm name="clanStay" path="/clan">
            <input type="hidden" name="targetId" value={p.id} />
            <p style={{ fontSize: 14, margin: "8px 0 4px" }}>
              {leaving.byId
                ? `You will be removed from ${clan.name} when its reparations are paid, in about ${owedHours}h.`
                : `You will leave ${clan.name} when its reparations are paid, in about ${owedHours}h.`}
            </p>
            {!leaving.byId && <Btn className="btn">Stay after all</Btn>}
          </CmdForm>
        ) : (
        <CmdForm name="clanLeave" path="/clan">
          <ReqTip
            heading="Leave the clan"
            body={`Abandon ${clan.name}. Everything you gave stays in its Storage, the reports you shared go with you, and you can't join another clan for ${CHURN.REJOIN_COOLDOWN_HOURS} hours.`}
            note={
              owedHours
                ? `${clan.name} is paying war reparations. You will leave when they end, in about ${owedHours} hours, and may change your mind until then.`
                : clan.leaderId === p.id && clan.members.length > 1
                  ? "As Leader you must pass the mantle first (Manage roster → Crown)."
                  : "A departure also counts against your per-era limit."
            }
            disabledReason={clan.leaderId === p.id && clan.members.length > 1 ? "Pass the leadership to another member before leaving." : undefined}
          >
            <Btn className="btn" style={{ background: "linear-gradient(#a8853f,#7c5426)", borderColor: "#4e3113", marginTop: 8 }}>
              Leave (forfeits deposits, 48h cooldown)
            </Btn>
          </ReqTip>
        </CmdForm>
        )}
      </Panel>
    </>
  );
}
