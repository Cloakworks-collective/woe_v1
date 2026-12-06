import Link from "next/link";
import { redirect } from "next/navigation";
import { ClanTabs } from "@/components/ClanTabs";
import { Flash } from "@/components/Flash";
import { LearnLink } from "@/components/LearnLink";
import { Panel } from "@/components/Panel";
import { timeAgo } from "@/components/timeAgo";
import { CLAN_REPORTS_KEPT, COVERT_LOG_DAYS } from "@/lib/constants";
import { clanBadges, getClanView, readableReports } from "@/lib/server/clanView";

export const metadata = { title: "Clan reports" };

export const dynamic = "force-dynamic";

/**
 * The scout and spy reports a clan holds in common: what its own members have
 * shared, and what allied clans have opened to their allies. `?on=` narrows
 * the list to one realm, which is how an empire's page links here.
 */
export default async function ClanReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ err?: string; ok?: string; on?: string }>;
}) {
  const { err, ok, on } = await searchParams;
  const { world, p, clan, tick } = await getClanView();
  if (!clan) redirect("/clan");

  const all = readableReports(world, p);
  const shown = on ? all.filter((r) => r.record.targetId === on) : all;
  const onName = on ? (world.players[on]?.name ?? shown[0]?.record.targetName) : undefined;

  return (
    <>
      <Flash err={err} ok={ok} />
      <LearnLink href="/guide#clans">How clans work &amp; win together</LearnLink>
      <ClanTabs badges={await clanBadges(world, clan, p, tick)} />

      <Panel
        title={onName ? `Shared reports on ${onName}` : "Shared reports"}
        info={`Scout and spy reports your members have chosen to share, and those allied clans have opened to their allies. A report is shared from its own page, by the ruler who sent the mission. Each is kept ${COVERT_LOG_DAYS} days from when it was filed, and a clan keeps its newest ${CLAN_REPORTS_KEPT}. A report says what was true when it was filed.`}
        guide="/guide#clans"
      >
        {on && (
          <p className="panel-lede">
            Showing reports on <b>{onName ?? "that realm"}</b> only. <Link href="/clan/reports">Show all</Link>
          </p>
        )}
        {shown.length === 0 ? (
          <p className="panel-lede">
            {on
              ? "Nobody has shared a report on this realm."
              : "Nothing has been shared yet. Open one of your own scout or spy reports and choose Share to put it here."}
          </p>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th>Realm</th>
                <th>Mission</th>
                <th>Result</th>
                <th>Shared by</th>
                <th>Filed</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.record.id}>
                  <td>
                    <Link href={`/empire/${r.record.targetId}`}>{r.record.targetName}</Link>
                  </td>
                  <td>
                    {r.record.arm === "spy" ? "🗡" : "👁"}{" "}
                    <Link href={`/report/${r.record.id}`}>
                      <b>{r.record.opName}</b>
                    </Link>
                  </td>
                  <td style={{ fontSize: 13.5 }}>
                    {r.record.arm === "scout"
                      ? `${Math.round((r.record.reliability ?? 1) * 100)}% reliable`
                      : r.record.seal
                        ? `${r.record.seal.big} ${r.record.seal.small}`
                        : r.record.detail}
                  </td>
                  <td>
                    {r.byId === p.id ? <b>you</b> : <Link href={`/empire/${r.byId}`}>{r.byName}</Link>}
                    {r.fromAlly ? (
                      <span style={{ color: "var(--pos)" }}> · 🤝 {r.clanName}</span>
                    ) : (
                      r.withAllies && <span style={{ color: "var(--ink-soft)" }}> · open to allies</span>
                    )}
                  </td>
                  <td style={{ color: "var(--ink-soft)", fontSize: 13.5 }}>{timeAgo({ tick: r.record.tick }, world.meta)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </>
  );
}
