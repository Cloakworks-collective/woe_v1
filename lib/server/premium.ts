// The Royal Charter — selling it (spec/premium.md).
//
// Sold to an ACCOUNT, outside the game: one age (the age open now) or
// lifetime (every age). Dual-mode like the store: real Stripe Checkout when
// STRIPE_SECRET_KEY is set (test keys → Stripe's sandbox and its 4242… cards);
// otherwise a built-in emulator of Stripe's test cards, so the whole flow
// runs with no setup. Recording is idempotent per Checkout Session, so the
// webhook and the return from Checkout may both land it.

import Stripe from "stripe";
import {
  CHARTER_PRICE_CENTS,
  CHARTER_PRODUCT_DESC,
  CHARTER_PRODUCT_NAME,
  LIFETIME_PRICE_CENTS,
  LIFETIME_PRODUCT_DESC,
  LIFETIME_PRODUCT_NAME,
} from "../constants";
import { findAccount } from "./accounts";
import { charterForAll, currentOpenAge, salesOpen, type Age } from "./ages";
import {
  entitlementOf,
  purchasesOf,
  recordPurchase,
  refundPayment,
  syncCharter,
  type Purchase,
  type PurchaseKind,
} from "./purchases";

const g = globalThis as unknown as { __woeStripe?: Stripe };

export function stripeClient(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  if (!g.__woeStripe) g.__woeStripe = new Stripe(key);
  return g.__woeStripe;
}

/** How the Charter is paid for. The test-card emulator runs only outside
 *  production: a production server with no Stripe key sells nothing, rather
 *  than handing out Charters for the 4242 test card. */
export type PaymentMode = "stripe" | "emulator" | "off";
export function paymentMode(): PaymentMode {
  if (stripeClient()) return "stripe";
  return process.env.NODE_ENV === "production" ? "off" : "emulator";
}

export const PRICE_CENTS: Record<PurchaseKind, number> = {
  age: CHARTER_PRICE_CENTS,
  lifetime: LIFETIME_PRICE_CENTS,
};

export const priceLabel = (kind: PurchaseKind) => `$${(PRICE_CENTS[kind] / 100).toFixed(2)}`;

// ── What may be bought ─────────────────────────────────────────────────────

/** What an account sees on the premium page: the open age, whether sales are
 *  open, what it already holds, and why each item can or cannot be bought. */
export interface Offer {
  age: Age | undefined;
  salesOpen: boolean;
  lifetime: boolean;
  thisAge: boolean;
  /** Null when it may be bought; otherwise why not. */
  blocked: Record<PurchaseKind, string | null>;
  purchases: Purchase[];
}

export async function offerFor(accountId: string): Promise<Offer> {
  const [age, account, purchases] = await Promise.all([currentOpenAge(), findAccount(accountId), purchasesOf(accountId)]);
  const held = entitlementOf(purchases);
  const open = age ? salesOpen(age) : false;
  // A guest cannot hold the Charter, so nothing reads as theirs (a grant
  // recorded on a guest account waits there, unused).
  const guest = Boolean(account && !account.verifiedAt);
  const forAll = !guest && charterForAll(age);
  const thisAge = !guest && Boolean(age && (forAll || held.lifetime || held.ages.includes(age.id)));
  const common =
    !account ? "Sign in first."
    : !account.verifiedAt ? "Save your kingdom first: a guest cannot hold the Charter."
    : paymentMode() === "off" ? "Payments are not available right now."
    : !open ? (age?.beta ? "Sales are closed during the beta. The admin grants the Charter to testers." : "Sales are closed.")
    : null;
  return {
    age,
    salesOpen: open,
    lifetime: !guest && held.lifetime,
    thisAge,
    purchases,
    blocked: {
      age: common ?? (!age ? "No age is open." : held.lifetime ? "Your lifetime Charter covers this age." : forAll ? "Everyone holds the Charter in this age." : thisAge ? "You hold the Charter for this age." : null),
      lifetime: common ?? (held.lifetime ? "You hold the lifetime Charter." : null),
    },
  };
}

// ── Stripe Checkout ────────────────────────────────────────────────────────

/** Start a Checkout Session. Caller redirects the browser to the url. */
export async function createCheckout(accountId: string, kind: PurchaseKind, origin: string): Promise<string> {
  const stripe = stripeClient();
  if (!stripe) throw new Error("Stripe is not configured");
  const offer = await offerFor(accountId);
  const why = offer.blocked[kind];
  if (why) throw new Error(why);
  const ageId = kind === "age" ? offer.age!.id : "";
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    client_reference_id: accountId,
    metadata: { accountId, kind, ageId },
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: PRICE_CENTS[kind],
          product_data:
            kind === "lifetime"
              ? { name: LIFETIME_PRODUCT_NAME, description: LIFETIME_PRODUCT_DESC }
              : { name: `${CHARTER_PRODUCT_NAME} — ${offer.age!.name}`, description: CHARTER_PRODUCT_DESC },
        },
      },
    ],
    // Stripe Tax: on once it is set up in the dashboard (origin address,
    // registrations). Until then checkout charges the flat price.
    automatic_tax: { enabled: process.env.STRIPE_TAX === "1" },
    success_url: `${origin}/account/premium?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/account/premium?err=${encodeURIComponent("Payment canceled — the Charter awaits.")}`,
  });
  if (!session.url) throw new Error("Stripe did not return a checkout URL");
  return session.url;
}

