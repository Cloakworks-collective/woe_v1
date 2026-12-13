# Converting War of Empires to Ruby on Rails

> **Target: a Rails API-only back end with a React / Next.js front end.**
> Rails owns all state, rules and writes; the front end owns no game logic and
> talks to Rails only over HTTP (and a socket for live updates).
>
> **Status: a plan, not a decision.** Nothing here is built. This file collects
> everything a Rails port would need: what exists today, where each piece is
> specified, what it maps to in Rails, the order to do it in, and what it costs.
> It describes *how the thing would be built*; game mechanics stay in the spec
> files linked below and are not repeated here.

---

## 0 · The short version

- **What carries over unchanged:** every game rule. They are specified in
  [`spec/`](../spec/) and pinned by ~84 test files (~1,350 tests) in
  [`lib/`](../lib/). The rules are the product; the framework is not.
- **What changes:** storage and concurrency. Today the live world is **one
  JSON document** with a **single writer**. Rails is built around **many web
  workers sharing Postgres**, so the natural Rails design is **one row per
  entity with Postgres row locks** (the Travian / Tribal Wars model).
- **The cost of the port is the rewrite, not the server.** ~35k lines of
  TypeScript in `lib/` (engine, constants, server), 54 pages, 99 components.
  Hosting is ~$5–15/month on one VPS with Kamal, or ~$30–80/month managed.
- **The UI largely survives.** The 54 pages and 99 components stay React. What
  changes is where they get data: today 83 files in `app/` and `components/`
  import `lib/server` directly and 5 files of server actions write through it;
  all of that becomes calls to the Rails API (§8a).
- **Cheapest credible path:** keep the TypeScript engine as a sidecar first
  (§5, option B), move storage and the API to Rails, repoint the front end,
  then port the engine module by module behind the same test vectors.

---

## 1 · The documents you need

### Game rules (source of truth: port these, don't reinvent)

