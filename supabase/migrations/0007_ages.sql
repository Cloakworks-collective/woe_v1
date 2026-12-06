-- Ages (spec/ages.md). One row per age: drafts the admin is preparing, the
-- one that is open, and the ended ones. An age owns a full frozen copy of its
-- rules, the log of changes made to them after it opened, and — once ended
-- and sealed — its page in the Annals.
--
-- The world itself stays in `world_docs`, under the row id named here
-- (`world_id`). The age that was running before this table existed keeps the
-- row it always had, `main`.
--
-- Additive: nothing existing is altered. Service-role access only — RLS on,
-- no policies, like `world_docs`.

create table if not exists ages (
  id             text primary key,
  number         int not null,            -- 0 for a beta, which is never sealed
  name           text not null,
  beta           boolean not null default false,
  status         text not null check (status in ('draft', 'open', 'ended')),
  world_id       text,                    -- world_docs row; null for a draft
  rules          jsonb not null,          -- { schema, values }: the full ruleset
  rules_version  int not null default 1,  -- bumped by every amendment
  amendments     jsonb not null default '[]',
  opening        jsonb not null default '{}', -- bot plan and other one-off choices
  annals         jsonb,                   -- the sealed page, once ended (never for a beta)
  created_at     timestamptz not null default now(),
  opened_at      timestamptz,
  ended_at       timestamptz
);

create index if not exists ages_status on ages (status);

alter table ages enable row level security;
