// Public clan view — any banner on the ladder, inspectable by anyone.
// Members of the clan see exact troop counts; outsiders see ladder labels.

import { ladderScores } from "@/lib/server/ladder";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Art } from "@/components/Art";
import { ClanMembers } from "@/components/ClanMembers";
import { ClanWorks } from "@/components/ClanWorks";
import { Flash } from "@/components/Flash";
import { LearnLink } from "@/components/LearnLink";
import { Panel } from "@/components/Panel";
import { atWar, bond, memberCap, truceStage, wonderDiscount } from "@/lib/engine";
import { getGame } from "@/lib/server/session";
import { clanScore } from "@/lib/server/world";
import { fmt } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function ClanViewPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ err?: string; ok?: string }>;
}) {
  const { id } = await params;
  const { err, ok } = await searchParams;
  const { world, player: me } = await getGame();
  const clan = world.clans[id];
  if (!clan) notFound();

  const tick = world.meta.tickNumber;
  const mine = me.clanId ? world.clans[me.clanId] : undefined;
  // How this banner stands with the viewer's own.
  const tie = mine && mine.id !== clan.id ? bond(mine, clan, tick) : "none";
  const enemy = mine && mine.id !== clan.id && atWar(mine, clan);
  const truce = enemy ? truceStage(mine, clan, tick) : "none";
  const scores = ladderScores(world);
  const score = clanScore(world, clan, scores);
  const rank =
    Object.values(world.clans)
      .map((c) => clanScore(world, c, scores))
      .filter((s) => s > score).length + 1;

  return (
    <>
      <Flash err={err} ok={ok} />
      <LearnLink href="/guide#clans">How clans work &amp; win together</LearnLink>
      <Panel title={`${clan.name} — #${rank} of the clans`}>
        <span className="guide-illo">
          <Art path="clan/crest" size={96} title={`${clan.name} crest`} />
        </span>
        <dl className="kv">
          <dt>Members</dt>
          <dd>
            {clan.members.length}/{memberCap(clan)}
          </dd>
          <dt>Clan Hall</dt>
          <dd>level {clan.buildings.hallLevel}</dd>
          <dt>Clan Storage</dt>
          <dd>level {clan.buildings.storageLevel}</dd>
          <dt>Clan Wonder</dt>
          <dd>
            level {clan.buildings.wonderLevel}
            {clan.buildings.wonderLevel > 0 && ` (−${Math.round(wonderDiscount(clan) * 100)}% war costs)`}
          </dd>
          <dt>Clan Beacon</dt>
          <dd>level {clan.buildings.beaconLevel ?? 0}</dd>
          {(clan.trustPoints ?? 0) > 0 && (
            <>
              <dt>Untrustworthy</dt>
              <dd style={{ color: "var(--warn)", fontWeight: 700 }}>
                ⚑ {clan.trustPoints} broken truce{clan.trustPoints === 1 ? "" : "s"}
              </dd>
            </>
          )}
          <dt>War record</dt>
          <dd>
            <span style={{ color: "var(--pos)", fontWeight: 700 }}>{clan.warRecord.wins} wins</span> ·{" "}
            <span style={{ color: "var(--neg)", fontWeight: 700 }}>{clan.warRecord.losses} losses</span>
          </dd>
          <dt>Score</dt>
          <dd>{fmt(score)}</dd>
        </dl>
        {clan.wars.length > 0 && (
          <p style={{ fontSize: 14.5, marginTop: 6, color: "var(--warn)", fontWeight: 700 }}>
            ⚔ AT WAR with{" "}
            {clan.wars
              .map((w) => world.clans[w.clanId]?.name ?? "an unknown banner")
              .join(", ")}
          </p>
        )}
        {tie !== "none" && (
          <p style={{ fontSize: 14.5, marginTop: 6, color: "var(--pos)", fontWeight: 700 }}>
            🤝 {tie === "allied"
              ? "Your ally. You cannot strike each other; you can see their roster, share reports and send aid from the table below."
              : "Your alliance with them is ending. Nothing is shared, and you still cannot strike each other."}
          </p>
        )}
        {enemy && (
          <p style={{ fontSize: 14.5, marginTop: 6, fontWeight: 700 }}>
            ⚔ Your clan is at war with them
            {truce === "hard" || truce === "soft" ? ", under a truce" : truce === "queued" ? ", with a truce agreed" : ""}.{" "}
            <Link href="/clan/war">The War Front →</Link>
          </p>
        )}
        {me.clanId === clan.id && (
          <p style={{ fontSize: 13.5, marginTop: 6 }}>
            This is your banner — <Link href="/clan">manage it in the Clan Hall</Link>.
          </p>
        )}
      </Panel>

      <Panel title="Clan Works" info="A clan's four great works and what they grant. Levels are raised, and bombardment damage mended, from the shared pool by its leadership." guide="/guide#clans">
        <ClanWorks clan={clan} />
      </Panel>

      <Panel title={`Clan Members — ${clan.members.length}`}>
        <ClanMembers world={world} clan={clan} viewerId={me.id} path={`/clan/${clan.id}`} />
      </Panel>
    </>
  );
}
