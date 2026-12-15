-- War of Empires — the game's tables, on plain Postgres (Railway or local).
-- Replaces supabase/migrations (Supabase data was not kept; this starts empty).
-- Sign-in tables (Better Auth) are in 0002_auth.sql.

-- ── The world ──────────────────────────────────────────────────────────────

-- One row per world: the whole World document, versioned for compare-and-swap.
create table world_docs (
  id          text primary key,
  doc         jsonb not null,
  version     int not null default 1,
  updated_at  timestamptz not null default now()
);

-- Append-only logs (battles, spy reports, inbox, letters, chronicle), swept
-- per kind after their window (lib/server/store.ts logWindows).
create table world_logs (
  world_id text not null,          -- world_docs.id
  id       text not null,          -- `${kind}:${entry id}`, unique in a world
  kind     text not null,          -- covert | inbox | battle | battle_full | chronicle | message
  keys     text[] not null default '{}', -- a player, a channel, `to:<player>`, `by:<player>`
  tick     integer not null,
  n        bigint not null,        -- filing order within the world
  at       timestamptz not null,
  doc      jsonb not null,
  primary key (world_id, id)
);
create index world_logs_kind_n on world_logs (world_id, kind, n desc);
create index world_logs_keys on world_logs using gin (keys);
create index world_logs_kind_tick on world_logs (world_id, kind, tick);

-- The same rows without the heavy step-by-step parts, for list views.
create view world_logs_light as
select world_id, id, kind, keys, tick, n, at,
       doc - 'log' - 'forces' - 'after' - 'steps' as doc
from world_logs;

-- The spectator ladder and crown, one row per tick.
create table spectator_snapshots (
  id           bigint generated always as identity primary key,
  era_number   int not null,
  era_name     text not null,
  tick         int not null,
  captured_at  timestamptz not null default now(),
  ladder       jsonb not null,
  crown        jsonb not null
);
create index spectator_snapshots_latest on spectator_snapshots (captured_at desc);

-- ── Ages ───────────────────────────────────────────────────────────────────

create table ages (
  id             text primary key,
  number         int not null,            -- 0 for a beta, which is never sealed
  name           text not null,
  beta           boolean not null default false,
  status         text not null check (status in ('draft', 'open', 'ended')),
  world_id       text,                    -- world_docs row; null for a draft
  rules          jsonb not null,
  rules_version  int not null default 1,
  amendments     jsonb not null default '[]',
  opening        jsonb not null default '{}',
  annals         jsonb,
  created_at     timestamptz not null default now(),
  opened_at      timestamptz,
  ended_at       timestamptz
);
create index ages_status on ages (status);

-- ── Accounts, agents, keys ─────────────────────────────────────────────────

-- Bot operators: each holds a key that founds and runs agent accounts.
create table operators (
  id         uuid primary key default gen_random_uuid(),
  label      text not null,
  bot_cap    int not null default 20,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);

-- A human (its id is the sign-in user's id) or an agent run by an operator.
create table accounts (
  id           uuid primary key,
  kind         text not null default 'human' check (kind in ('human', 'agent')),
  operator_id  uuid references operators (id) on delete set null,
  verified_at  timestamptz,               -- null = a guest
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz,
  check (kind = 'agent' or operator_id is null)
);
create index accounts_operator on accounts (operator_id) where operator_id is not null;

create table api_keys (
  id           uuid primary key default gen_random_uuid(),
  key_hash     text not null unique,
  kind         text not null check (kind in ('player', 'agent', 'operator')),
  account_id   uuid references accounts (id) on delete cascade,
  operator_id  uuid references operators (id) on delete cascade,
  label        text,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at   timestamptz,
  check ((account_id is not null) <> (operator_id is not null))
);
create index api_keys_account on api_keys (account_id) where account_id is not null;

-- ── The Royal Charter ──────────────────────────────────────────────────────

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
