import Link from "next/link";
import { ClanBombardTargets } from "@/components/ClanBombardTargets";
import { Flash } from "@/components/Flash";
import { LearnLink } from "@/components/LearnLink";
import { Pager } from "@/components/Pager";
import { Panel } from "@/components/Panel";
import { ACTION_INFO, ACTION_TURNS, ARMY_FLOORS, BUILDING_INTEGRITY_FLOOR, CLAN_FOUNDING_GOLD, HOLD_CLOCKS, WONDER_CLOCK_MIN_HEALTH, WONDER_MAX_LEVEL } from "@/lib/constants";
import { areAllied, memberCap, regularTroops, wonderHoldsClock } from "@/lib/engine";
import { paginate } from "@/lib/paginate";
import { getGame } from "@/lib/server/session";
import { MS_PER_HOUR, clanHold, clanScore } from "@/lib/server/world";
import { fmt } from "@/lib/format";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 30;

export default async function ClanRanksPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; err?: string; ok?: string }>;
}) {
  const { page, err, ok } = await searchParams;
  const { world, player: me } = await getGame();
  const myClan = me.clanId ? world.clans[me.clanId] : undefined;
  const warClanIds = new Set(myClan?.wars.map((w) => w.clanId) ?? []);
  const enemyClans = (myClan?.wars ?? [])
    .map((w) => world.clans[w.clanId])
    .filter((c): c is NonNullable<typeof c> => Boolean(c));

  const clans = Object.values(world.clans)
    .map((c) => ({
      c,
      score: clanScore(world, c),
      // Regulars, not population: the clan victory clock keys off the army now
      // (ARMY_FLOORS.CLAN), so the ladder shows the number that actually gates it.
      regulars: c.members.reduce(
        (sum, id) => sum + (world.players[id] ? regularTroops(world.players[id]) : 0),
        0,
      ),
    }))
    .sort((a, b) => b.score - a.score);

  const paged = paginate(clans, page, PAGE_SIZE);
  const top = clans[0];
  const ch = clanHold(world);
  const cum = top && top.c.id === ch.holderId ? ch.cumMs : top ? (world.meta.clanClocksMs?.[top.c.id] ?? 0) : 0;
  const streak = top && top.c.id === ch.holderId ? ch.streakMs : 0;

  return (
    <>
      <Flash err={err} ok={ok} />
      <LearnLink href="/guide#clans">How clans work &amp; win together</LearnLink>
      <nav className="rank-tabs" aria-label="Rankings">
        <Link href="/rankings">Empire Ranks</Link>
        <Link href="/rankings/clans" aria-current="page">Clan Ranks</Link>
      </nav>

      {enemyClans.length > 0 && (
        <Panel title="War Front — bombard your rivals" info={ACTION_INFO.clanBombard} guide="/guide#clans">
          <p className="panel-lede">
            You are at war. Once an enemy&apos;s Beacon grace is spent, wheel your crewed trebuchets against
            their works: {ACTION_TURNS.CLAN_BOMBARD_COST} action turns a bombardment, cracking the work toward its {Math.round(BUILDING_INTEGRITY_FLOOR * 100)}% floor.
          </p>
          <ClanBombardTargets mine={myClan!} enemies={enemyClans} tick={world.meta.tickNumber} turnsAvailable={me.turnsAvailable} path="/rankings/clans" />
        </Panel>
      )}

      <Panel title="Clan Ranks — the banners of the age">
        {clans.length === 0 ? (
          <p style={{ fontSize: 14.5 }}>
            No banners fly yet. <Link href="/clan">Found the first clan</Link> ({fmt(CLAN_FOUNDING_GOLD)} gold).
          </p>
        ) : (
          <>
            <table className="tbl">
              <thead>
                <tr>
                  <th className="num">Rank</th>
                  <th>Clan</th>
                  <th className="num">Members</th>
                  <th className="num">Regulars</th>
                  <th>War record</th>
                  <th className="num">Score</th>
                </tr>
              </thead>
              <tbody>
                {paged.shown.map(({ c, score, regulars }, i) => {
                  const rank = paged.start + i + 1;
                  return (
                    <tr key={c.id} style={me.clanId === c.id ? { fontWeight: 700 } : undefined}>
                      <td className="num">
                        {rank === 1 ? (
                          <span style={{ color: "var(--coin)", fontWeight: 700 }}>👑 1</span>
                        ) : rank <= 3 ? (
                          <span style={{ color: "var(--coin)" }}>{rank}</span>
                        ) : (
                          rank
                        )}
                      </td>
                      <td>
                        <Link href={`/clan/${c.id}`}>{c.name}</Link>
                        {me.clanId === c.id && <span style={{ color: "var(--pos)" }}> (yours)</span>}
                        {warClanIds.has(c.id) ? (
                          <span style={{ color: "var(--warn)", fontWeight: 700 }}> 🎯 your enemy</span>
                        ) : areAllied(myClan, c, world.meta.tickNumber) ? (
                          <span style={{ color: "var(--pos)", fontWeight: 700 }}> 🤝 your ally</span>
                        ) : (
                          c.wars.length > 0 && <span style={{ color: "var(--warn)" }}> ⚔ at war</span>
                        )}
                      </td>
                      <td className="num">
                        {c.members.length}/{memberCap(c)}
                      </td>
                      <td className="num">{fmt(regulars)}</td>
                      <td>
                        <span style={{ color: "var(--pos)" }}>{c.warRecord.wins} wins</span>
                        <span style={{ color: "var(--ink-soft)" }}> · </span>
                        <span style={{ color: "var(--neg)" }}>{c.warRecord.losses} losses</span>
                      </td>
                      <td className="num" style={{ color: "var(--coin)", fontWeight: 700 }}>{fmt(score)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <Pager page={paged} href={(n) => `/rankings/clans?page=${n}`} noun="clans" />
            {top && (
              <p style={{ fontSize: 13.5, color: "var(--ink-soft)", marginTop: 6 }}>
                👑 {top.c.name} leads the clans — {(cum / MS_PER_HOUR).toFixed(1)}h of the{" "}
                {HOLD_CLOCKS.CUMULATIVE_HOURS}h cumulative, {(streak / MS_PER_HOUR).toFixed(1)}h
                of the {HOLD_CLOCKS.STREAK_HOURS}h streak
                {top.regulars < ARMY_FLOORS.CLAN
                  ? ` (below the ${fmt(ARMY_FLOORS.CLAN)} regular floor — clocks frozen)`
                  : (top.c.buildings.wonderLevel ?? 0) < WONDER_MAX_LEVEL
                    ? ` (Wonder ${top.c.buildings.wonderLevel ?? 0}/${WONDER_MAX_LEVEL} — clocks frozen until it is finished)`
                    : !wonderHoldsClock(top.c)
                      ? ` (Wonder cracked below ${Math.round(WONDER_CLOCK_MIN_HEALTH * 100)}% health — clocks stopped until it is mended)`
                      : ""}
                . ⚔ marks a clan at war.
              </p>
            )}
          </>
        )}
      </Panel>
    </>
  );
}
