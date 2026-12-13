import { ladderScores, visibleTo } from "@/lib/server/ladder";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Art } from "@/components/Art";
import { BlockLetters } from "@/components/BlockLetters";
import { Btn } from "@/components/Btn";
import { CmdForm } from "@/components/CmdForm";
import { LearnLink } from "@/components/LearnLink";
import { Panel } from "@/components/Panel";
import { PublicBattleTable } from "@/components/PublicBattleTable";
import { WarCouncil } from "@/components/WarCouncil";
import { MESSAGE_MAX_CHARS, RACE_NAMES } from "@/lib/constants";
import { canAdmit, invitedTo, level, mayDeliverClanRevenge, memberCap, publicBattle, regularTroops, settlementTitle, troopTotal, veterancyBonus } from "@/lib/engine";
import { AGENTS_PER_HUMAN_CLAN, agentJoinProblem, agentsIn } from "@/lib/server/agentRules";
import { readableReports } from "@/lib/server/clanView";
import { clanStanding } from "@/lib/server/clanWorld";
import { getGame } from "@/lib/server/session";
import { REVENGE_WINDOW_TICKS } from "@/lib/server/world";
import { fmt } from "@/lib/format";
import { readBattles } from "@/lib/server/store";

export const metadata = { title: "Empire" };

export const dynamic = "force-dynamic";

