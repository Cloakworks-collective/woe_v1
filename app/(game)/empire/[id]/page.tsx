import { ladderScores, visibleTo } from "@/lib/server/ladder";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Art } from "@/components/Art";
import { LearnLink } from "@/components/LearnLink";
import { Panel } from "@/components/Panel";
import { PublicBattleTable } from "@/components/PublicBattleTable";
import { WarCouncil } from "@/components/WarCouncil";
import { RACE_NAMES } from "@/lib/constants";
import { level, mayDeliverClanRevenge, publicBattle, regularTroops, settlementTitle, troopTotal, veterancyBonus } from "@/lib/engine";
import { readableReports } from "@/lib/server/clanView";
import { clanStanding } from "@/lib/server/clanWorld";
import { getGame } from "@/lib/server/session";
import { REVENGE_WINDOW_TICKS } from "@/lib/server/world";
import { fmt } from "@/lib/format";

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

  const mine = world.battles
    .filter((b) => b.attackerId === id || b.defenderId === id)
    .map(publicBattle);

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
            <dt>Clan</dt>
            <dd>
              {p.clanId && world.clans[p.clanId] ? (
                <Link href={`/clan/${p.clanId}`}>{world.clans[p.clanId].name}</Link>
              ) : (
                "—"
              )}
              {standing.allied && <b style={{ color: "var(--pos)" }}> · 🤝 your ally</b>}
            </dd>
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
          </dl>
        </div>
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
          <Link href="/battles">→ the World Chronicle</Link>
        </p>
      </Panel>
    </>
  );
}
