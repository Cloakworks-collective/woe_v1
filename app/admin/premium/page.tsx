// The Royal Charter, from the crown's side (spec/premium.md): sales on or off
// for the open age, grants, and the ledger of every purchase.

import { AdminLoginForm } from "@/components/AdminLoginForm";
import { Panel } from "@/components/Panel";
import { adminEnabled, isAdmin } from "@/lib/server/admin";
import { charterForAll, currentOpenAge, listAges, salesOpen } from "@/lib/server/ages";
import { paymentMode } from "@/lib/server/premium";
import { allPurchases } from "@/lib/server/purchases";
import { getWorld } from "@/lib/server/world";
import { adminLogin } from "../actions";
import { adminGrantCharter, adminRevokePurchase, adminSetCharterForAll, adminSetSales } from "../premiumActions";

export const metadata = { title: "Admin · Royal Charter" };
export const dynamic = "force-dynamic";

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

export default async function AdminPremiumPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { ok, err } = await searchParams;
  if (!adminEnabled() || !(await isAdmin())) {
    return (
      <div className="frame" style={{ maxWidth: 560, flexDirection: "column", paddingTop: 40 }}>
        <Panel title="🔒 The Crown Chamber">
          {adminEnabled() ? <AdminLoginForm action={adminLogin} /> : <p>Set <code>ADMIN_PASSWORD</code> to open the chamber.</p>}
        </Panel>
      </div>
    );
  }

  const [age, purchases, world, ages] = await Promise.all([currentOpenAge(), allPurchases(), getWorld(), listAges()]);
  const forAll = charterForAll(age);
  const owner = new Map(Object.values(world.players).filter((p) => p.accountId).map((p) => [p.accountId!, p.name]));
  const open = age ? salesOpen(age) : false;
  const mode = paymentMode();

  return (
    <>
      {(err || ok) && <p className={`flat-notice ${err ? "is-bad" : "is-good"}`}>{err ?? ok}</p>}
      <div className="flat-card">
        <h2>👑 Charter sales</h2>
        {age ? (
          <div className="flat-row" style={{ gap: 12, alignItems: "center", flexWrap: "wrap" }}>
            <span>
              <b>{age.name}</b>{age.beta ? " (beta)" : ""}: sales are <b>{open ? "OPEN" : "closed"}</b>
              {age.opening.salesOpen === undefined ? ` — the default for ${age.beta ? "a beta" : "an age"}` : ""}.
              {" "}Payments: <b>{mode === "stripe" ? (process.env.STRIPE_SECRET_KEY?.startsWith("sk_live") ? "Stripe LIVE" : "Stripe test mode") : "the test emulator (no Stripe keys)"}</b>.
            </span>
            <form action={adminSetSales}>
              <input type="hidden" name="open" value={open ? "0" : "1"} />
              <button className={`flat-btn is-small ${open ? "is-danger" : ""}`}>{open ? "Close sales" : "Open sales"}</button>
            </form>
          </div>
        ) : (
          <p>No age is open.</p>
        )}
      </div>

      <div className="flat-card">
        <h2>Charter for all</h2>
        {age ? (
          <div className="flat-row" style={{ gap: 12, alignItems: "center", flexWrap: "wrap" }}>
            <span>
              In <b>{age.name}</b>, every player {forAll ? <b>HOLDS</b> : <>holds only what they bought or were granted, <b>not</b></>} the
              Charter{forAll ? ", including anyone who founds later" : ""}. Guests and AI rulers are not included.
            </span>
            <form action={adminSetCharterForAll}>
              <input type="hidden" name="on" value={forAll ? "0" : "1"} />
              <button className={`flat-btn is-small ${forAll ? "is-danger" : ""}`}>{forAll ? "Turn off" : "Give everyone the Charter"}</button>
            </form>
          </div>
        ) : (
          <p>No age is open.</p>
        )}
        <p className="flat-hint">Turning it off leaves every paid and granted Charter where it is.</p>
      </div>

      <div className="flat-card">
        <h2>Grant the Charter</h2>
        <form action={adminGrantCharter} className="flat-row" style={{ gap: 8, flexWrap: "wrap" }}>
          <input name="who" placeholder="Empire name or account id" required />
          <select name="kind" defaultValue="age">
            <option value="age">One age</option>
            <option value="lifetime">Lifetime</option>
          </select>
          <select name="ageId" defaultValue={age?.id ?? ""} aria-label="Which age (for a one-age grant)">
            {ages
              .filter((a) => a.status !== "ended")
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.status}{a.beta ? ", beta" : ""})
                </option>
              ))}
          </select>
          <input name="note" placeholder="Note (optional)" />
          <button className="flat-btn is-small">Grant</button>
        </form>
        <p className="flat-hint">
          A grant is a purchase at $0 marked <i>admin</i>. An account without an empire yet gets it when it founds one.
        </p>
      </div>

      <div className="flat-card">
        <h3>The ledger — {purchases.length} purchases</h3>
        {purchases.length === 0 ? (
          <p>No purchases yet.</p>
        ) : (
          <div className="flat-scroll"><table className="flat-tbl">
            <thead>
              <tr>
                <th>When</th>
                <th>Account</th>
                <th>Charter</th>
                <th className="num">Paid</th>
                <th>Source</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {purchases.map((p) => (
                <tr key={p.id}>
                  <td>{when(p.createdAt)}</td>
                  <td title={p.accountId}>{owner.get(p.accountId) ?? `${p.accountId.slice(0, 8)}…`}</td>
                  <td>{p.kind === "lifetime" ? "Lifetime" : p.ageId === age?.id ? `This age` : "Past age"}</td>
                  <td className="num">${(p.amountCents / 100).toFixed(2)}</td>
                  <td>{p.source}{p.note ? ` — ${p.note}` : ""}</td>
                  <td>{p.status}</td>
                  <td>
                    {p.status === "paid" && (
                      <form action={adminRevokePurchase}>
                        <input type="hidden" name="purchaseId" value={p.id} />
                        <button className="flat-btn is-ghost is-small">Revoke</button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>
    </>
  );
}
