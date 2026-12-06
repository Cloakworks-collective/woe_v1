import Link from "next/link";
import { redirect } from "next/navigation";
import { Btn } from "@/components/Btn";
import { ClanAlliances } from "@/components/ClanAlliances";
import { ClanBombardTargets } from "@/components/ClanBombardTargets";
import { ClanTabs } from "@/components/ClanTabs";
import { ReparationsIn, ReparationsOut, WarRoll } from "@/components/ClanWarSpoils";
import { CmdForm } from "@/components/CmdForm";
import { ReqTip } from "@/components/CostTip";
import { Flash } from "@/components/Flash";
import { LearnLink } from "@/components/LearnLink";
import { Panel } from "@/components/Panel";
import { ACTION_INFO, ACTION_TURNS, ALLIANCE, BUILDING_INTEGRITY_FLOOR, LOOT, REVENGE_WINDOW_HOURS, TICKS_PER_HOUR, TRUCE, TRUST, WAR } from "@/lib/constants";
import {
  clanRevengeAgainst,
  liveReparations,
  reparationsOwedBy,
  reparationsPaidBy,
  swornPeace,
  truceBetween,
  truceStage,
  truceStageEndsAt,
  warHotAtTick,
  warIsHot,
  type Clan,
} from "@/lib/engine";
import { fmt } from "@/lib/format";
import { canDeclareWar, clanBadges, getClanView } from "@/lib/server/clanView";
import { revengesOwed } from "@/lib/server/clanWorld";

export const metadata = { title: "Clan war" };

export const dynamic = "force-dynamic";

