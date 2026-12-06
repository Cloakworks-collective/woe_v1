-- The Royal Charter belongs to the ACCOUNT, not the empire (spec/premium.md).
--
-- A purchase is either one age (`age`, for the age that was open when it was
-- bought) or `lifetime` (every age). An empire holds the Charter when its
-- account owns lifetime or a paid purchase for the empire's age; the empire's
-- `premium` flag is kept in step from this table whenever a purchase lands, is
-- refunded or granted, and whenever an empire is founded or claimed.
--
-- Admin grants are rows too (`source = 'admin'`), so who holds the Charter and
-- why is always answerable from one place.

-- 0005 created an earlier `purchases` (one row per account, product and era
-- number). Nothing ever read or wrote it, and it was empty when this ran
-- (checked 2026-12-06); it is replaced, not migrated.
drop table if exists purchases;

create table purchases (
  id               uuid primary key default gen_random_uuid(),
  account_id       uuid not null references accounts (id) on delete cascade,
  kind             text not null check (kind in ('age', 'lifetime')),
  age_id           text,                   -- ages.id, for kind = 'age'
  amount_cents     integer not null default 0,
  currency         text not null default 'usd',
  source           text not null check (source in ('stripe', 'emulator', 'admin')),
  status           text not null default 'paid' check (status in ('paid', 'refunded', 'revoked')),
  stripe_session   text unique,            -- one purchase per Checkout Session
  stripe_payment   text,                   -- the PaymentIntent, for refunds
  note             text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (kind = 'lifetime' or age_id is not null)
);

create index purchases_account on purchases (account_id);
create index purchases_payment on purchases (stripe_payment);

alter table purchases enable row level security;
