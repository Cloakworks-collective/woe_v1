# Todo

Only work we actually intend to do.

Everything cut from this file is recoverable — nothing was lost:

    git show a2b8f6b:todo.md                    # 105 completed items
    git show a2b8f6b:spec/scalability_todo.md   # the 10k-player analysis
    git show a2b8f6b:spec/animation_todo.md     # the full art roadmap

A todo list that carries its own changelog stops being a list and becomes an
archive nobody reads. And the deep scale analysis — good thinking, for a problem
we do not have — made ten hypothetical tasks look like a queue.

---

# Launch plan — in order

Auth first, then everything tested on **Development** (money through the
Stripe sandbox), then **production** opens a fresh **beta age**. All 100 bots
run on rules; LLM bots come later (bottom of this file).

- **Code:** branch `dev` deploys to Railway **Development**
  (`dev.warofempires.xyz`); `main` deploys to **production**
  (`warofempires.xyz`). Work on `dev`; promote with
  `git merge --ff-only dev` into `main`; never commit to `main` directly.
- **Hosting:** Railway project `woe` (Hobby). Each environment has `web`,
  `world` (+ volume), `bots` and its own Postgres, built from the repo with no
  Dockerfile. About $18–25/month. Details: [`docs/infrastructure.md`](docs/infrastructure.md).
- **Data:** nothing in Supabase is kept. The schema is ported and both
  databases start empty, so production's first age is the beta (there is no
  First Dawn to delete).

## Guardrails — the agent touches only this project

The Cloudflare, Porkbun and other accounts are shared with other projects.

- **Porkbun:** only `warofempires.xyz`. Never read or change records,
  nameservers or settings of any other domain (e.g. `kinstory.xyz`).
- **Cloudflare:** only the `warofempires.xyz` zone. Look the zone id up by
  name and fail if it does not match; never list-and-loop over zones, never
  touch account-wide settings, other zones, Workers or Pages. Turnstile:
  create/edit only the widget named for this project.
- **Railway:** only the `woe` project (linked in this repo). Never create,
  change or delete other projects or services.
- **Google / Discord / Resend / Brevo / healthchecks.io:** only the apps,
  keys, sender domain and checks made for War of Empires.
- **Prefer scoped keys:** a Cloudflare token limited to the one zone, a
  Porkbun key with API access on only that domain.
- **Ask first** before anything destructive or hard to undo: nameserver
  changes, deleting DNS records, deleting services or volumes, dropping
  tables, rotating secrets.
- Secrets live only in `.env.local` and Railway variables, never in git.

## Phase 0 · Set up (now)

USER
- [x] Railway Hobby; project `woe` with `production` and `Development`;
      production token in `.env.local`.
- [ ] Paste the Development token (`dev_token`) into `RAILWAY_TOKEN_DEV`.
- [ ] Railway usage limits (Usage page): email alert $30, hard limit $40.
- [ ] OK to move the `warofempires.xyz` nameservers to Cloudflare.
- [ ] Revoke the old Polar access token in the Polar dashboard.

Claude
- [ ] Commit the work in progress on `main`, then create the `dev` branch.
- [ ] GitHub Actions: `pnpm test` + `pnpm typecheck` on every push. Protect
      `main`: required checks, no force-push.
- [x] Cloudflare zone `warofempires.xyz` active; Porkbun nameservers moved;
      SSL Full (strict), Always HTTPS, TLS 1.2+ (2026-12-14).
- [ ] USER, once the zone is added: a Cloudflare token scoped to
      `warofempires.xyz` (DNS edit, zone settings, SSL) plus Turnstile edit;
      it replaces the account-wide token.
- [ ] Update `docs/infrastructure.md` to this plan (no Dockerfile, two
      environments, rule bots only, ~$18–25/month).

## Phase 1 · Build on `dev` (locally, against a local Postgres)

USER, needed before auth can be finished
- [ ] Google OAuth app. Redirect URLs for `http://localhost:3000`,
      `https://dev.warofempires.xyz` and `https://warofempires.xyz`, each
      `/api/auth/callback/google`. Testing mode; testers as test users.
      - **Google** — console.cloud.google.com → APIs & Services → OAuth
        consent screen (External; app name, support email) → Credentials →
        OAuth client ID → Web application → add the redirect URLs.

