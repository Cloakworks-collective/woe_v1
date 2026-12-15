-- The bot server's memory (its SQLite file, bots/db.ts), kept in Postgres so
-- it is backed up with the game and survives redeploys without a volume.
-- One row; the bot server restores it at boot and saves it every minute.
create table bot_memory (
  id          text primary key default 'main',
  data        bytea not null,
  bytes       integer not null,
  saved_at    timestamptz not null default now()
);