| File | What it specifies |
|---|---|
| [`spec/overview.md`](../spec/overview.md) | The game at a glance: races, turns, victory, ages |
| [`spec/empire.md`](../spec/empire.md) | Economy, buildings, workers, research, market, Black Market |
| [`spec/combat.md`](../spec/combat.md) | Troops, stamina, veterancy, attack modes, siege, bombard, loot |
| [`spec/espionage.md`](../spec/espionage.md) | Spies and scouts, every covert op |
| [`spec/clans.md`](../spec/clans.md) | Clans, roles, wars, truces, alliances, reparations, clan works |
| [`spec/ages.md`](../spec/ages.md) | Age lifecycle: opening, beta ages, ending, the Annals |
| [`spec/premium.md`](../spec/premium.md) | The Charter: what is sold, how it is granted |
| [`spec/tuning_todo.md`](../spec/tuning_todo.md) | Open balance questions (numbers are the owner's call) |

### How it is built today

| File | What it covers |
|---|---|
| [`spec/architecture.md`](../spec/architecture.md) | Tick, command pipeline, data model, protocol, client, security, **Logs and the outbox** |
| [`spec/auth.md`](../spec/auth.md) | Accounts, guests, Supabase Auth, API keys for agents/CLI/operators |
| [`spec/ai_bots.md`](../spec/ai_bots.md) | The bot server: sessions, playbooks, brains, directives |
| [`worldService/README.md`](../worldService/README.md) | The single-writer world service (§14.2), its persistence and caveats |
| [`bots/README.md`](../bots/README.md) | Bot server code layout |
| [`README.md`](../README.md) | Project overview, local setup |
| [`todo.md`](../todo.md) | Open work, including scale items and the world-service deploy checklist |
| [`progress.md`](../progress.md) | What has been built, in order |
| [`publications/blog-01-one-document-one-writer.md`](../publications/blog-01-one-document-one-writer.md) | Why one document and one writer: the reasoning this port would reverse |

### Code that defines behaviour (read before porting each area)

| Path | What it holds |
|---|---|
| [`lib/engine/types.ts`](../lib/engine/types.ts) | **Every state shape**: `Player`, `Clan`, `BattleReport`, `CovertRecord`, `GameEvent`. The schema for §3 starts here |
| [`lib/engine/`](../lib/engine/) | Pure rules: `tick.ts`, `dailyReset.ts`, `combat/`, `spying.ts`, `scouting.ts`, `marketOps.ts`, `clanOps.ts`, `clanPolitics.ts`, `score.ts`, … |
| [`lib/engine/rng.ts`](../lib/engine/rng.ts) | Injected RNG: keep the same contract in Ruby so tests stay replayable |
| [`lib/constants/`](../lib/constants/) | All balance numbers (`balance.ts`, `races.ts`, `buildings.ts`, `research.ts`, `combat.ts`, `covertBalance.ts`, …) |
| [`lib/server/pipeline.ts`](../lib/server/pipeline.ts) | The command dispatcher: ~73 commands (`attack`, `covert`, `train`, …) |
| [`lib/server/clanCommands.ts`](../lib/server/clanCommands.ts) | ~31 clan commands |
| [`lib/server/world.ts`](../lib/server/world.ts) | Tick scheduling (`runDueTicks`), `commitWithRetry`, seeding |
| [`lib/server/store.ts`](../lib/server/store.ts) | The `World` shape, persistence, inbox/battle/chronicle/message filing |
| [`lib/server/logs.ts`](../lib/server/logs.ts) | `world_logs`: kinds, keys, retention, the outbox |
| [`lib/server/ladder.ts`](../lib/server/ladder.ts), [`clanScore.ts`](../lib/server/clanScore.ts), [`eraTables.ts`](../lib/server/eraTables.ts) | Rankings, victory clocks, sealed age tables |
| [`lib/server/briefing.ts`](../lib/server/briefing.ts), [`stateView.ts`](../lib/server/stateView.ts) | What players, agents and bots are shown |
| [`lib/server/accounts.ts`](../lib/server/accounts.ts), [`auth.ts`](../lib/server/auth.ts), [`apiKeys.ts`](../lib/server/apiKeys.ts), [`session.ts`](../lib/server/session.ts), [`claim.ts`](../lib/server/claim.ts), [`guestSweep.ts`](../lib/server/guestSweep.ts) | Identity |
| [`lib/server/premium.ts`](../lib/server/premium.ts), [`purchases.ts`](../lib/server/purchases.ts), [`app/api/stripe/`](../app/api/stripe/) | Payments |
| [`lib/server/admin.ts`](../lib/server/admin.ts), [`app/admin/`](../app/admin/) | Admin tools |
| [`supabase/migrations/`](../supabase/migrations/) | Current Postgres schema, 0001–0010 (note `0001_init.sql` is the abandoned per-table design: a useful starting sketch) |
| [`app/api/`](../app/api/) | The public HTTP API (§7) |
| [`app/(game)/`](<../app/(game)/>), [`components/`](../components/) | The UI: stays React, repointed at the API (§8a) |
| [`app/actions.ts`](../app/actions.ts), [`app/admin/actions.ts`](../app/admin/actions.ts), [`ageActions.ts`](../app/admin/ageActions.ts), [`botActions.ts`](../app/admin/botActions.ts), [`premiumActions.ts`](../app/admin/premiumActions.ts) | Server actions: every write the UI makes. Each becomes an API call |
| [`app/(game)/layout.tsx`](<../app/(game)/layout.tsx>) | Session lookup + toasts on every page: the first thing to repoint |
| [`simulations/`](../simulations/), [`bots/sim.ts`](../bots/sim.ts) | Sandbox runs: the source of golden test vectors (§9) |

---

## 2 · Today vs. Rails, side by side

| Concern | Today | Rails |
|---|---|---|
| API | Next.js API routes on Vercel | Rails 8 `--api` + Puma |
| Front end | Next.js pages reading `lib/server` in-process | Next.js (or React SPA) calling the Rails API |
| Live state | One JSON blob (`world_docs`), or in RAM in the world service | Normal tables, one row per entity |
| Concurrency | Compare-and-swap on the blob, or a single-writer queue | `SELECT … FOR UPDATE` row locks inside a transaction |
| History | `world_logs` table + outbox | Normal tables (`battle_reports`, `notices`, …); no outbox needed |
| 10-minute tick | Vercel cron or service timer, loops over every player | Solid Queue recurring job in batches, or lazy evaluation (§4) |
| Auth | Supabase Auth + own `accounts` + hashed API keys | Rails 8 authentication generator (or Devise) + OmniAuth; same API-key table |
| Bots | Separate Node process over HTTP | Unchanged (they only speak HTTP), or a Rails job |
| Live updates | Toasts read on page load | Action Cable channel (or polling) consumed by React |
| Deploy | Vercel + Supabase (+ Fly) | Kamal to one VPS, or Render/Fly/Heroku |

---

## 3 · Data model: blob → tables

Today's `World` ([`lib/server/store.ts`](../lib/server/store.ts)) splits like this:

| Today (inside the blob) | Rails table | Notes |
|---|---|---|
| `meta` (tick, era, clocks, winner, bot plan) | `ages` (+ `age_clocks`) | One row per age; clocks as rows per holder |
| `players[id]` | `empires` | Scalars as columns; `army`, `buildings`, `research`, `resources`, `workers` as **jsonb columns** at first, split later only if queries need it |
| `players[id].buildQueue / researchQueue / standingOrders` | `build_orders`, `research_orders`, `standing_orders` | Real rows so jobs can find what is due |
| `clans[id]` | `clans`, `clan_memberships`, `clan_wars`, `clan_truces`, `clan_alliances` | Relationships become join tables |
| `orders` | `market_orders` | Indexed by resource + price |
| `priceHistory` | `price_points` | |
| `eraRecords` | `era_records` | |
| `chronicleArchive` | `archived_ages` (+ jsonb tables) | |
| `tickLog` | `tick_runs` | |
| `outbox` | **gone** | In Rails the report is inserted in the **same DB transaction** as the state change; that is what the outbox imitated |

`world_logs` kinds → tables (see [`lib/server/logs.ts`](../lib/server/logs.ts) and the
"Logs and the outbox" section of [`spec/architecture.md`](../spec/architecture.md)):

| Kind | Rails table | Retention |
|---|---|---|
| `battle_full` (and legacy `battle`) | `battle_reports` (summary columns + `detail` jsonb) | 3 days (`BATTLE_REPORT_DAYS`) |
| `covert` | `covert_reports` | 3 days (`COVERT_LOG_DAYS`) |
| `inbox` | `notices` | 3 days (`INBOX_DAYS`); battle notices are derived from `battle_reports`, as today |
| `chronicle` | `chronicle_entries` | whole age |
| `message` | `messages` (channel, author, recipients) | 5 days (`MESSAGE_DAYS`) |

Keep `accounts`, `api_keys`, `purchases`, `operators`, `ages` and
`spectator_snapshots` from [`supabase/migrations/`](../supabase/migrations/) as they are.

---

## 4 · Concurrency and the tick, the Rails way

**Commands.** Every command runs in one transaction that locks exactly the rows
it touches, **always in a fixed order** (e.g. by empire id) so two attacks can't
deadlock:

```ruby
Empire.transaction do
  a, d = Empire.where(id: [attacker_id, defender_id]).order(:id).lock.to_a
  report = Combat.resolve(a, d, mode:, rng:)   # the ported engine
  a.save!; d.save!
  BattleReport.create!(report.to_row)          # same transaction: no outbox
end
```

- Two attacks on the same defender **queue on the row lock**; the second sees
  the first's casualties. This replaces compare-and-swap retries.
- Attacks between different pairs run **in parallel**.
- Clan-wide commands lock the clan row, then member rows (fixed order again).
- Market fills: lock the order row with `FOR UPDATE SKIP LOCKED` to avoid
  contention between buyers.

**The tick** ([`lib/engine/tick.ts`](../lib/engine/tick.ts), [`lib/server/world.ts`](../lib/server/world.ts)) is the hard part. Two options:

1. **Batched job (closest to today).** A Solid Queue recurring job every 10
   minutes walks empires in batches of ~500, each batch in its own transaction
   with `lock`. Simple, but a command and a batch can contend; give each
   empire a `last_tick` column so a tick is applied exactly once (`runDueTicks`
   already relies on this idempotence).
2. **Lazy evaluation (the Travian way).** Store `last_tick` per empire and
   apply owed ticks **when the empire is next loaded** (inside its lock). No
   global loop. Needs the tick to be per-empire pure, which it mostly is;
   cross-empire parts (rankings, victory clocks, daily reset, market) stay in
   a small global job.

Start with option 1; move to 2 if the batch job gets slow.

**Rankings and victory clocks** ([`lib/server/ladder.ts`](../lib/server/ladder.ts),
[`clanScore.ts`](../lib/server/clanScore.ts)): keep a `score` column updated on every
save, an index on it, and a small `crown` job that credits hold time (§14.3 in
[`spec/architecture.md`](../spec/architecture.md)).

---

## 5 · The engine: three ways to port it

| Option | How | Pros | Cons |
|---|---|---|---|
| **A. Full Ruby port** | Rewrite `lib/engine` + `lib/constants` in Ruby | One language, one deploy | ~25k+ lines to rewrite; the biggest risk to correctness |
| **B. TS engine as a sidecar** | Rails loads rows, sends `(state, command, seed)` to a tiny Node service running today's engine, saves the returned state | Rules stay byte-identical; port in weeks, not months | Two runtimes; one extra hop per command (~1 ms on the same box) |
| **C. Embedded JS** | Run the bundled engine inside Ruby via `mini_racer` (V8) | One process, rules unchanged | Native gem, memory per worker, harder debugging |

**Recommendation:** B first, then port to A module by module (constants →
economy → combat → espionage → clans), each module switched over only when it
passes the same test vectors (§9). The engine is already pure
(`(state, command) → (newState, events)`), which is exactly what B needs.

---

## 6 · Commands

All commands go through [`lib/server/pipeline.ts`](../lib/server/pipeline.ts)
(`dispatch`) and [`lib/server/clanCommands.ts`](../lib/server/clanCommands.ts).
In Rails, make each one a command object with a declared lock set:

```ruby
class Commands::Attack < Command
  locks { |args| [actor_id, args[:target_id]] }
  def call(actor, target, args) = Engine.attack(actor, target, args, rng:)
end
```

- Keep the same names and argument shapes: the CLI, bots and agents call
  them over `/api/cmd/[name]`.
- Keep `EngineError` → `{ ok: false, message }` semantics.
- Preserve the checks in [`lib/server/args.ts`](../lib/server/args.ts) and
  [`lib/server/agentRules.ts`](../lib/server/agentRules.ts).
- Age freeze: commands outside `ALLOWED_AFTER_VICTORY` are refused when
  `ageFrozen` (see [`lib/server/store.ts`](../lib/server/store.ts)).

---

## 7 · HTTP API to reproduce

The bots, CLI and agents depend on these. Keep the paths and JSON shapes
identical so they need no change.

| Route | Purpose |
|---|---|
| [`/api/cmd/[name]`](../app/api/cmd/) | Run a command |
| [`/api/state`](../app/api/state/route.ts) | A player's state view |
| [`/api/briefing`](../app/api/briefing/route.ts) | The agent/bot briefing |
| [`/api/battles`](../app/api/battles/route.ts), [`/api/battle/[id]`](../app/api/battle/) | Battle lists and one report |
| [`/api/empire/[id]`](../app/api/empire/) | Public empire view |
| [`/api/rankings`](../app/api/rankings/route.ts) | Ladders |
| [`/api/market`](../app/api/market/route.ts) | Bazaar |
| [`/api/catalog`](../app/api/catalog/route.ts) | Static rules catalog |
| [`/api/join`](../app/api/join/route.ts) | Found an empire |
| [`/api/agents`](../app/api/agents/) | Agent management |
| [`/api/spectate`](../app/api/spectate/route.ts) | Spectator snapshot |
| [`/api/tick`](../app/api/tick/route.ts) | Heartbeat (becomes the Solid Queue job) |
| [`/api/stripe/checkout`](../app/api/stripe/), `/api/stripe/webhook` | Payments |

---

## 8 · Everything else

- **Auth** ([`spec/auth.md`](../spec/auth.md)): Rails 8 `bin/rails generate authentication`
  or Devise; OmniAuth for Google and Discord; email codes via a mailer. Guests
  become accounts with no identity, claimed on sign-in (`claim.ts`). The
  `api_keys` table and hashing scheme move as-is. Alternatively keep Supabase
  Auth and verify its JWTs in Rails, to avoid migrating users.
- **Pixel art and assets** ([`public/`](../public/)): copy as static assets.
- **Bots** ([`bots/`](../bots/), [`spec/ai_bots.md`](../spec/ai_bots.md)): unchanged.
  They only speak HTTP; point `WOE_GAME_URL` at the Rails app.
- **Admin** ([`app/admin/`](../app/admin/), [`lib/server/admin.ts`](../lib/server/admin.ts)):
  rebuild as Rails admin pages; every write goes through a command, so it gets
  the same locks.
- **Payments**: `stripe-ruby`, same products, same webhook events, same
  `purchases` table ([`spec/premium.md`](../spec/premium.md)).
- **Realtime toasts**: an Action Cable channel per empire, consumed by React (or keep polling).

---

## 8a · The front end: Next.js (or React) over the Rails API

**Rule: the front end holds no game state and no rules.** Everything it shows
comes from the API; everything it does is a command. Display-only helpers
(formatting, [`components/eventLine.ts`](../components/eventLine.ts) text,
[`lib/format.ts`](../lib/format.ts)) stay in TypeScript.

**What changes in the Next.js code:**

| Today | Becomes |
|---|---|
| Server components call `getWorld()`, `readInbox()`, `readBattles()` … from `lib/server` (83 files) | Server components `fetch()` the Rails API with the user's session forwarded |
| Server actions ([`app/actions.ts`](../app/actions.ts), `app/admin/*Actions.ts`) write via `runCommand` | Server actions (or client calls) `POST /api/cmd/:name` to Rails |
| `lib/server/*` imported by the UI | Deleted from the front end; a typed API client (`lib/api/`) replaces it |
| Types from [`lib/engine/types.ts`](../lib/engine/types.ts) | Generated from Rails' OpenAPI schema (`rswag` → `openapi-typescript`), so both sides agree |
| Constants used for display (costs, names, descriptions in `lib/constants/`) | Served by `/api/catalog` (already exists), cached by the front end |

**Next.js or a plain React SPA?**

- **Keep Next.js** (recommended): the pages already are Next.js, server
  rendering keeps first paint fast, and Vercel hosting stays as is. Least work.
- **React SPA (Vite)**: simpler to host (static files on any CDN or served by
  Rails), but every page becomes client-fetched; more rewriting of data loading.

**Auth across the two:**

- Rails issues the session. Simplest is **same site**: serve the API at
  `api.yourgame.com` and the front end at `yourgame.com`, with an HTTP-only
  session cookie on `.yourgame.com` (`SameSite=Lax`). Next.js server
  components forward that cookie to Rails.
- Configure CORS in Rails (`rack-cors`) for the front-end origin only, with credentials.
- Agents, CLI and bots keep using API keys in a header, unchanged ([`spec/auth.md`](../spec/auth.md)).
- OAuth (Google, Discord) callbacks land on Rails (OmniAuth), which sets the cookie and redirects to the front end.

**API shape:** keep today's routes and JSON (§7) so bots and agents need no
change, and add page-shaped read endpoints for what pages currently assemble
server-side (e.g. `GET /api/pages/chronicle`, `/api/pages/clan`), so each page
is one request. Serialize with `alba` or `jbuilder`; version under `/api/v1`
if the shapes must evolve.

---

## 9 · Proving the port is correct

1. **Golden vectors.** Run the TypeScript sandbox ([`bots/sim.ts`](../bots/sim.ts),
   [`simulations/run.ts`](../simulations/run.ts)) with fixed seeds and record
   every `(state, command, seed) → (newState, events)` as JSON fixtures.
2. **Replay them against Ruby.** Each ported module must produce byte-identical
   output for its fixtures. This is why the RNG contract
   ([`lib/engine/rng.ts`](../lib/engine/rng.ts)) must be copied exactly.
3. **Port the unit tests** (84 files) to RSpec/Minitest alongside each module.
4. **Shadow mode** before cutover: Rails replays live commands and diffs its
   result against the TS world; switch only when diffs stay at zero.

---

## 10 · Migrating the live data

Ages are short and resettable ([`spec/ages.md`](../spec/ages.md)), so the cleanest
cutover is **between ages**: open the next age on Rails, keep `accounts`,
`purchases`, `api_keys` and the sealed `chronicleArchive`. If a live age must
move: freeze it (`endedAt`), export the `world_docs` row, run a one-off script
that splits it into the tables of §3, copy `world_logs` into the history
tables, verify totals (gold, troops, scores) match, unfreeze on Rails.

---

## 11 · Plan, in order

1. Rails API skeleton (`rails new --api`), Postgres schema (§3), auth and sessions (§8, §8a).
2. Engine sidecar (§5 B); command objects with locks (§4, §6); the API (§7) plus page-shaped reads.
3. Front end: add a typed API client, then repoint pages one at a time from `lib/server` to the API, starting with `app/(game)/layout.tsx`; replace server actions with API calls (§8a).
4. Tick as a batched job; rankings and clocks (§4).
5. Golden vectors and shadow mode (§9).
6. Cutover at an age boundary (§10).
7. Port the engine to Ruby module by module (§5 A); retire the sidecar.
8. Optional: lazy-evaluated tick; Action Cable live updates.

---

## 12 · Hosting and cost (rough, list prices)

| Setup | What runs | Monthly |
|---|---|---|
| **One VPS + Kamal** (e.g. Hetzner 4 GB) | Rails API, Solid Queue, Postgres, engine sidecar, bots | **~$5–15** |
| + Next.js front end on Vercel | The UI | $0 (Hobby) – $20 (Pro) |
| or + React SPA as static files | Served by Rails/Nginx or a CDN | ~$0 |
| Render / Fly.io | Web + worker machines, managed Postgres | ~$30–60 |
| Heroku | Web + worker dynos, Postgres | ~$50–80 |
| + Supabase as the database instead | | $0–25 |
| + domain | | ~$1 |

1,000 players fit comfortably on a single 4 GB box. Add backups (`pg_dump`
to object storage) on any self-hosted option.

---

## 13 · Risks

- **Rule drift during the port.** The biggest risk. Mitigated only by §9.
- **Deadlocks** if a command locks rows out of order. One helper must own lock ordering.
- **Tick contention** with live commands under option 1. Batch small; move to lazy evaluation if needed.
- **Losing the pure engine's testability** if Ruby code mixes ActiveRecord into rules. Keep rules in plain Ruby objects; ActiveRecord only loads and saves.
- **Logic leaking into the front end.** Any rule the UI computes itself (costs, caps, can-I-attack checks) will drift from Rails. Serve those from the API (`/api/catalog`, page reads) instead.
- **Cookie/CORS setup** between two origins is the usual first-week snag; use subdomains of one domain.
- **Extra hop per page**: Next.js server → Rails. Host both in the same region.
