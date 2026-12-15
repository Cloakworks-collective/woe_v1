# The World Service — single writer (todo.md §14.2)

> The real fix for scale & concurrency. One always-on process owns the whole
> world in memory and serializes **every** mutation through an in-order queue —
> the classic MUD / persistent-browser-game model. Because all writes flow
> through one process one-at-a-time, the races the serverless blob suffered
> (last-write-wins, resurrected casualties, reverted battles) are gone by
> construction. A single Node process serializing in-memory commands handles
> thousands/sec; hundreds of players is nowhere near the limit.

## How it fits together

```
        Browsers / CLI / agents
                 │  (cmd:* + reads)
                 ▼
        Next.js on Vercel  ──────────►  World Service  ──►  volume
        (thin forwarder)   POST /command   (single writer,   (snapshot.json
                           GET  /world      world in RAM,      + commands.jsonl)
                                            self-ticks)
```

- **Writes** — Next.js `runCommand()` forwards to `POST /command`. The service
  applies it with the **same** `applyOneCommand` the in-process path uses,
  serialized by its queue, and returns the `CommandResult`.
- **Reads** — Next.js `getWorld()` fetches `GET /world` (a consistent snapshot,
  read through the queue). Pages, `/api/state`, rankings, etc. all read this.
- **The 10-minute tick** runs *inside* the service (`runDueTicks` on a timer);
  the Vercel cron becomes a no-op status ping and can be removed.
- **Nothing touches Supabase/the file store** while the service is active —
  `saveWorld()` refuses to run (loud, not silent) so any unconverted path is
  caught. (Admin write ops are the one known unconverted path — see Caveats.)

The engine and the whole command set are unchanged: the service is a different
*host* for the same `lib/`.

## Persistence

- **Postgres is the store.** The open age's `world_docs` row is saved every
  `WORLD_SNAPSHOT_MS` (default 2s) when dirty, with `seq`, the count of logged
  changes it contains.
- **Command log** (`commands.jsonl` in `WORLD_SERVICE_DATA_DIR`, a volume in
  production): every command and every tick the service runs, with the seed
  and clock it ran with. Lines the database row contains are dropped after each
  save.
- **Boot** loads the open age's row and replays the log past its `seq`, inside
  `deterministic()` (lib/server/determinism.ts), so dice, report ids and times
  come out exactly as the first time.
- **Admin actions and age changes** write the database directly: the app calls
  `POST /hold` (save, pause the queue), commits, then `POST /release` (reload
  from the database). See `withServiceHeld` in lib/server/world.ts.

## Run locally

```bash
# 1. Start the service (fresh data dir under ./data/world-service):
WORLD_SERVICE_SECRET=dev-secret pnpm world-service

# 2. Point the Next.js app at it (in .env.local, then `pnpm dev`):
WORLD_SERVICE_URL=http://localhost:4000
WORLD_SERVICE_SECRET=dev-secret
```

With `WORLD_SERVICE_URL` unset, the app ignores all of this and uses the
in-process store (§14.1 CAS) exactly as before.

## Environment

| Var | Where | Default | Meaning |
|-----|-------|---------|---------|
| `PORT` / `WORLD_SERVICE_PORT` | service | `4000` | listen port |
| `WORLD_SERVICE_SECRET` | service **and** app | — | shared secret; the app sends it as `x-woe-secret`, the service enforces it (except `/health`) |
| `WORLD_SERVICE_DATA_DIR` | service | `./data/world-service` | snapshot + log directory (a volume in prod) |
| `WORLD_SNAPSHOT_MS` | service | `2000` | snapshot cadence when dirty |
| `WORLD_TICK_CHECK_MS` | service | `15000` | how often due 10-min ticks are applied |
| `WORLD_SERVICE_URL` | **app only** | — | base URL of the service; **set on Vercel to switch the app into forwarding mode**. Never set this in the service's own env. |

## Deploy

On Railway, as the `world` service (see docs/infrastructure.md). Run exactly
one instance, with a volume at `WORLD_SERVICE_DATA_DIR`.

## Caveats / follow-ups

- **§14.4 / §14.5** (durable read-heavy tables, live spectator reads) build on
  this: battle logs / ranking snapshots move to Postgres, spectators read those.
