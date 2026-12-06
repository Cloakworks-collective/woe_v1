# The Royal Charter (premium)

The Charter buys **attention, never power**: the Steward (build and research
queues, standing orders, auto-banking). No stat, troop or resource advantage.

## What is sold, and to whom

| Item | Price | Covers |
|---|---|---|
| **One age** | $14.99 (`CHARTER_PRICE_CENTS`) | The age open when it was bought |
| **Lifetime** | $69 (`LIFETIME_PRICE_CENTS`) | Every age, this one and every one after (betas too) |

Sold to the **account**, outside the game, at `/account/premium`. One age runs
at a time, so "one age" always means the open one. No pre-orders, no upgrade
credit, no gifting (decided 2026-12-06).

- A **guest** cannot buy: the page sends them to save their kingdom first.
- Buying **before founding** is fine: the Charter is theirs the moment their
  empire stands.
- An account that holds lifetime, or already holds this age, is not offered it again.

## Where it lives

- **`purchases`** (migration 0009, `lib/server/purchases.ts`): one row per
  purchase — account, kind (`age` | `lifetime`), age id, amount, source
  (`stripe` | `emulator` | `admin`), status (`paid` | `refunded` | `revoked`),
  the Stripe session and payment. A JSON file under `data/` without Supabase.
- An account **holds the Charter in an age** when it has a paid `lifetime`
  row, or a paid `age` row for that age (`holdsCharter`).
- The engine still reads **`player.premium`**. `syncCharter(accountId)` sets it
  from the purchases, through the internal `grantCharter` / `revokeCharter`
  commands, whenever the answer can change: a purchase lands or is refunded,
  the admin grants or revokes, an empire is founded or claimed.

## Paying

- **Stripe Checkout** when `STRIPE_SECRET_KEY` is set. Test keys (`sk_test_…`)
  are Stripe's sandbox: card `4242 4242 4242 4242`, no real money. Live keys
  take real money; the admin page shows which is in use.
- **The emulator** when no keys are set: the same checks, Stripe's test cards
  emulated, purchases recorded with `source = 'emulator'`.
- A session is recorded **once** (unique by Checkout Session): the webhook
  (`/api/stripe/webhook`, needs `STRIPE_WEBHOOK_SECRET`) and the return from
  Checkout both land it, in either order.
- **Refunds:** `charge.refunded` (a full refund) marks the purchase refunded
  and withdraws the Charter if nothing else holds it. Refund in Stripe; the
  webhook does the rest.

## Sales on and off

Each age has a **sales switch** (`opening.salesOpen`, the admin's Charter
page). Unset, it is **closed for a beta and open otherwise**. Closed, both
offers are greyed out with the reason. To test in the beta: open sales, buy
with a test card, close them again.

## The admin

`/admin/premium`: the sales switch, **grants** (this age or lifetime, by empire
name or account id — a $0 purchase with `source = 'admin'`), and the ledger of
every purchase with a Revoke button. The empire ledger's "Grant charter" button
grants or revokes this age on that empire's account. Revoking a Stripe purchase
does not refund it; refund it in Stripe too.

## Not built

Taxes (Stripe Tax or a merchant of record) before live money; the Terms page
("lifetime" = for the life of the game, refund policy); several ages at once.
