import { redirect } from "next/navigation";
import { Btn } from "@/components/Btn";
import { ClanTabs } from "@/components/ClanTabs";
import { CmdForm } from "@/components/CmdForm";
import { CountInput } from "@/components/CountInput";
import { ReqTip } from "@/components/CostTip";
import { Flash } from "@/components/Flash";
import { LearnLink } from "@/components/LearnLink";
import { Panel } from "@/components/Panel";
import { TRUST, WITHDRAW_MULTIPLE, trustTax } from "@/lib/constants";
import { bankedRes, storageCap, withdrawTax, withdrawableNow, type ClanResource } from "@/lib/engine";
import { clanBadges, getClanView } from "@/lib/server/clanView";
import { fmt } from "@/lib/format";

export const dynamic = "force-dynamic";

const POOL: ClanResource[] = ["gold", "food", "wood", "stone", "ore"];

// The shared pool, on its own tab. Split from the works because the two are
// used on completely different rhythms: leadership raises a work a handful of
// times an age, while every member gives and takes from the pool constantly.
export default async function ClanVaultPage({
  searchParams,
}: {
  searchParams: Promise<{ err?: string; ok?: string }>;
}) {
  const { err, ok } = await searchParams;
  const { world, p, clan, tick } = await getClanView();
  if (!clan) redirect("/clan");

  const vault = bankedRes(p);
  // What a withdrawal loses on the way: the clan's rate, lowered by its Wonder,
  // plus this ruler's own marks for broken truces.
  const marks = trustTax(p.trustPoints ?? 0);
  const levy = withdrawTax(clan) + marks;
  const pct = (n: number) => `${Math.round(n * 100)}%`;

  return (
    <>
      <Flash err={err} ok={ok} />
      <LearnLink href="/guide#clans">How clans work &amp; win together</LearnLink>
      <ClanTabs badges={await clanBadges(world, clan, p, tick)} />

      <Panel
        title="Clan Storage — mutual aid, not a piggy bank"
        info={`Give loose goods; take up to ${WITHDRAW_MULTIPLE}× what you have given. Paying toward a clan work from your own stores counts as giving. ${pct(withdrawTax(clan))} of a withdrawal is lost on the way (the Wonder lowers it), plus ${pct(TRUST.TAX_PER_POINT)} for each untrustworthy mark you carry. Building and repair draw on Storage with no limit.`}
        guide="/guide#clans"
      >
        {clan.buildings.storageLevel === 0 && (
          <p className="panel-lede" style={{ color: "var(--warn)" }}>
            No Clan Storage built yet — raise it on the Works tab before the pool can hold anything.
          </p>
        )}
        <p className="panel-lede">
          A withdrawal loses <b>{pct(levy)}</b> on the way
          {marks > 0 && <> ({pct(withdrawTax(clan))} for the clan, {pct(marks)} for your broken truces)</>}. What you
          take counts in full against your {WITHDRAW_MULTIPLE}× allowance.
          {clan.buildings.integrity.storage < 1 && clan.buildings.storageLevel > 0 && (
            <b style={{ color: "var(--warn)" }}>
              {" "}Storage is cracked and holds less. What is inside is safe, but nothing more goes in until there is room.
            </b>
          )}
        </p>
        <table className="tbl">
          <thead>
            <tr>
              <th>Resource</th>
              <th className="num">In the pool</th>
              <th className="num">You have loose</th>
              <th className="num">You may withdraw</th>
              <th>Give</th>
              <th>Take</th>
            </tr>
          </thead>
          <tbody>
            {POOL.map((r) => {
              // Only LOOSE goods can be given — anything vaulted in your own
              // storehouse must be drawn out first, which is the usual reason a
              // deposit is refused while the bar still shows a healthy total.
              const loose = r === "gold" ? p.gold : p.resources[r];
              const vaulted = r === "gold" ? (p.bankedGold ?? 0) : vault[r];
              const poolCap = storageCap(clan, r);
              const room = Math.max(0, poolCap - clan.storage[r]);
              const mayTake = Math.floor(Math.min(clan.storage[r], withdrawableNow(clan, p.id, r)));
              const canGive = Math.min(loose, room);
              const giveBlocked =
                clan.buildings.storageLevel === 0
                  ? "The clan has no Storage yet — raise it on the Works tab first."
                  : room === 0
                    ? `The pool is full of ${r} (cap ${fmt(poolCap)}).`
                    : loose === 0
                      ? vaulted > 0
                        ? `Your ${r} is vaulted, not loose — withdraw it from your own store first (Empire → the vault).`
                        : `You have no ${r} to give.`
                      : undefined;
              return (
                <tr key={r}>
                  <td>
                    <b style={{ textTransform: "capitalize" }}>{r}</b>
                  </td>
                  <td className="num">
                    {fmt(clan.storage[r])}
                    <small style={{ color: "var(--ink-soft)" }}> /{fmt(poolCap)}</small>
                  </td>
                  <td className="num">
                    {fmt(loose)}
                    {vaulted > 0 && (
                      <small style={{ color: "var(--ink-soft)" }} title={`${fmt(vaulted)} ${r} is vaulted in your own store — draw it out before you can give it`}>
                        {" "}+{fmt(vaulted)} vaulted
                      </small>
                    )}
                  </td>
                  <td className="num">{fmt(mayTake)}</td>
                  <td>
                    <CmdForm name="clanDeposit" path="/clan/vault">
                      <input type="hidden" name="what" value={r} />
                      <CountInput name="amount" ariaLabel={`${r} to deposit`} size={6} max={canGive} disabled={Boolean(giveBlocked)} />
                      <ReqTip
                        heading={`Deposit ${r}`}
                        body="Give this resource to the clan pool for any member to draw on."
                        note={`Only loose goods can be given. Giving raises your own allowance: you may later take up to ${WITHDRAW_MULTIPLE}× what you have given.`}
                        disabledReason={giveBlocked}
                      >
                        <Btn className={giveBlocked ? "btn btn-no" : "btn"} disabled={Boolean(giveBlocked)}>
                          Give
                        </Btn>
                      </ReqTip>
                    </CmdForm>
                  </td>
                  <td>
                    <CmdForm name="clanWithdraw" path="/clan/vault">
                      <input type="hidden" name="what" value={r} />
                      <CountInput name="amount" ariaLabel={`${r} to withdraw`} size={6} max={mayTake} disabled={mayTake <= 0} />
                      <ReqTip
                        heading={`Withdraw ${r}`}
                        body={`Draw this from Clan Storage into your own stores. ${pct(levy)} is lost on the way.`}
                        note={`You may take up to ${fmt(mayTake)} ${r} right now, of which ${fmt(mayTake - Math.ceil(mayTake * levy))} would arrive.`}
                        disabledReason={mayTake <= 0 ? (clan.storage[r] <= 0 ? `There is no ${r} in Storage.` : `You have taken all your allowance of ${r}. Give more to raise it.`) : undefined}
                      >
                        <Btn className={mayTake <= 0 ? "btn btn-no" : "btn"} disabled={mayTake <= 0}>Take</Btn>
                      </ReqTip>
                    </CmdForm>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Panel>
    </>
  );
}