**1a · Database**
- [x] Postgres off Supabase (2026-12-14: `lib/server/db.ts`, `db/migrations`). Port the migrations to plain Postgres in a
      neutral folder (drop `auth.users`, `auth.uid()` row policies and the
      `world_logs_light` view's grants); replace the Supabase client in
      `lib/server/store.ts`, `lib/server/logs.ts` and the other server readers
      with a Postgres client on `DATABASE_URL`. Schema only, start empty.
- [x] Bot memory in Postgres (2026-12-14): the bot server keeps its SQLite
      file while running and saves it to `bot_memory` every minute and on
      shutdown; restored at boot. No volume needed for `bots`.

**1b · Auth (Better Auth replaces Supabase Auth)**
- [x] Google and guests (`anonymous`), 2026-12-14. Email-code and Discord sign-in are
      later (see "Later"); the beta needs no email service.
      Rewrite `components/auth/SignInButtons.tsx`, `app/auth/callback/page.tsx`,
      `components/auth/FoundingForm.tsx`, `middleware.ts` and
      `lib/server/identity.ts`. A guest's empire moves to the real account in
      `onLinkAccount`; prove it fires on Google sign-in.
      Update `spec/auth.md`.
- [x] Bot check on guest founding (Cloudflare Turnstile, `spec/auth.md` §4):
      `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`.
- [x] The keep-one choice when a guest signs in to an account that already
      rules this age (today the existing empire stays).
- [x] Mark guest empires in the admin console.

**1c · Charter (Stripe sandbox)**
- [x] Charter purchases recorded against the account (one age $14.99,
      lifetime $69) at `/account/premium`; admin grants and ledger at
      `/admin/premium` (`spec/premium.md`, 2026-12-06).
- [x] Stripe test keys in `.env.local` (sandbox "WoE sandbox", US/USD); a real
      test Checkout Session created and expired (2026-12-14).
- [x] The 4242 test terminal runs only outside production; a production
      server with no Stripe key sells nothing (`paymentMode()` → "off").
- [x] Chargebacks: `charge.dispute.created` withdraws the Charter like a
      refund; the admin can re-grant if the dispute is won.
- [x] Stripe Tax wired behind `STRIPE_TAX=1` (`automatic_tax` on checkout).
- [x] Test for `paymentMode()` "off" in production.
- [x] **Charter for everyone in an age** (admin switch, per age). On:
      every empire in that age holds the Charter, including accounts that
      join later (at founding). Off: back to purchases and grants; paid and
      granted Charters stay. Stored on the age, checked in `holdsCharter` /
      `syncCharter`, every empire re-synced when flipped, shown in the age's
      admin view and the ledger.
- [x] An age picker on the per-person grant (`adminGrantCharter`,
      `adminToggleEmpireCharter` only reach the age open now).

**1d · World service ready for live play** (it holds the world in memory and
runs the tick; there is no cron)
- [x] **Deterministic replay** (2026-12-14, `lib/server/determinism.ts`). A hard crash replays `commands.jsonl`, which
      re-rolls the dice (`rng: Math.random` in `pipeline.ts`) and mints new
      report ids (`randomUUID()`), but the first roll's report is already in
      `world_logs`. Log a per-command seed in each `commands.jsonl` line and
      draw rolls AND report ids from it, so a replay files identical rows.
- [x] **Admin writes** (2026-12-14): the app holds the service (save + pause),
      commits to the database, releases (the service reloads). Was: **Convert admin writes.** Admin write ops still go through `saveWorld`,
      which throws under service mode; route each through a command
      (`worldService/README.md`, Caveats).
- [x] **Tick route's jobs moved into the service** (2026-12-14): the spectator
      snapshot, the expired-guest sweep and the healthchecks.io check-in.
      Then delete `/api/tick`, `vercel.json` and `CRON_SECRET`.

**1e · Bots (rules only)**
- [x] A kill switch for all bots at once (today: revoke the operator on
      `/admin`).
- [x] The briefing does not say which engines an attacker brought, so
      garrison orders (27) are inferred from the battle's mode and wall
      damage only.
- [x] Expired clan orders and requests are pruned only when a new one is made.
- [x] `clanInvite` does not count outstanding invitations against the Hall cap.
- [x] `rest` pays from loose food only, unlike every other purchase.

**Local: `pnpm dev:all`** (2026-12-14) starts and checks Postgres, migrations,
the world service, the web app and the bots, writing local secrets once.

**1f · Railway config**
- [x] Three services from one repo (2026-12-14). Railway retired
      railway.json, so each service's settings live on the service (set
      through the API; listed in docs/infrastructure.md): Railpack builds,
      migrations before web and world deploys, health checks `/api/health`
      and `/health`, one replica each. Dockerfiles and `fly.toml` removed.

