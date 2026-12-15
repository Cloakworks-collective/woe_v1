// POST /api/stripe/webhook — the production path (spec/premium.md). Verifies
// the Stripe signature (STRIPE_WEBHOOK_SECRET), records a paid Checkout
// Session as a purchase, and withdraws one that is refunded or disputed. The return from
// Checkout records it too; recording is idempotent per session, so both may run.

import { NextResponse, type NextRequest } from "next/server";
import type Stripe from "stripe";
import { landRefund, landSession, stripeClient } from "@/lib/server/premium";

export async function POST(req: NextRequest): Promise<NextResponse> {
  const stripe = stripeClient();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripe || !secret) return NextResponse.json({ error: "not configured" }, { status: 501 });

  const signature = req.headers.get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "missing signature" }, { status: 400 });

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(await req.text(), signature, secret);
  } catch {
    return NextResponse.json({ error: "bad signature" }, { status: 400 });
  }

  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
      await landSession(event.data.object);
      break;
    case "charge.refunded": {
      const charge = event.data.object;
      const pi = typeof charge.payment_intent === "string" ? charge.payment_intent : charge.payment_intent?.id;
      // A partial refund leaves the Charter where it is; a full one takes it back.
      if (pi && charge.refunded) await landRefund(pi);
      break;
    }
    case "charge.dispute.created": {
      // A chargeback takes the Charter back at once, as a refund does. If the
      // dispute is later won, the admin can grant it again from /admin/premium.
      const dispute = event.data.object;
      const pi = typeof dispute.payment_intent === "string" ? dispute.payment_intent : dispute.payment_intent?.id;
      if (pi) await landRefund(pi);
      break;
    }
  }
  return NextResponse.json({ received: true });
}