export default async function EmpireProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { world, player: me } = await getGame();
  const p = world.players[id];
  // A guest's kingdom is unlisted: to anyone but its own ruler it is not there.
  if (!visibleTo(p, me.id)) notFound();

  const tick = world.meta.tickNumber;
  const scores = ladderScores(world);
  const score = scores.get(p.id) ?? 0;
  const rank = [...scores.values()].filter((s) => s > score).length + 1;

  // Whether I may revenge this empire — a personal window, or a clan-bombard
  // window my banner still holds against their clan.
  const personalRevenge = me.recentAttackers.some(
    (a) => a.playerId === p.id && tick - a.tick <= REVENGE_WINDOW_TICKS && !me.revengeUsed.includes(p.id),
  );
  const myClan = me.clanId ? world.clans[me.clanId] : undefined;
  const clanRevenge = !!p.clanId && mayDeliverClanRevenge(myClan, p.clanId, me.id, tick);
  // An alliance or a truce between our banners: the pipeline's own answer.
  const standing = p.id === me.id ? { allied: false } : clanStanding(world, me, p, tick);
  const sharedOnThem = readableReports(world, me).filter((r) => r.record.targetId === p.id).length;
  const revengeOpen = personalRevenge || clanRevenge;

  // An AI ruler under no banner, seen by someone who may invite: say plainly
  // whether an invitation would be taken, so nobody wastes one.
  const recruit = (() => {
    if (!p.isAgent || p.clanId || p.id === me.id || !myClan || !canAdmit(myClan, me.id)) return null;
    if (invitedTo(myClan, p.id)) return { text: "Your clan has invited it. It answers at its next login.", invite: false };
    const problem = agentJoinProblem(world, p, myClan);
    if (problem) {
      return {
        text: p.spokenFor
          ? "Sworn to another banner. It cannot be invited."
          : agentsIn(world, myClan) >= AGENTS_PER_HUMAN_CLAN
            ? `Your clan already holds ${AGENTS_PER_HUMAN_CLAN} AI rulers, the most a clan may.`
            : problem,
        invite: false,
      };
    }
    if (myClan.members.length >= memberCap(myClan)) return { text: "Free to invite, but your Hall is full.", invite: false };
    return { text: "Free to invite. The first clan to invite it gets it.", invite: true };
  })();
  const blocked = me.blockedIds?.includes(p.id) ?? false;

  const mine = (await readBattles(world, { who: id })).map(publicBattle);

  return (
    <>
      <LearnLink href="/guide#battle">Attacking, raiding &amp; revenge</LearnLink>
      <Panel title={`The ${settlementTitle(p)} of ${p.name} — ${RACE_NAMES[p.race]}`}>
        <div style={{ display: "flex", gap: 12 }}>
          <div style={{ border: "1px solid var(--border-light)", background: "var(--panel-alt)", padding: 2, alignSelf: "flex-start" }}>
            <Art path={`races/${p.race}`} size={120} title={RACE_NAMES[p.race]} />
          </div>
          <dl className="kv" style={{ flex: 1 }}>
            <dt>Ranking</dt>
            <dd>#{rank} — {fmt(score)} points</dd>
            {p.isAgent && (
              <>
                <dt>Ruler</dt>
                <dd><span className="ai-badge">AI</span> This empire is played by an AI agent.</dd>
              </>
            )}
            <dt>Clan</dt>
            <dd>
              {p.clanId && world.clans[p.clanId] ? (
                <Link href={`/clan/${p.clanId}`}>{world.clans[p.clanId].name}</Link>
              ) : (
                "—"
              )}
              {standing.allied && <b style={{ color: "var(--pos)" }}> · 🤝 your ally</b>}
            </dd>
            {recruit && (
              <>
                <dt>Recruiting</dt>
                <dd>
                  {recruit.invite ? (
                    <CmdForm name="clanInvite" path={`/empire/${p.id}`}>
                      <input type="hidden" name="targetId" value={p.id} />
                      <span style={{ fontWeight: 400 }}>{recruit.text}</span>
                      <Btn className="btn btn-mini" title={`Invite ${p.name} to ${myClan?.name ?? "your clan"}.`}>
                        Invite
                      </Btn>
                    </CmdForm>
                  ) : (
                    <span style={{ fontWeight: 400 }}>{recruit.text}</span>
                  )}
                </dd>
              </>
            )}
            {sharedOnThem > 0 && (
              <>
                <dt>Clan reports</dt>
                <dd>
                  <Link href={`/clan/reports?on=${p.id}`}>
                    🗂 {sharedOnThem} shared report{sharedOnThem === 1 ? "" : "s"} on this realm
                  </Link>
                </dd>
              </>
            )}
            <dt>Battles</dt>
            <dd>
              <span style={{ color: "var(--pos)", fontWeight: 700 }}>{p.battlesWon} wins</span> ·{" "}
              <span style={{ color: "var(--neg)", fontWeight: 700 }}>{p.battlesLost} losses</span>
            </dd>
            <dt>Standing</dt>
            <dd>
              {p.onVacation ? "🏖 on vacation" : p.shieldUntilTick > tick ? "🛡 shielded" : "at large"}
              {p.id === me.id && " (this is you)"}
            </dd>
            {p.id !== me.id && (
              <>
                <dt>Letters</dt>
                <dd>
                  <BlockLetters targetId={p.id} name={p.name} blocked={blocked} path={`/empire/${p.id}`} />
                </dd>
              </>
            )}
          </dl>
        </div>
        {p.id !== me.id && (
          <div className="empire-letter">
            <Link className="btn empire-letter-btn" href={`/messages?with=${p.id}`}>
              <img src="/art/ui/icons/letter.png" alt="" width={20} height={20} />
              Write to {p.name}
            </Link>
            <span className="empire-letter-note">
              Trade, treaties or threats · {MESSAGE_MAX_CHARS} characters per letter · only the two of you can read it
            </span>
          </div>
        )}
        {p.id !== me.id && (
          <WarCouncil
            target={{ id: p.id, name: p.name }}
            revengeOpen={revengeOpen}
            guild={level(me, "shadow_guild")}
            lodge={level(me, "rangers_lodge")}
            turns={me.turnsAvailable}
            spyTurns={me.spyTurnsAvailable ?? 0}
            yours={{
              regulars: regularTroops(me),
              footmen: troopTotal(me.army.footmen),
              archers: troopTotal(me.army.archers),
              cavalry: troopTotal(me.army.cavalry),
              stamina: me.army.stamina,
              experience: veterancyBonus(me.army.experiencePoints) * 100,
            }}
            last={{
              scoutOp: me.lastScoutOp,
              scoutAgents: me.lastScoutAgents,
              scoutTurns: me.lastScoutTurns,
              spyOp: me.lastSpyOp,
              spyAgents: me.lastSpyAgents,
              spyTurns: me.lastSpyTurns,
            }}
            state={{
              shielded: p.shieldUntilTick > tick,
              onVacation: p.onVacation,
              revengeOpen,
              sameClan: Boolean(me.clanId && p.clanId === me.clanId && p.id !== me.id),
              isSelf: p.id === me.id,
              clanBar: standing.clanBar,
              truceWith: standing.truceWith,
            }}
          />
        )}
      </Panel>

      <Panel title="Recent battles">
        <PublicBattleTable battles={mine.slice(0, 25)} highlightId={p.id} nowTick={tick} />
        <p style={{ fontSize: 13.5, marginTop: 6 }}>
          <Link href="/battles">→ the Herald</Link>
        </p>
      </Panel>
    </>
  );
}