/**
 * Record a paid Checkout Session and give the Charter to the account's
 * empire. Called by the webhook and by the return from Checkout; whichever
 * comes second finds the purchase already recorded. Returns false when the
 * session is unpaid or not one of ours.
 */
export async function landSession(session: Stripe.Checkout.Session): Promise<boolean> {
  if (session.payment_status !== "paid") return false;
  const accountId = session.metadata?.accountId ?? session.client_reference_id;
  const kind = session.metadata?.kind as PurchaseKind | undefined;
  if (!accountId || (kind !== "age" && kind !== "lifetime")) return false;
  const ageId = kind === "age" ? session.metadata?.ageId || null : null;
  if (kind === "age" && !ageId) return false;
  const payment = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id ?? null;
  await recordPurchase({
    accountId,
    kind,
    ageId,
    amountCents: session.amount_total ?? PRICE_CENTS[kind],
    source: "stripe",
    stripeSession: session.id,
    stripePayment: payment,
  });
  // A dispute or refund can land BEFORE the purchase does (the sandbox's
  // dispute card files one the instant it pays), and then had nothing to
  // withdraw. So ask Stripe whether this payment is already reversed.
  if (payment && (await paymentReversed(payment))) {
    await landRefund(payment);
    return true;
  }
  await syncCharter(accountId);
  return true;
}

/** True when the payment's charge has been refunded in full or disputed. */
async function paymentReversed(paymentIntent: string): Promise<boolean> {
  const stripe = stripeClient();
  if (!stripe) return false;
  try {
    const pi = await stripe.paymentIntents.retrieve(paymentIntent, { expand: ["latest_charge"] });
    const charge = pi.latest_charge;
    return typeof charge === "object" && charge !== null && (charge.refunded || charge.disputed);
  } catch {
    return false; // Stripe unreachable: the webhook will still deliver the reversal
  }
}

/** The return from Checkout: fetch the session, and land it if it is this account's. */
export async function verifySession(accountId: string, sessionId: string): Promise<boolean> {
  const stripe = stripeClient();
  if (!stripe) return false;
  const session = await stripe.checkout.sessions.retrieve(sessionId);
  if ((session.metadata?.accountId ?? session.client_reference_id) !== accountId) return false;
  return landSession(session);
}

/** A refund from Stripe: the purchase is withdrawn, and so is the Charter if nothing else holds it. */
export async function landRefund(paymentIntent: string): Promise<void> {
  const hit = await refundPayment(paymentIntent);
  for (const accountId of new Set(hit.map((p) => p.accountId))) await syncCharter(accountId);
}

// ── The emulator (no Stripe keys): Stripe's test cards ─────────────────────

/** Buy through the emulator: the same checks, a test card instead of Stripe. */
export async function emulatedPurchase(accountId: string, kind: PurchaseKind, card: { number: string; exp: string; cvc: string }): Promise<string | null> {
  const offer = await offerFor(accountId);
  const why = offer.blocked[kind];
  if (why) return why;
  const outcome = emulatedCardOutcome(card.number, card.exp, card.cvc);
  if (outcome) return outcome;
  await recordPurchase({
    accountId,
    kind,
    ageId: kind === "age" ? offer.age!.id : null,
    amountCents: PRICE_CENTS[kind],
    source: "emulator",
  });
  await syncCharter(accountId);
  return null;
}

/** Mirrors stripe.com/docs/testing — returns null on success, else an error. */
export function emulatedCardOutcome(cardNumber: string, exp: string, cvc: string): string | null {
  const digits = cardNumber.replace(/\D/g, "");
  if (!/^\d{2}\s*\/\s*\d{2,4}$/.test(exp.trim())) return "Invalid expiry — use MM/YY.";
  if (!/^\d{3,4}$/.test(cvc.trim())) return "Invalid security code.";
  switch (digits) {
    case "4242424242424242":
      return null; // the classic test Visa — always succeeds
    case "4000000000000002":
      return "Your card was declined.";
    case "4000000000009995":
      return "Your card has insufficient funds.";
    case "4000000000000069":
      return "Your card has expired.";
    case "4000000000000127":
      return "Your card's security code is incorrect.";
    default:
      return digits.length === 16
        ? "Card declined — in test mode, use a Stripe test card (e.g. 4242 4242 4242 4242)."
        : "Invalid card number.";
  }
}
