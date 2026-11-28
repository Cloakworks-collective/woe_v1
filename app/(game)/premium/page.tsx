import { Art } from "@/components/Art";
import { LearnLink } from "@/components/LearnLink";
import { Flash } from "@/components/Flash";
import { Panel } from "@/components/Panel";
import { emulatorPurchase } from "@/app/actions";
import { CHARTER_PRICE_CENTS, STEWARD_QUEUE_CAP, WORK_QUEUE_CAP } from "@/lib/constants";
import { paymentMode, verifyCharterSession } from "@/lib/server/premium";
import { getGame } from "@/lib/server/session";

export const metadata = { title: "Royal Charter" };

export const dynamic = "force-dynamic";

const price = `$${(CHARTER_PRICE_CENTS / 100).toFixed(2)}`;

/** The purchase control, struck as the Charter card itself. */
function CharterCard() {
  return (
    <button
      className="cc-btn"
      aria-label={`Pay ${price} — the Royal Charter for this age`}
      title={`Pay ${price} to buy the Royal Charter for this age — unlocks the Steward: build & research queues, standing orders, and auto-banking while you're away.`}
    >
      <span className="cc-top">
        <span>👑 ROYAL CHARTER</span>
        <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="#cdb977" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <path d="M8.5 9.5a4 4 0 0 1 0 5" />
          <path d="M11.5 7.5a8 8 0 0 1 0 9" />
          <path d="M14.5 5.5a12 12 0 0 1 0 13" />
        </svg>
      </span>
      <span className="cc-chip" aria-hidden />
      <span className="cc-number">PAY {price}</span>
      <span className="cc-bottom">
        <span className="cc-valid">
          <i>VALID THRU</i>THIS AGE
        </span>
        <span>WAR OF EMPIRES</span>
      </span>
    </button>
  );
}

/** One entry of the feature ledger. */
function Feature({
  art,
  race,
  name,
  cap,
  children,
}: {
  art: string;
  race?: string;
  name: string;
  cap: string;
  children: React.ReactNode;
}) {
  return (
    <div className="prem-feat">
      <Art path={art} race={race} size={56} title={name} />
      <div>
        <div className="prem-feat-head">
          <b>{name}</b>
          <span className="prem-cap">{cap}</span>
        </div>
        <p className="prem-feat-body">{children}</p>
      </div>
    </div>
  );
}