## Phase 2 · Development environment on Railway

Live 2026-12-14 at https://dev.warofempires.xyz (Railway project `woe`,
environment `Development`).

- [x] Services `web`, `world` (+ volume at /data), `bots`, Postgres, on the
      private network. Bot memory is in Postgres (no volume for `bots`).
- [x] Variables: Stripe sandbox keys and webhook secret, Better Auth secret
      and URL, Google ids, Turnstile keys, world service secret, bot admin
      secret and operator key, a dev `ADMIN_PASSWORD` (in `.env.local` as
      `DEV_ADMIN_PASSWORD`).
- [x] `dev.warofempires.xyz`: Railway custom domain (verified, certificate
      valid), Cloudflare CNAME proxied, Full (strict).
- [x] Stripe sandbox webhook → `https://dev.warofempires.xyz/api/stripe/webhook`
      (4 events).
- [x] "Dev Beta Age" open; 100 rule bots founded and playing.
- [x] Each service deploys on push to `dev`, after CI passes (2026-12-14).
- [x] Spare operator revoked.
- [x] Founding an AI ruler between ages is refused before an account is
      made, and a failed founding removes its new account; the 100 spare
      accounts on Development were deleted (2026-12-14).
- [ ] Stop Development when nobody is testing.

## Phase 3 · Test everything on Development (not LLM bots)

Run 2026-12-14 on dev.warofempires.xyz by Claude, except where marked USER.

Sign-in
- [ ] USER: Google sign-in; a guest saves the kingdom with Google; the
      keep-one choice (Google account that already rules + a guest).
