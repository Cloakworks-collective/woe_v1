-- Auth, rebuilt (spec/auth.md).
--
-- Supabase Auth now owns sign-in for every human, guests included. This
-- migration replaces the bearer-token account of 0004 with:
--
--   accounts   the root of in-game identity; a human's id IS auth.users.id
--   operators  who may found agent (bot) empires
--   api_keys   every non-browser credential, stored as a hash
--   purchases  what an account has bought, per era
--
-- DESTRUCTIVE: it drops the old accounts table and, with it, every forum
-- thread, post and ban. That is deliberate — the project is pre-launch and
-- none of that data is kept (decided 2026-12-03). The world document is not
-- touched; empires founded under old accounts simply have no one who can sign
-- in to them, and are cleared by the next age.

drop table if exists forum_posts;
drop table if exists forum_threads;
drop table if exists forum_bans;
drop table if exists accounts;

-- ── Operators ───────────────────────────────────────────────────────────────
-- Created first: an agent account points at one.
create table operators (
  id         uuid primary key default gen_random_uuid(),
  label      text not null,
  bot_cap    int not null default 20,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);

-- ── Accounts ────────────────────────────────────────────────────────────────
-- kind = 'human': id equals the Supabase user id, so a session token names its
--   account with no lookup. Deleting the auth user deletes the account.
-- kind = 'agent': no Supabase user at all; id is generated, operator_id set.
--
-- The id is NOT a foreign key to auth.users, because agents have no row there.
-- Human rows are removed by the app when it removes the auth user.
--
-- verified_at null = a GUEST (an anonymous Supabase user). It is stamped when
-- the first real identity signs in, and never cleared.
create table accounts (
  id           uuid primary key,
  kind         text not null default 'human' check (kind in ('human', 'agent')),
  operator_id  uuid references operators (id) on delete set null,
  handle       text,
  handle_lower text unique,                    -- case-insensitive uniqueness
  is_admin     boolean not null default false,
  verified_at  timestamptz,
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz,
  -- Only an agent has an operator.
  check (kind = 'agent' or operator_id is null)
);
create index accounts_operator on accounts (operator_id) where operator_id is not null;

-- ── API keys ────────────────────────────────────────────────────────────────
-- Only the SHA-256 of a key is stored; the secret is shown once, at creation.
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
  -- A key opens exactly one thing: an account, or an operator.
  check ((account_id is not null) <> (operator_id is not null))
);
create index api_keys_account on api_keys (account_id) where account_id is not null;

-- ── Purchases ───────────────────────────────────────────────────────────────
-- Keyed to the ACCOUNT, not the empire: an empire lasts one age, and a paying
-- player who signs out and back in must still own what they bought.
create table purchases (
  id                uuid primary key default gen_random_uuid(),
  account_id        uuid not null references accounts (id) on delete cascade,
  product           text not null,             -- 'charter'
  era               int not null,              -- the age it was bought for
  stripe_session_id text unique,               -- null for an admin grant or the test terminal
  amount_cents      int,
  created_at        timestamptz not null default now(),
  unique (account_id, product, era)
);

-- ── Forum (unchanged in shape; recreated because it hangs off accounts) ─────
create table forum_bans (
  id         bigint generated always as identity primary key,
  account_id uuid not null references accounts (id) on delete cascade,
  reason     text,
  until_at   timestamptz,
  created_at timestamptz not null default now(),
  lifted_at  timestamptz
);
create index forum_bans_account on forum_bans (account_id, lifted_at);

create table forum_threads (
  id           uuid primary key default gen_random_uuid(),
  channel      text not null,
  title        text not null,
  author_id    uuid references accounts (id) on delete set null,
  created_at   timestamptz not null default now(),
  last_post_at timestamptz not null default now(),
  post_count   int not null default 0,
  pinned       boolean not null default false,
  locked       boolean not null default false
);
create index forum_threads_channel on forum_threads (channel, pinned desc, last_post_at desc);

create table forum_posts (
  id         uuid primary key default gen_random_uuid(),
  thread_id  uuid not null references forum_threads (id) on delete cascade,
  author_id  uuid references accounts (id) on delete set null,
  body       text not null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid references accounts (id) on delete set null
);
create index forum_posts_thread on forum_posts (thread_id, created_at);

-- Every table is server-only: the app reads and writes with the service role,
-- which bypasses row-level security. No policy is granted, so the anon key the
-- browser holds for sign-in can read none of this.
alter table operators     enable row level security;
alter table accounts      enable row level security;
alter table api_keys      enable row level security;
alter table purchases     enable row level security;
alter table forum_bans    enable row level security;
alter table forum_threads enable row level security;
alter table forum_posts   enable row level security;
