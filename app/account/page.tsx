// Your account: the age that is open, your empire in it, your Charter and
// what you have bought (spec/premium.md).

import Link from "next/link";
import { Panel } from "@/components/Panel";
import { TURNS_PER_DAY } from "@/lib/constants";
import { findAccount } from "@/lib/server/accounts";
import { currentAccountId, playerIdForAccount } from "@/lib/server/auth";
import { offerFor, priceLabel } from "@/lib/server/premium";
import { getWorld } from "@/lib/server/world";

export const metadata = { title: "Your account" };
export const dynamic = "force-dynamic";

const date = (iso: string) => new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });

export default async function AccountPage() {
  const accountId = (await currentAccountId())!;
  const [account, offer, world] = await Promise.all([findAccount(accountId), offerFor(accountId), getWorld()]);
  const empireId = world.meta.betweenAges ? null : playerIdForAccount(world, accountId);
  const empire = empireId ? world.players[empireId] : undefined;
  const age = offer.age;
  const day = Math.floor(world.meta.tickNumber / TURNS_PER_DAY) + 1;
  const charter = offer.lifetime ? "Lifetime — every age" : offer.thisAge ? `This age (${age?.name})` : "None";

  return (
    <>
      <Panel title="⚔ The age">
        {age ? (
          <div className="acct-row">
            <div>
              <b className="acct-age-name">{age.name}</b>
              {age.beta && <span className="acct-tag">beta</span>}
              <div className="acct-sub">Open · day {day}</div>
            </div>
            {empire ? (
              <Link className="acct-cta" href="/">Enter as {empire.name} →</Link>
            ) : (
              <Link className="acct-cta" href="/login">Found an empire →</Link>
            )}
          </div>
        ) : (
          <p className="acct-sub">No age is open. The next one has not begun.</p>
        )}
        {account && !account.verifiedAt && (
          <p className="acct-note">
            You are playing as a guest. <Link href="/save">Save your kingdom</Link> to keep it — and to buy the Charter.
          </p>
        )}
      </Panel>

      <Panel title="👑 The Royal Charter">
        <div className="acct-row">
          <div>
            <div className="acct-sub">Yours</div>
            <b>{charter}</b>
          </div>
          <Link className="acct-cta" href="/account/premium">
            {offer.lifetime ? "See what it gives" : `Buy — from ${priceLabel("age")}`}
          </Link>
        </div>
      </Panel>

      <Panel title="🧾 What you have bought">
        {offer.purchases.length === 0 ? (
          <p className="acct-sub">Nothing yet.</p>
        ) : (
          <table className="acct-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Charter</th>
                <th className="num">Paid</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {offer.purchases.map((p) => (
                <tr key={p.id}>
                  <td>{date(p.createdAt)}</td>
                  <td>{p.kind === "lifetime" ? "Lifetime" : `One age${p.ageId === age?.id ? ` — ${age?.name}` : ""}`}</td>
                  <td className="num">{p.source === "admin" ? "free — granted by the admin" : `$${(p.amountCents / 100).toFixed(2)}`}</td>
                  <td>{p.status === "paid" ? (p.source === "emulator" ? "paid (test)" : "paid") : p.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </>
  );
}
