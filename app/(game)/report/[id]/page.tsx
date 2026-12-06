import Link from "next/link";
import { Btn } from "@/components/Btn";
import { CmdForm } from "@/components/CmdForm";
import { ReqTip } from "@/components/CostTip";
import { CovertDispatch } from "@/components/CovertDispatch";
import { Flash } from "@/components/Flash";
import { LearnLink } from "@/components/LearnLink";
import { Panel } from "@/components/Panel";
import { timeAgo } from "@/components/timeAgo";
import { COVERT_LOG_DAYS } from "@/lib/constants";
import { shareable } from "@/lib/engine";
import { findReport } from "@/lib/server/clanView";
import { getGame } from "@/lib/server/session";

export const metadata = { title: "Covert report" };

export const dynamic = "force-dynamic";

/**
 * ONE scout or spy report, on its own page: a mission you sent, one that was
 * sent against you, or one a clanmate or ally has shared. Your own missions
 * can be shared with your clan from here.
 *
 * There is no index of these. The chronicle is the list — every mission files
 * a tiding there, in order — and each tiding links straight here.
 */
export default async function CovertReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ err?: string; ok?: string }>;
}) {
  const { id } = await params;
  const { err, ok } = await searchParams;
  const { world, player: p } = await getGame();
  const found = await findReport(world, p, id);
  const r = found?.record;
  const shared = found?.shared;
  const sharing = found?.sharing;
  const path = `/report/${id}`;
  const guide = r?.arm === "scout" ? "/guide#scouting" : "/guide#shadows";
  const learn = (
    <LearnLink href={guide}>{r?.arm === "scout" ? "How scouting works" : "Spies, scouts & the shadow war"}</LearnLink>
  );

  // Reports age out after COVERT_LOG_DAYS while the tiding that linked to one
  // stays in the chronicle, so this is a normal outcome and not an error.
  if (!r) {
    return (
      <>
        {learn}
        <Panel title="🗂 No such report">
          <p className="rep-gone">
            This report is no longer on file. Scout and spy reports are kept for{" "}
            <b>{COVERT_LOG_DAYS} days</b> and this one has aged out, or whoever shared it has taken it
            back. The tiding that linked to it outlives the report itself.
          </p>
          <p style={{ fontSize: 13.5, margin: 0 }}>
            <Link href="/chronicle">← back to the chronicle</Link>
          </p>
        </Panel>
      </>
    );
  }

  const suffered = r.side === "suffered";
  const title = suffered
    ? `🛡 ${r.opName} — against you`
    : `${r.arm === "spy" ? "🗡" : "👁"} ${r.opName} — ${r.targetName}`;
  const info = shared
    ? `Shared by ${shared.byName}${shared.fromAlly ? ` of ${shared.clanName}, your ally` : ""}. It reads as it was told to them, and says what was true when it was filed. Kept for ${COVERT_LOG_DAYS} days from then.`
    : suffered
    ? `What the captain of your watch found, filed as it was told. It names who sent the spies only if one was caught. Kept for ${COVERT_LOG_DAYS} days.`
    : r.arm === "scout"
      ? `Filed as your scouts told it. A report is what was true when they looked, and every line can be wrong by the margin printed beside it. Kept for ${COVERT_LOG_DAYS} days.`
      : `Filed as your spies told it. Kept for ${COVERT_LOG_DAYS} days.`;

  return (
    <>
      <Flash err={err} ok={ok} />
      {learn}
      <Panel title={title} info={info} guide={guide}>
        {shared && (
          <p className="panel-lede">
            🤝 Shared by <Link href={`/empire/${shared.byId}`}>{shared.byName}</Link>
            {shared.fromAlly && <> of <b>{shared.clanName}</b>, your ally</>}. &ldquo;You&rdquo; in this report is
            them, not you.
          </p>
        )}
        {r.story ? (
          <CovertDispatch r={r} when={timeAgo({ tick: r.tick }, world.meta)} />
        ) : (
          // A report filed before missions were told as letters.
          <p className="rep-prose">{r.detail}</p>
        )}
        {/* Your own mission, and you are in a clan: put it before them. */}
        {!shared && p.clanId && shareable(r) && (
          <div className="rep-share">
            {sharing ? (
              <>
                <span>
                  🤝 Shared with <b>{sharing === "allies" ? "your clan and its allies" : "your clan"}</b>.{" "}
                  <Link href="/clan/reports">See the clan&rsquo;s reports</Link>
                </span>
                <CmdForm name="clanUnshareReport" path={path}>
                  <input type="hidden" name="reportId" value={r.id} />
                  <Btn className="btn act-ghost">Unshare</Btn>
                </CmdForm>
              </>
            ) : (
              <span>Only you can read this.</span>
            )}
            {(["clan", "allies"] as const)
              .filter((w) => w !== sharing)
              .map((w) => (
                <CmdForm key={w} name="clanShareReport" path={path}>
                  <input type="hidden" name="reportId" value={r.id} />
                  <input type="hidden" name="with" value={w} />
                  <ReqTip
                    heading={w === "allies" ? "Share with your clan and its allies" : "Share with your clan only"}
                    body="A copy is put on the clan's Reports page for as long as the report is kept. It reads to them exactly as it reads to you."
                    note="You can take it back at any time. If you leave the clan, it goes with you."
                  >
                    <Btn className="btn">{w === "allies" ? "Share with clan and allies" : sharing ? "Clan only" : "Share with clan"}</Btn>
                  </ReqTip>
                </CmdForm>
              ))}
          </div>
        )}
        <p className="rep-back">
          {shared ? (
            <Link href="/clan/reports">← back to the clan&rsquo;s reports</Link>
          ) : (
            <Link href="/chronicle">← back to the chronicle</Link>
          )}
          {r.targetId && (
            <>
              {" · "}
              <Link href={`/empire/${r.targetId}`}>{r.targetName}&rsquo;s dossier</Link>
            </>
          )}
        </p>
      </Panel>
    </>
  );
}
