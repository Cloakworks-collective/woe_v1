-- The world's logs leave the world row (spec/architecture.md, "Logs and the
-- outbox"; lib/server/logs.ts).
--
-- Spy and scout reports, battles, notices, the chronicle, letters and clan
-- chat are read by pages, the API and the bots, and by no game rule. They used
-- to ride inside the one world row that every command and every tick rewrites.
-- Each entry is now a row here, written after the world save that filed it
-- (through the world's outbox, so a write that loses its compare-and-swap
-- leaves nothing), and deleted when its window passes.
--
-- The live world moves its history here on its first save after deploy
-- (adoptLegacyLogs); nothing needs copying by hand.

create table world_logs (
  world_id text not null,          -- the world row it belongs to (world_docs.id)
  id       text not null,          -- `${kind}:${entry id}`, unique in a world
  kind     text not null,          -- covert | inbox | battle | battle_full | chronicle | message
  keys     text[] not null default '{}', -- found by: a player, a channel, `to:<player>`, `by:<player>`
  tick     integer not null,       -- the game turn it was filed on
  n        bigint not null,        -- filing order within the world
  at       timestamptz not null,
  doc      jsonb not null,
  primary key (world_id, id)
);

-- Every read is one kind in one world, newest first, often for one key.
create index world_logs_kind_n on world_logs (world_id, kind, n desc);
create index world_logs_keys on world_logs using gin (keys);
-- Retention deletes by kind and age.
create index world_logs_kind_tick on world_logs (world_id, kind, tick);

-- Server-only, like world_docs: the service role bypasses RLS and no client
-- policy is granted.
alter table world_logs enable row level security;