- [x] Guest founding with Turnstile (real keys refuse an automated browser;
      tested with Cloudflare's test keys, then the real keys restored).

The game
- [x] Build, workers, troops, spies, scouts, Black Market, clan, a raid on
      a bot (won), a letter. 13 pages render with content.
- [x] Phone width (390px): no sideways scroll on 18 pages. Fixed: the menu,
      theme switch and account menu were pushed off-screen.
- [x] Crash: `kill -9` of the world service on Railway; it restarted and
      reloaded at the last save with every empire (replay with a non-empty
      log proven locally).
- [x] Deploys while bots play (every push redeploys): no lost state.
- [ ] Signed in under a changed age: calculators, tooltips and guide show
      the age's numbers (amend a rule on dev and look).

Admin
- [x] Open an age, grant resources, force 440 turns, Charter for all on/off,
      halt/resume all bots (zero commands while halted). All through
      hold/release on Railway.

Money (Stripe sandbox)
- [x] 4242 purchase lands by webhook; refund withdraws; declined card
      refused; dispute card withdraws. Fixed: return links pointed at
      Railway's internal address; a dispute arriving before the purchase
      left the Charter in place.

Bots
- [ ] USER, after a few days: rule bots grow slowly and never go to war —
      tune or accept? "Hold the garrison line"/"Mend" safe as automatic?
- [ ] Tune the playbook thresholds with `pnpm bots:sim`.

Operations
- [x] Cost: Development averages ~0.67 GB RAM, ~0.06 vCPU with 100 bots,
      about $8/month running 24/7.
- Backups: see "Postgres backups" under Later.
- [ ] healthchecks.io alert (Phase 4 account first).

## Phase 4 · Beta-ready (alongside Phases 1–3)

- [ ] USER: the Discord server and invite link. Claude adds "Discord / report
      a bug" to the top bar and the login page.
- [x] Terms and privacy page brought up to date (2026-12-15): Google-only
      sign-in, guests, AI rulers, log retention, cookies, contact
      hello@warofempires.xyz.
- [ ] USER: make hello@warofempires.xyz forward to your Gmail (~2 minutes;
      Claude's Cloudflare token cannot manage email):
      1. Cloudflare → warofempires.xyz → Email → Email Routing → Get started
         (or Enable).
      2. Let it add its DNS records (MX and SPF) when asked.
      3. Routing rules → Create address: custom address `hello`, action
         "Send to an email", destination your Gmail.
      4. Cloudflare emails your Gmail a verification link; click it.
      Then send a test email to hello@warofempires.xyz to check it arrives.
- [ ] USER, at launch (once https://warofempires.xyz is live):
      1. Google Cloud → Google Auth Platform → Branding:
         - Home page: https://warofempires.xyz
         - Privacy policy: https://warofempires.xyz/terms
         - Authorized domain: warofempires.xyz
      2. Then Audience → Publish app (anyone with Google can sign in).
- [ ] Mark the age as a beta in the UI (era name, a banner, the spectate page).
- [ ] USER: healthchecks.io account and API key.
- [ ] USER: a production `ADMIN_PASSWORD`. Unset, the admin console is off,
      and it is how an age is opened and closed.
- [ ] Bring `progress.md` up to date.

## Phase 5 · Production and the beta age

The beta (decided 2026-12-03/06): free, not sealed into the Annals (the world
is wiped when it ends), ends on a real win, 100 AI rulers (2 bot clans of 16,
68 free agents), bugs reported on Discord, Charter sales closed (the admin
grants it to testers).

- [ ] Promote: `git merge --ff-only dev` into `main`.
- [ ] Production services as on Development, with production variables.
      Stripe **sandbox** keys (sales are closed in the beta; the admin can
      open them to test), with a sandbox webhook to
      `https://warofempires.xyz/api/stripe/webhook`.
- [ ] DNS: `warofempires.xyz` (and `www` → redirect) → production `web`.
- [ ] healthchecks.io check on production (10m period, 25m grace) →
      `HEARTBEAT_PING_URL`.
- [ ] Smoke test production: each sign-in method, found, tick, admin.
- [ ] Open a new age marked **beta** from `/admin/ages`.
- [ ] Start the 100 rule-based bots (operator key, bot plan).
- [ ] The Charter for testers: Charter for all, or per-person grants.
- [ ] Announce on Discord.
- [ ] Once production is stable: switch off Vercel and Supabase, and remove
      their keys from `.env.local`.

---

# Later — after the beta is running

## Postgres backups

Railway's Hobby plan has no Postgres backups: volume backups and
point-in-time restore are Pro only (checked 2026-12-14). Pick one:

- [ ] **A. Railway Pro** ($20/month): managed volume backups and
      point-in-time restore. USER upgrades; nothing to build.
- [ ] **B. Our own nightly dump to Cloudflare R2** (free tier): the world
      service writes a logical dump each night, keeps 14 days, plus a
      restore script tested once. USER gives the Cloudflare token R2
      permission; Claude builds it.

## Email (sign-in codes and any mail)

Nothing in the beta sends email. Supabase sent the sign-in codes; with it gone,
email-code sign-in waits for an email service.

- [ ] USER: pick a provider (Brevo or Resend) and make the key.
- [ ] Sender domain on `warofempires.xyz`: SPF/DKIM records through
      Cloudflare.
- [ ] Better Auth `emailOTP` (6-digit codes) on the sign-in page; test
      guest-to-account on it.

## Discord sign-in

- [ ] USER: Discord app (discord.com/developers/applications → New
      Application → OAuth2 → redirect URLs
      `…/api/auth/callback/discord` for localhost, dev and production →
      client ID and secret into `.env.local`).
- [ ] Add the Discord provider to Better Auth and the sign-in buttons; test
      guest-to-account on it.

## Stripe for real money

- [ ] **USER, before live keys:** activate the account (business details, ID,
      payout bank); public name, statement descriptor, checkout icon and
      colour; Stripe Tax on (origin address, registrations), then
      `STRIPE_TAX=1`; customer receipt emails; support email, Terms and
      refund policy on the site. Then live keys and live webhooks.
- [ ] Optional: run `stripe_implementation_planner` (`/reload-plugins`, then
      `/mcp` → stripe) and diff against this integration.
- [ ] Optional: Charter products and prices in the Stripe dashboard instead
      of inline `price_data`, for cleaner reports.

## Per-age rules — numbers only (`spec/ages.md`)

Decided 2026-12-05: the admin edits the parameters and opens a new age with
them frozen. Code that differs between ages is not being built (§11).

**1 · The seven numbers that ignored their own constant** — fixed 2026-12-05

- [x] Unrest penalty reads `UNREST.TAX_PENALTY` and `.PRODUCTION_PENALTY`.
- [x] Attack turn cost reads `ACTION_TURNS.ATTACK_COST`.
- [x] Clan bombard turn cost: new `ACTION_TURNS.CLAN_BOMBARD_COST`.
- [x] Revenge window reads `REVENGE_WINDOW_HOURS`.
- [x] Wall quest text reads `WALL_EDGE.BASE`.
- [x] Tax slider shows the engine's own tax figure, not a formula of its own.
- [x] Seed ore ask is priced at `MARKET_PRICE_MAX`.

**2 · Clean-up, no behaviour change** — done 2026-12-05

- [x] Rule numbers buried in engine and server code moved into the balance
      files (13 new constants, listed in `spec/ages.md` §10).
- [x] Prose reads the constants: about 360 literals across the guide,
      descriptions, research blurbs, exam, catalog, pages, tooltips and
      server messages. Not yet looked at in a signed-in browser.
- [ ] Text still literal because it sits inside the balance files: the
      `does` lines of `SIEGE_COUNTERS` and `SCOUT_ORDERS`, and the building
      descriptions in `buildings.ts`.
- [ ] Text still literal because no constant exists: the tax range, the
      resource bar's spy-turn notes, the walls advisor's "half your settlers",
      the 300-character order fields.

**2b · Found by the second audit** (`spec/ages.md` §10, "Second pass")

- [x] Era peace removed; the newcomer shield is the opening knob
      (2026-12-05).
- Rules that are code stay code (decided 2026-12-05).
- [ ] One time base: derive day and hour from `TURN_MINUTES`; name the
      inline hour counts; replace the raw 144 in `WAR.TRIBUTE_TURNS`.
- [x] Every research field reads `RESEARCH_EFFECT_PER_LEVEL`, through one
      `researchEffect(field)` lookup (2026-12-05).
- [x] One definition each for the rules stated twice (2026-12-05); the
      sealed clan board now matches the live clan score.
- [ ] Late-joiner head start (`spec/ages.md` §13): people and resources
      only, as an endowment only the owner can spend. Sandbox measured
      2026-12-05 (table in §13). USER picks `SHARE`, the per-day figures and
      `MAX_DAYS`. To add first: the sandbox reporting what a town has spent
      by day, a truer baseline than stock in hand.

- [x] Dead `clanWar` field and `REST_COST` deleted; walls advisor and
      spy-turn notes corrected (2026-12-05).
- [ ] Decide which shapes stay fixed for every age (max levels, three tiers,
      the research grid, turn length) and say so in the spec.

**3–6 · Rules as data, ages, the admin's side, proof** — built 2026-12-06
(`spec/ages.md` §14). Migration 0007 applied; the live world was adopted as
The First Dawn (age 1, open, on `main`).

- [ ] Late joiner: USER sets `LATE_START` (SHARE and the per-day figures) in
      the next age's Opening step. Off (SHARE 0) until then. Measured
      baseline in `spec/ages.md` §13.

## Real bugs / correctness

Nothing open. The three that were here are fixed and pinned by tests in
`lib/server/concurrency.test.ts` (228 pass) — kept below because the reasoning is
worth more than the diff:

- **Double-applied commands under in-process contention.** The cross-process CAS
  was always fine (`store.ts` uses one guarded `UPDATE … WHERE version = ?`).
  The bug was inside a single process: `getWorld` handed out the *shared cached
  object* and `saveWorld` read the expected version from a module global at save
  time rather than capturing it at load. Under Fluid Compute two concurrent
  commands share one instance, so B mutated the very object A was mid-save with;
  A's write landed carrying B's changes, B lost the CAS, reloaded a world that
  already contained its own effects, and applied its command **twice**.
  Fixed by tagging each world with the version it was loaded at (`worldVersion`,
  a WeakMap — not a global) and giving `apply` a private `cloneWorld` draft.
  The regression test saves `[1, 2]` without the clone and `[1, 1]` with it.
- **No backoff in `commitWithRetry`** — every loser woke at the same instant and
  re-collided. Now full-jitter exponential backoff (`retryDelayMs`), under 400ms
  across all five attempts. `/api/state` also asks `ticksDue()` first, so the
  common poll that owes nothing never takes the write path at all.
- **Nothing watched the heartbeat.** `/api/tick` now checks in to
  `HEARTBEAT_PING_URL` on every healthy beat and hits `<url>/fail` when a run
  threw or the clock is still behind. Needs the check created — see below.

## When there are enough players to need it

Not now. The trigger is real load, not a calendar.

- [x] Append-only logs are out of the world blob: battles, spy reports, inbox,
      letters and the chronicle are rows in `world_logs`; the blob only
      holds them in its outbox until the save that copies them.
- [ ] Shaped reads instead of whole-world fetches on hot paths.
- [ ] Smaller battle reports: store the summary, the dice seed and the fight's
      inputs, rebuild the step-by-step log on open (needs deterministic replay
      and a rules version on each report).
- [ ] Per-entity persistence, incremental ladder index, chunked tick. Only if
      one machine stops being enough.

## Watch: the fence is an unthrottled gold faucet

The Black Market's sell side has **no volume limit**, while the Bazaar is
throttled three ways (merchant count, 1,000×level caravan capacity, 100-turn
road). A big producer can therefore convert unlimited bulk into gold instantly,
bypassing the caravan system entirely — the only brake is the price.

That is the design as specified, and the 2–19× haircut is a real cost. But the
arithmetic is worth watching: ~1,500 food/turn dumped at 1 gold is ~1,500
gold/turn, against roughly 200 from taxes at the same size. If gold stops feeling
scarce, the levers in order of bluntness are: lower `BLACK_MARKET.SELL_PRICE`,
cap units sold per day, or gate the sell side behind a Market Square level.
Needs real play before touching — noted here so nobody re-derives it.

## Combat rework — TUNING BACKLOG (engine done, numbers provisional)

> **Decided: parameter tuning is deferred.** The engine, UI, docs and sims are
> finished and correct; what remains below is choosing numbers, which wants real
> play rather than more arithmetic. Nothing here blocks shipping an age.

The siege/espionage/ranking rework shipped complete and tested (217 pass), but
every number in `battleBalance.ts` / `covertBalance.ts` is a first fit. These are
the known-open dials, with the reasoning, so nobody has to re-derive it later.

### ⚠️ How to read the race numbers — the sim's verdict is too narrow
`scripts/sim.ts` reports a **34.6-point spread** in open-field raid win rate
(Gnoll 34.6% as attacker, Troll and Dwarf 0%). **Do not "fix" this by flattening
the race table.** The sim measures ONE axis, and it happens to be the axis those
races are deliberately worst at:

| Race | Built to be | Field-raid win rate measures… |
|---|---|---|
| Troll | **siege** (1.4) + stone (1.6) | the thing it trades away |
| Dwarf | **fortress** (walls 1.25) + stone/ore (1.4) | ditto — it is a defender |
| Gnoll | archers (1.3) + **covert** (spy/scout 1.2) | its best axis |
| Elf | archers (1.35) + wood (1.5) | its best axis |
| Human | **generalist** (production 1.25 across the board, spy 1.25) | middling, correctly |
| Orc | cavalry (1.25) + food/ore (1.4) | partly |

A race that loses field battles is not broken if it out-produces, out-ranks,
out-sieges or out-spies everyone else. **Balance is whether every race has a
path to winning an age, not whether they win the same fight.**

- [ ] **Broaden the race sim before touching any race multiplier.** It needs to
      score each race across ALL the win conditions, not just raids:
      production/day at equal build, ranking score at equal gold spent, bombards
      needed to breach an equal wall, bombards needed to *survive*, spy op
      success vs an equal watch, and defensive holds. Only a race that is
      bottom-quartile on EVERY axis is actually broken.
- [ ] **The archer-phase weight is a genuine suspect, though.** Archers fire
      first, spread damage proportionally, and can decide a raid before cavalry
      or footmen swing — so archer multipliers may be worth more than any other
      unit stat regardless of race intent. Worth testing by reordering the
      phases or damping phase 2, BEFORE concluding anything about races.

### Siege
- [ ] **The anchor is unvalidated against real play.** 40 crewed trebuchets, a
      mid-game attacker, 10 bombards to a Citadel (20 with full defensive
      siege). Fitted arithmetically, never played. Move
      `SIEGE_GEAR.trebuchets.power` or `WALL_HP_CURVE` to shift it; everything
      else is calibrated against those two.
- [ ] Engine repair cost (⅓ of build) decides whether an online defender can
      out-mend a besieger. Untested at real turn budgets.
- [ ] Siege tower (100 troops at +10% wall edge) vs Fire Pots has never been
      played. The tower may be strictly better than ladders at any price.

### Espionage
- [ ] `INTERCEPTION.AT_PARITY = 0.4` is a guess — the fraction stopped when both
      sides are equal. Everything about how many agents to commit hangs off it.
- [ ] **Quell ops may cost more than the attacks they answer** (0.30 turns/agent
      vs Incite Unrest at 0.60 — but the quell needs no interception margin).
      Counter-play priced above the attack tends to go unused; check whether
      keeping rangers for counter-ops is ever worth it over just eating the debuff.

### Ranking
- [ ] Two mild outliers remain in the points-per-gold check: **light archers
      1.33×** and **cavalry 0.71×** the median. These are TRAINING-COST
      imbalances (archers get 12 power for a footman's 150g; cavalry 15 for
      350g), not ranking-weight errors — fix them in `TRAINING_COSTS`, not in
      `SCORE`, or combat pricing goes wrong to fix a ladder symptom.
- [ ] Hired troops sit at 0.35× median deliberately (6× a regular's price for
      the same power). Confirm that reads as "you buy speed, not prestige"
      rather than "mercenaries are a trap".
- [ ] The whole ranking design leans on **no path buying rank appreciably
      cheaper than the others** — that is what keeps many compositions scoring
      alike, which is what keeps scouting worth paying for. Re-run
      `pnpm sim` after ANY cost change.

### Statecraft
- [ ] Moved off production onto the treasury (up to ×2 tax). Whether that is
      worth a research slot against four production fields is unmeasured.

---

## Shelved

- [ ] **Per-age rules and feature switches** — planned in `spec/ages.md`, not
      signed off. Its open questions are at the top of that file. The codebase
      audit is done (`spec/ages.md` §10, 2026-12-05).

## Pending art — `[pixellab]`

Found by scanning the code for sprites that are borrowed, stale or absent.
Every other path the code references has its file (buildings, the six races'
units, workers and advisors, research emblems, resources, UI icons).

**Missing outright**

- [ ] `[pixellab]` **"Crown" tone emblem** — the seven other tones have one;
      crown events render no glyph (`ToneGlyph`).
- [ ] `[pixellab]` **Castle crest for the sign-in card** (`spec/auth.md` §3) —
      the card reuses the clan crest until this exists.

How to generate, and the limits found: memory note `woe-pixellab-art-pipeline`
(building sprites are PixelLab objects with states — make new stages with
`create_object_state`, never by re-uploading a PNG).

## Art still to draw (PixelLab)

- [x] `siege/rocks` drawn (PixelLab, 2026-12-06); Tower Catapult and Springald pictures swapped to match what they are.
- [ ] `siege/ballistae` — the attackers' Ballistae show a wheeled catapult (the picture the Tower Catapult now uses); they want a bolt-thrower of their own.

`npx tsx scripts/artAudit.ts` lists what the game draws and has no file for.

---

# Optional — later

## LLM bots (left alone for launch)

Nothing has run against a real model yet. Adds OpenRouter (~$20/month cap).

- [ ] **USER:** an OpenRouter key with a $20/month credit limit, and the two
      models (primary and cheap).
- [ ] Only 20 of the 100 bots on an LLM (decided 2026-12-13); which 20 and how
      is still to be worked out.
- [ ] A first run with a real model, in shadow mode (`BOT_SHADOW=1`), then a
      sandbox run comparing models by score.
- [ ] Whether a bot may leave a human clan on its own judgement. (Built: only
      with an LLM, never when sworn to a bot clan.)
- [ ] Shared lessons: promoted automatically, or only with approval. (Built:
      automatic once three bots hold the same lesson; the admin can strike one.)
- [ ] The per-bot limits and the models. (Placeholders: 80 commands a login,
      1M tokens a bot a day, 30M a day in all.)
- [ ] Ally requests for aid are not in the briefing (asks are per clan), so a
      bot answers an ally only when an LLM passes the request.
- [ ] Letter replies are drafted in the same model call as strategy; the spec
      proposed a separate call that cannot see the plan.