export default async function PremiumPage({
  searchParams,
}: {
  searchParams: Promise<{ err?: string; ok?: string; session_id?: string }>;
}) {
  const { err, ok, session_id } = await searchParams;
  let { player: p } = await getGame();

  // Returning from Stripe Checkout: verify & grant (webhook covers production).
  let stripeOk: string | undefined;
  if (session_id && !p.premium && paymentMode() === "stripe") {
    if (await verifyCharterSession(p.id, session_id)) {
      stripeOk = "Payment confirmed — the Royal Charter is sealed!";
      ({ player: p } = await getGame());
    }
  }

  return (
    <>
      <LearnLink href="/guide#charter">What the Charter buys</LearnLink>
      <Flash err={err} ok={stripeOk ?? ok} />
      <Panel title="👑 The Royal Charter — premium">
        <p style={{ fontSize: 14.5 }}>
          For {price} <b>an age</b>, the Royal Charter places <b>the Steward</b> in your court — a
          tireless officer who works every turn, even while you sleep. Everything he does is a
          command you could give yourself, by hand, for free — what the Charter buys is{" "}
          <b>not having to be at the keyboard</b>.
        </p>

        <div className="prem-grid">
          <Feature art="buildings/masons_yard" name="Build queue" cap={`${WORK_QUEUE_CAP} deep`}>
            Line up constructions on the <a href="/buildings">Buildings</a> page, beside the
            structure itself. Each is raised the moment the treasury can pay for it — no sitting up
            for the last coin.
          </Feature>

          <Feature art="buildings/collegium" name="Research queue" cap={`${WORK_QUEUE_CAP} deep`}>
            Chart a course of levels in the <a href="/research">Collegium</a>. The scholars move to
            the next field the instant a level completes — and the switch costs nothing, because
            you declared it in advance.
          </Feature>

          <Feature art="buildings/drill_yard" name="Standing orders" cap={`${STEWARD_QUEUE_CAP} orders`}>
            Intelligent “once X, do Y” commands. Watch for a building or research level, a gold
            mark, or a resource stock — then train troops of any arm and tier (in batches, as room
            and gold allow), train spies, scouts or siege engineers, raise a building, or set the
            tax rate. Fired the moment the condition is met.
          </Feature>

          <Feature art="buildings/counting_house" name="Auto-banking" cap="every turn">
            The Steward vaults your goods into their storage buildings each turn, up to capacity.
            Free rulers must bank by hand — yours is never left in the open for the first raider
            who rides past.
          </Feature>

          <Feature art="advisors/economic" race={p.race} name="The Steward’s chamber" cap="one page">
            <a href="/steward">One desk</a> showing everything the Steward is doing — both queues
            and every standing order, cancellable in place. The same lists also appear beside the
            work itself on the Buildings and Collegium pages.
          </Feature>
        </div>

        <p style={{ fontSize: 13.5, color: "var(--ink-soft)", marginTop: 8 }}>
          <b>The Charter buys attention, never power.</b> No stat, troop, or resource advantages,
          ever. It lasts until the era turns — when the world is made anew, every crown starts
          uncharted again.
        </p>
      </Panel>

      {p.premium ? (
        <Panel title="The Charter is sealed — this age">
          <p style={{ fontSize: 14.5 }}>
            👑 Your empire holds the Royal Charter for the current age. The Steward awaits
            instruction in <a href="/steward">his chamber</a>.
          </p>
        </Panel>
      ) : paymentMode() === "stripe" ? (
        <Panel title={`Purchase — ${price} for this age`}>
          <form method="POST" action="/api/stripe/checkout">
            <CharterCard />
          </form>
          <p style={{ fontSize: 13.5, color: "var(--ink-soft)", marginTop: 8 }}>
            Checkout is handled by Stripe. With test keys, use Stripe&apos;s test card{" "}
            <code>4242 4242 4242 4242</code>, any future expiry, any CVC.
          </p>
        </Panel>
      ) : (
        <Panel title={`Purchase — ${price} for this age (Stripe test terminal)`}>
          <p style={{ fontSize: 13.5, color: "var(--ink-soft)", marginBottom: 6 }}>
            No Stripe keys are configured, so this terminal emulates Stripe&apos;s test mode. Pay
            with <code>4242 4242 4242 4242</code> (any future expiry, any CVC). Other Stripe test
            cards behave as documented: <code>…0002</code> declines, <code>…9995</code> has
            insufficient funds.
          </p>
          <form action={emulatorPurchase}>
            <div className="cc-card">
              <span className="cc-top">
                <span>👑 ROYAL CHARTER</span>
                <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="#cdb977" strokeWidth="2" strokeLinecap="round" aria-hidden>
                  <path d="M8.5 9.5a4 4 0 0 1 0 5" />
                  <path d="M11.5 7.5a8 8 0 0 1 0 9" />
                  <path d="M14.5 5.5a12 12 0 0 1 0 13" />
                </svg>
              </span>
              <span className="cc-chip" aria-hidden />
              <input
                className="cc-num"
                name="card"
                aria-label="Card number"
                placeholder="4242 4242 4242 4242"
                autoComplete="cc-number"
                inputMode="numeric"
                required
              />
              <span className="cc-bottom">
                <span>
                  <i>VALID THRU</i>
                  <input
                    className="cc-mini cc-exp"
                    name="exp"
                    aria-label="Expiry MM/YY"
                    placeholder="MM/YY"
                    autoComplete="cc-exp"
                    required
                  />
                </span>
                <span>
                  <i>CVC</i>
                  <input
                    className="cc-mini cc-cvc"
                    name="cvc"
                    aria-label="CVC"
                    placeholder="123"
                    autoComplete="cc-csc"
                    inputMode="numeric"
                    required
                  />
                </span>
                <button className="cc-pay" title={`Charge the test card ${price} and grant the Royal Charter (payment emulator — no real money moves).`}>PAY {price}</button>
              </span>
            </div>
          </form>
        </Panel>
      )}
    </>
  );
}
