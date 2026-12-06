// POST /api/stripe/checkout — start a Stripe Checkout Session for the Royal
// Charter (form field `kind`: "age" or "lifetime") and redirect the browser to
// Stripe's hosted payment page. Sold to the signed-in ACCOUNT, outside the
// game (spec/premium.md). With test keys, Stripe's 4242 4242 4242 4242 works.

import { NextResponse, type NextRequest } from "next/server";
import { currentAccountId } from "@/lib/server/auth";
import { createCheckout, paymentMode } from "@/lib/server/premium";

export async function POST(req: NextRequest): Promise<NextResponse> {
  const accountId = await currentAccountId();
  if (!accountId) return NextResponse.redirect(new URL("/login", req.url), 303);
  const form = await req.formData();
  const kind = String(form.get("kind")) === "lifetime" ? "lifetime" : "age";
  const back = (err: string) =>
    NextResponse.redirect(new URL(`/account/premium?err=${encodeURIComponent(err)}`, req.url), 303);
  if (paymentMode() !== "stripe") return back("Stripe is not configured — use the test terminal.");
  try {
    return NextResponse.redirect(await createCheckout(accountId, kind, new URL(req.url).origin), 303);
  } catch (e) {
    return back(e instanceof Error ? e.message : "Checkout failed");
  }
}
