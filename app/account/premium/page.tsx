// Buy the Royal Charter, outside the game (spec/premium.md): one age or
// lifetime. Sales can be closed by the admin (they are, by default, in a beta).

import { Flash } from "@/components/Flash";
import { Panel } from "@/components/Panel";
import { CharterFeatures, CharterOffer } from "@/components/premium/CharterOffer";
import { currentAccountId, playerIdForAccount } from "@/lib/server/auth";
import { offerFor, paymentMode, priceLabel, verifySession } from "@/lib/server/premium";
import { getWorld } from "@/lib/server/world";

export const metadata = { title: "Royal Charter" };
export const dynamic = "force-dynamic";

export default async function PremiumPage({
  searchParams,
}: {
  searchParams: Promise<{ err?: string; ok?: string; session_id?: string }>;
}) {
  const { err, ok, session_id } = await searchParams;
  const accountId = (await currentAccountId())!;
  const mode = paymentMode();

  // Back from Stripe Checkout: land the purchase now (the webhook may beat us
  // to it; recording is idempotent either way).
  let landed: string | undefined;
  if (session_id && mode === "stripe" && (await verifySession(accountId, session_id))) {
    landed = "Payment confirmed — the Royal Charter is sealed!";
  }

  const [offer, world] = await Promise.all([offerFor(accountId), getWorld()]);
  const empireId = world.meta.betweenAges ? null : playerIdForAccount(world, accountId);
  const race = empireId ? world.players[empireId]?.race : undefined;

  return (
    <>
      <Flash err={err} ok={landed ?? ok} />
      <Panel title="👑 The Royal Charter">
        <p style={{ fontSize: 14.5 }}>
          The Charter places <b>the Steward</b> in your court — a tireless officer who works every turn,
          even while you sleep. Everything he does is a command you could give yourself, by hand, for free.
          What the Charter buys is <b>not having to be at the keyboard</b>.
        </p>
        <CharterOffer offer={offer} mode={mode} prices={{ age: priceLabel("age"), lifetime: priceLabel("lifetime") }} />
        {mode === "emulator" && offer.salesOpen && (
          <p className="acct-note">
            No Stripe keys are configured, so the cards above are a test terminal: pay with{" "}
            <code>4242 4242 4242 4242</code>, any future expiry, any CVC. No real money moves.
          </p>
        )}
        {mode === "stripe" && offer.salesOpen && (
          <p className="acct-note">Checkout is handled by Stripe. In test mode, use the card <code>4242 4242 4242 4242</code>.</p>
        )}
      </Panel>
      <Panel title="What the Steward does">
        <CharterFeatures race={race} />
        <p className="acct-note">
          <b>The Charter buys attention, never power.</b> No stat, troop or resource advantage, ever.
        </p>
      </Panel>
    </>
  );
}