// Everything between this banner and the others lives here: who we stand
// with, who we fight, the truces between, and the enemy works we may break.
// War, truce and alliance are the Leader's and the Vice's; bombarding is any
// member's.
export default async function ClanWarPage({
  searchParams,
}: {
  searchParams: Promise<{ err?: string; ok?: string }>;
}) {
  const { err, ok } = await searchParams;
  const { world, p, clan, tick } = await getClanView();
  if (!clan) redirect("/clan");

  const canLead = canDeclareWar(clan, p.id);
  const enemyClans = clan.wars
    .map((w) => world.clans[w.clanId])
    .filter((c): c is Clan => Boolean(c));
  const hoursTo = (untilTick: number) => Math.max(1, Math.ceil((untilTick - tick) / TICKS_PER_HOUR));

  // Banners we could declare on today, and why not the others.
  const declarable = Object.values(world.clans).filter(
    (c) =>
      c.id !== clan.id &&
      !clan.wars.some((w) => w.clanId === c.id) &&
      !swornPeace(clan, c, tick) &&
      Math.max(clan.noWarUntilTick[c.id] ?? 0, c.noWarUntilTick[clan.id] ?? 0) <= tick,
  );
  const resting = Object.values(world.clans).filter(
    (c) => c.id !== clan.id && Math.max(clan.noWarUntilTick[c.id] ?? 0, c.noWarUntilTick[clan.id] ?? 0) > tick,
  );

  // What a won war is paying us, and what a lost one is costing this ruler.
  const reparationsIn = liveReparations(clan, tick);
  const reparationsOut = reparationsPaidBy(world.clans, p.id, tick);
  const clanOwes = reparationsOwedBy(world.clans, clan.id, tick).length > 0;
  const names = Object.fromEntries(clan.members.map((id) => [id, world.players[id]?.name ?? "?"]));

  // Revenges this ruler may deliver for the clan, by the banner they are owed on.
  const revenges = Object.keys(clan.clanRevenges ?? {})
    .map((id) => ({ against: world.clans[id], r: clanRevengeAgainst(clan, id, tick) }))
    .filter((x) => x.against && x.r?.memberSnapshot.includes(p.id));

  return (
    <>
      <Flash err={err} ok={ok} />
      <LearnLink href="/guide#clans">How clans work &amp; win together</LearnLink>
      <ClanTabs badges={await clanBadges(world, clan, p, tick)} />

      {(clan.trustPoints ?? 0) > 0 && (
        <Panel title={`⚑ Marked untrustworthy — ${clan.trustPoints} broken truce${clan.trustPoints === 1 ? "" : "s"}`}>
          <p className="panel-lede">
            Every mark is {Math.round(TRUST.TAX_PER_POINT * 100)}% more lost on aid sent to your members from
            outside the clan, up to {Math.round(TRUST.TAX_CAP * 100)}% together with their own. The marks stay
            until the era ends.
          </p>
        </Panel>
      )}

      {reparationsIn.length > 0 && (
        <Panel title="🏆 Reparations owed to your clan" info={ACTION_INFO.clanReparations} guide="/guide#clans">
          <ReparationsIn reparations={reparationsIn} tick={tick} />
        </Panel>
      )}
      {(reparationsOut.length > 0 || clanOwes) && (
        <Panel title="Reparations you are paying" info={ACTION_INFO.clanReparations} guide="/guide#clans">
          <ReparationsOut
            owed={reparationsOut}
            playerId={p.id}
            tick={tick}
            clan={clanOwes ? clan : undefined}
            names={names}
            canLead={canLead}
            path="/clan/war"
          />
          {reparationsOut.length === 0 && (
            <p className="panel-lede">
              {clan.name} is paying reparations for a war lost before you joined. You pay nothing, but nobody may
              join, leave or be removed until they end.
            </p>
          )}
        </Panel>
      )}

      {/* ── Who we stand WITH ─────────────────────────────────────────── */}
      <Panel title="Alliances — who we stand with" info={ACTION_INFO.clanAlliance} guide="/guide#clans">
        <ClanAlliances world={world} clan={clan} canLead={canLead} path="/clan/war" />
      </Panel>

      {/* ── Standing wars, and the truces within them ─────────────────── */}
      {enemyClans.length > 0 ? (
        <Panel
          title={`At war — ${enemyClans.length} banner${enemyClans.length === 1 ? "" : "s"}`}
          info={ACTION_INFO.clanTruce}
          guide="/guide#clans"
        >
          <table className="tbl">
            <thead>
              <tr>
                <th>Enemy</th>
                <th className="num">Killed in your attacks</th>
                <th className="num">Killed in theirs</th>
                <th className="num">Lead</th>
                <th>How it stands</th>
                <th>Truce</th>
              </tr>
            </thead>
            <tbody>
              {enemyClans.map((enemy) => {
                const w = clan.wars.find((x) => x.clanId === enemy.id)!;
                const net = w.regularKills - w.regularLosses;
                const stage = truceStage(clan, enemy, tick);
                const truce = truceBetween(clan, enemy);
                const ends = truceStageEndsAt(clan, enemy, tick);
                const barred = (w.truceBarredUntilTick ?? 0) > tick;
                // Each side's grace is its own: are blows landing hard yet?
                const weHitHard = warIsHot(clan, enemy, tick);
                const theyHitHard = warIsHot(enemy, clan, tick);
                const theirGrace = warHotAtTick(clan, enemy);
                const ourGrace = warHotAtTick(enemy, clan);
                return (
                  <tr key={enemy.id}>
                    <td>
                      <b>
                        <Link href={`/clan/${enemy.id}`}>{enemy.name}</Link>
                      </b>
                    </td>
                    <td className="num">{fmt(w.regularKills)}</td>
                    <td className="num">{fmt(w.regularLosses)}</td>
                    <td className="num" style={{ color: net >= 0 ? "var(--pos)" : "var(--neg)", fontWeight: 700 }}>
                      {net >= 0 ? "+" : "−"}
                      {fmt(Math.abs(net))}
                      <small style={{ color: "var(--ink-soft)", fontWeight: 400 }}> /{fmt(WAR.NET_REGULAR_KILLS_TO_WIN)}</small>
                    </td>
                    <td style={{ fontSize: 13.5 }}>
                      {stage === "hard" ? (
                        <b style={{ color: "var(--pos)" }}>Truce: no blow can land for {hoursTo(ends!)}h more.</b>
                      ) : stage === "soft" ? (
                        <b style={{ color: "var(--pos)" }}>
                          Truce: peace in {hoursTo(ends!)}h if nobody strikes. One blow ends it.
                        </b>
                      ) : stage === "queued" ? (
                        <b style={{ color: "var(--warn)" }}>
                          Truce agreed, waiting on the last revenges ({hoursTo(ends!)}h before it lapses). No new
                          fight may start.
                        </b>
                      ) : (
                        <>
                          Your blows land{" "}
                          {weHitHard ? <b>at war rates</b> : <>soft for {hoursTo(theirGrace ?? tick)}h more</>}; theirs
                          land {theyHitHard ? <b>at war rates</b> : <>soft for {hoursTo(ourGrace ?? tick)}h more</>}.
                          {w.graceForfeitClanId && (
                            <>
                              {" "}
                              <b>{w.graceForfeitClanId === clan.id ? "Your clan" : enemy.name}</b> broke a truce and has
                              no grace.
                            </>
                          )}
                        </>
                      )}
                    </td>
                    <td>
                      {!canLead ? (
                        <span style={{ color: "var(--ink-soft)", fontSize: 13 }}>
                          {stage === "offered" ? "a truce is on offer" : "Leader or Vice"}
                        </span>
                      ) : stage === "offered" && truce!.byClanId === enemy.id ? (
                        <span style={{ display: "inline-flex", gap: 6 }}>
                          <CmdForm name="clanTruceAccept" path="/clan/war">
                            <input type="hidden" name="clanId" value={enemy.id} />
                            <ReqTip
                              heading={`Accept ${enemy.name}'s truce`}
                              body={ACTION_INFO.clanTruce}
                              note={
                                revengesOwed(world, clan, enemy, tick)
                                  ? "Revenges are still owed between your members and theirs, so it will wait in the queue until they are spent."
                                  : "No revenge is owed between you, so it begins at once."
                              }
                            >
                              <Btn className="btn is-small">Accept truce</Btn>
                            </ReqTip>
                          </CmdForm>
                          <CmdForm name="clanTruceDecline" path="/clan/war">
                            <input type="hidden" name="clanId" value={enemy.id} />
                            <Btn className="btn btn-no is-small">Refuse</Btn>
                          </CmdForm>
                        </span>
                      ) : stage === "offered" ? (
                        <CmdForm name="clanTruceDecline" path="/clan/war">
                          <input type="hidden" name="clanId" value={enemy.id} />
                          <Btn className="btn btn-no is-small">Take back your offer</Btn>
                        </CmdForm>
                      ) : stage === "none" ? (
                        <CmdForm name="clanTruceOffer" path="/clan/war">
                          <input type="hidden" name="clanId" value={enemy.id} />
                          <ReqTip
                            heading={`Offer ${enemy.name} a truce`}
                            body={ACTION_INFO.clanTruce}
                            disabledReason={
                              barred
                                ? `A truce was broken in this war. No new one for another ${hoursTo(w.truceBarredUntilTick!)}h.`
                                : undefined
                            }
                          >
                            <Btn className={barred ? "btn btn-no is-small" : "btn is-small"} disabled={barred}>
                              Offer truce
                            </Btn>
                          </ReqTip>
                        </CmdForm>
                      ) : (
                        <span style={{ color: "var(--ink-soft)", fontSize: 13 }}>agreed</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p style={{ fontSize: 13, color: "var(--ink-soft)", marginTop: 6 }}>
            Only regulars killed in an attack are counted, for the clan that attacked. The first clan{" "}
            {fmt(WAR.NET_REGULAR_KILLS_TO_WIN)} ahead wins. A truce that holds for {TRUCE.TOTAL_HOURS} hours, or{" "}
            {WAR.STALE_HOURS} hours with no blow, ends the war with no winner.
          </p>
        </Panel>
      ) : (
        <Panel title="No wars">
          <p style={{ fontSize: 14.5 }}>
            {clan.name} fights no one. In a clan war both sides deal +{Math.round(WAR.DAMAGE_BONUS * 100)}% damage and raids take {Math.round(LOOT.WAR_SHARE * 100)}% of what is left
            outside the storehouses. The first clan to kill {fmt(WAR.NET_REGULAR_KILLS_TO_WIN)} more regulars in its
            attacks than the other wins: the losers give up {Math.round(WAR.XP_TRANSFER * 100)}% of their experience
            and pay reparations for {WAR.TRIBUTE_HOURS} hours.
          </p>
        </Panel>
      )}

      {revenges.length > 0 && (
        <Panel title="Revenges owed to your clan">
          {revenges.map(({ against, r }) => (
            <p key={against!.id} style={{ fontSize: 14.5 }}>
              ⚔ Your clan holds <b>{r!.strikes} revenge{r!.strikes === 1 ? "" : "s"}</b> against{" "}
              <Link href={`/clan/${against!.id}`}>{against!.name}</Link> for bombarding your works, for{" "}
              {hoursTo(r!.expiresAtTick)}h more of the {REVENGE_WINDOW_HOURS}. Any of you who were members when the
              stones fell may deliver one, on any of their members: open their empire and choose Revenge.
            </p>
          ))}
        </Panel>
      )}

      {/* ── War Front — bombard enemy works ───────────────────────────── */}
      {enemyClans.length > 0 && (
        <Panel title="War Front — break the enemy's works" info={ACTION_INFO.clanBombard} guide="/guide#clans">
          <p className="panel-lede">
            Any member may fire, once the enemy&apos;s Beacon grace is spent. A bombardment costs {ACTION_TURNS.CLAN_BOMBARD_COST} action turns
            and crewed trebuchets, and cracks the work toward its {Math.round(BUILDING_INTEGRITY_FLOOR * 100)}% floor.
          </p>
          <ClanBombardTargets mine={clan} enemies={enemyClans} tick={tick} turnsAvailable={p.turnsAvailable} path="/clan/war" />
        </Panel>
      )}

      <Panel title="Wars won and lost" info={ACTION_INFO.clanWarWon} guide="/guide#clans">
        <WarRoll history={clan.warHistory ?? []} tick={tick} />
      </Panel>

      {/* ── Declare war ───────────────────────────────────────────────── */}
      <Panel
        title="Declare war"
        info={`The Leader or the Vice may open a war on any banner but an ally, as many wars as they like. For a while after it is declared blows still land at peacetime rates: each side's Beacon decides how long for its own members. After a war ends, the two clans cannot declare on each other for ${WAR.NO_REDECLARE_HOURS} hours or ally for ${ALLIANCE.AFTER_WAR_DAYS} days.`}
        guide="/guide#clans"
      >
        {!canLead ? (
          <p className="panel-lede">
            Only the <b>Leader</b> and <b>Vice-Leader</b> may open a war. Speak to them in the{" "}
            <Link href="/clan/chat">hall</Link> if you think a banner needs answering.
          </p>
        ) : declarable.length === 0 ? (
          <p className="panel-lede">There is no banner you may declare war on right now.</p>
        ) : (
          <CmdForm name="clanDeclareWar" path="/clan/war">
            <select name="clanId" aria-label="Clan to declare war on" style={{ font: "14.5px Verdana", padding: 3 }}>
              {declarable.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.members.length} members, {c.warRecord.wins}W/{c.warRecord.losses}L)
                </option>
              ))}
            </select>
            <ReqTip
              heading="Declare war"
              body={`Open a clan war on the chosen banner. Once each side's Beacon grace is spent, blows land +${Math.round(WAR.DAMAGE_BONUS * 100)}% harder and raids take ${Math.round(LOOT.WAR_SHARE * 100)}% of what is left outside the storehouses. ${ACTION_INFO.clanWarWon}`}
              note="Leader and Vice only. It ends by victory, by a truce that holds, or by going quiet."
            >
              <Btn className="btn" style={{ background: "linear-gradient(var(--warn),var(--warn))", borderColor: "#511207" }}>
                Declare War
              </Btn>
            </ReqTip>
          </CmdForm>
        )}
        {resting.length > 0 && (
          <p style={{ fontSize: 13, color: "var(--ink-soft)", marginTop: 6 }}>
            Peace was made too lately with{" "}
            {resting
              .map((c) => `${c.name} (${hoursTo(Math.max(clan.noWarUntilTick[c.id] ?? 0, c.noWarUntilTick[clan.id] ?? 0))}h)`)
              .join(", ")}
            .
          </p>
        )}
      </Panel>
    </>
  );
}
