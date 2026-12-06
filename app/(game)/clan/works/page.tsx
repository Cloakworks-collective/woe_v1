import { redirect } from "next/navigation";
import { ClanTabs } from "@/components/ClanTabs";
import { ClanWorks } from "@/components/ClanWorks";
import { Flash } from "@/components/Flash";
import { LearnLink } from "@/components/LearnLink";
import { Panel } from "@/components/Panel";
import { clanBadges, getClanView, isClanLeadership } from "@/lib/server/clanView";

export const dynamic = "force-dynamic";

// The works only. The vault moved to its own tab: they are read in opposite
// directions — the works are a LEADERSHIP decision made a few times an age, the
// vault is a members' counter used constantly — and one long scroll made the
// four works compete with a five-row give/take table for the same attention.
export default async function ClanWorksPage({
  searchParams,
}: {
  searchParams: Promise<{ err?: string; ok?: string }>;
}) {
  const { err, ok } = await searchParams;
  const { world, p, clan, tick } = await getClanView();
  if (!clan) redirect("/clan");

  const isLeadership = isClanLeadership(clan, p.id);

  return (
    <>
      <Flash err={err} ok={ok} />
      <LearnLink href="/guide#clans">How clans work &amp; win together</LearnLink>
      <ClanTabs badges={await clanBadges(world, clan, p, tick)} />

      {/* ── Clan Works ────────────────────────────────────────────────── */}
      <Panel
        title={isLeadership ? "Clan Works — raise & repair" : "Clan Works"}
        info="The four great works of a clan. Every one of them is felt by every member: see the points on each card. Levels are raised, and bombardment damage mended, from Clan Storage first; whatever Storage cannot cover comes from the stores of whoever gives the order, and counts as their gift to the clan. Only the Leader, Vice and Officers may build or repair."
        guide="/guide#clans"
      >
        {!isLeadership && (
          <p className="panel-lede">
            Only the Leader, Vice-Leader and Officers may raise or repair the works. You can see what
            the clan has built, and you can feed the Storage that pays for it on the Vault tab.
          </p>
        )}
        <ClanWorks clan={clan} editable={isLeadership} path="/clan/works" builder={isLeadership ? p : undefined} />
      </Panel>
    </>
  );
}
