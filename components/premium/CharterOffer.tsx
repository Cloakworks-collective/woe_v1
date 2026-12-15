// The two ways to buy the Royal Charter (spec/premium.md): one age, or
// lifetime. Each card is the purchase control itself — a Stripe Checkout
// button, or the test-card terminal when no Stripe keys are set — and greys
// out with the reason when it cannot be bought.

import { Art } from "@/components/Art";
import { emulatorPurchase } from "@/app/actions";
import type { PaymentMode } from "@/lib/server/premium";
import { STEWARD_QUEUE_CAP, WORK_QUEUE_CAP } from "@/lib/constants";
import type { Offer } from "@/lib/server/premium";
import type { PurchaseKind } from "@/lib/server/purchases";

const Waves = () => (
  <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="#cdb977" strokeWidth="2" strokeLinecap="round" aria-hidden>
    <path d="M8.5 9.5a4 4 0 0 1 0 5" />
    <path d="M11.5 7.5a8 8 0 0 1 0 9" />
    <path d="M14.5 5.5a12 12 0 0 1 0 13" />
  </svg>
);

const VALID: Record<PurchaseKind, string> = { age: "THIS AGE", lifetime: "EVERY AGE" };

/** A Stripe Checkout button, struck as the Charter card. */
function CheckoutCard({ kind, price, label }: { kind: PurchaseKind; price: string; label: string }) {
  return (
    <form method="POST" action="/api/stripe/checkout">
      <input type="hidden" name="kind" value={kind} />
      <button className="cc-btn" aria-label={`Pay ${price} — ${label}`} title={`Pay ${price}: ${label}. Checkout is handled by Stripe.`}>
        <span className="cc-top">
          <span>👑 ROYAL CHARTER</span>
          <Waves />
        </span>
        <span className="cc-chip" aria-hidden />
        <span className="cc-number">PAY {price}</span>
        <span className="cc-bottom">
          <span className="cc-valid">
            <i>VALID THRU</i>
            {VALID[kind]}
          </span>
          <span>WAR OF EMPIRES</span>
        </span>
      </button>
    </form>
  );
}

/** The test-card terminal: no Stripe keys, Stripe's test cards emulated. */
function TestTerminal({ kind, price }: { kind: PurchaseKind; price: string }) {
  return (
    <form action={emulatorPurchase}>
      <input type="hidden" name="kind" value={kind} />
      <div className="cc-card">
        <span className="cc-top">
          <span>👑 ROYAL CHARTER</span>
          <Waves />
        </span>
        <span className="cc-chip" aria-hidden />
        <input className="cc-num" name="card" aria-label="Card number" placeholder="4242 4242 4242 4242" autoComplete="cc-number" inputMode="numeric" required />
        <span className="cc-bottom">
          <span>
            <i>VALID THRU</i>
            <input className="cc-mini cc-exp" name="exp" aria-label="Expiry MM/YY" placeholder="MM/YY" autoComplete="cc-exp" required />
          </span>
          <span>
            <i>CVC</i>
            <input className="cc-mini cc-cvc" name="cvc" aria-label="CVC" placeholder="123" autoComplete="cc-csc" inputMode="numeric" required />
          </span>
          <button className="cc-pay" title={`Charge the test card ${price} (payment emulator — no real money moves).`}>PAY {price}</button>
        </span>
      </div>
    </form>
  );
}

/** One of the two offers. */
function OfferCard({
  kind,
  title,
  price,
  blurb,
  owned,
  blocked,
  mode,
}: {
  kind: PurchaseKind;
  title: string;
  price: string;
  blurb: string;
  owned: boolean;
  blocked: string | null;
  mode: PaymentMode;
}) {
  return (
    <section className={`acct-offer${blocked && !owned ? " is-off" : ""}`} aria-disabled={Boolean(blocked) && !owned}>
      <header className="acct-offer-head">
        <h3>{title}</h3>
        <span className="acct-price">{price}</span>
      </header>
      <p className="acct-offer-blurb">{blurb}</p>
      {owned ? (
        <p className="acct-owned">✔ {kind === "lifetime" ? "You hold the lifetime Charter." : "You hold the Charter for this age."}</p>
      ) : blocked ? (
        <p className="acct-blocked">{blocked}</p>
      ) : mode === "stripe" ? (
        <CheckoutCard kind={kind} price={price} label={title} />
      ) : (
        <TestTerminal kind={kind} price={price} />
      )}
    </section>
  );
}

export function CharterOffer({ offer, mode, prices }: { offer: Offer; mode: PaymentMode; prices: Record<PurchaseKind, string> }) {
  const ageName = offer.age?.name ?? "the open age";
  return (
    <div className="acct-offers">
      <OfferCard
        kind="age"
        title={`One age — ${ageName}`}
        price={prices.age}
        blurb="The Steward serves your empire until this age ends. Buy it before or after you found: it is yours the moment your empire stands."
        owned={offer.thisAge}
        blocked={offer.blocked.age}
        mode={mode}
      />
      <OfferCard
        kind="lifetime"
        title="Lifetime — every age"
        price={prices.lifetime}
        blurb="The Steward in this age and every age after it, for the life of the game. Bought once."
        owned={offer.lifetime}
        blocked={offer.blocked.lifetime}
        mode={mode}
      />
    </div>
  );
}

/** What the Charter buys: attention, never power. */
export function CharterFeatures({ race }: { race?: string }) {
  const rows: { art: string; race?: string; name: string; cap: string; body: string }[] = [
    { art: "buildings/masons_yard", name: "Build queue", cap: `${WORK_QUEUE_CAP} deep`, body: "Line up constructions beside the building itself. Each is raised the moment the treasury can pay for it." },
    { art: "buildings/collegium", name: "Research queue", cap: `${WORK_QUEUE_CAP} deep`, body: "Chart a course of levels in the Collegium. The scholars move on the instant a level completes." },
    { art: "buildings/drill_yard", name: "Standing orders", cap: `${STEWARD_QUEUE_CAP} orders`, body: "“Once X, do Y”: watch a building, a research level, gold or a stock, then train, build or set the tax." },
    { art: "buildings/counting_house", name: "Auto-banking", cap: "every turn", body: "Your goods are vaulted into their storehouses each turn, up to capacity. Free rulers bank by hand." },
    { art: "advisors/economic", race, name: "The Steward’s chamber", cap: "one page", body: "One desk with both queues and every standing order, cancellable in place." },
  ];
  return (
    <div className="prem-grid">
      {rows.map((r) => (
        <div className="prem-feat" key={r.name}>
          <Art path={r.art} race={r.race} size={56} title={r.name} />
          <div>
            <div className="prem-feat-head">
              <b>{r.name}</b>
              <span className="prem-cap">{r.cap}</span>
            </div>
            <p className="prem-feat-body">{r.body}</p>
          </div>
        </div>
      ))}
    </div>
  );
}
