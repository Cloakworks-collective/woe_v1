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

## Blocking launch

- [ ] **USER: Vercel account + env** — set the three Supabase vars, `CRON_SECRET`,
      and confirm the plan. **Sub-daily cron needs a plan above Hobby**; on Hobby
      `*/10 * * * *` is silently coerced to daily. Nothing breaks (the two-week
      catch-up cap absorbs it), but the backlog stops being bounded tightly.
- [ ] **USER: `ADMIN_PASSWORD`** in the Vercel env. Unset, the admin console is
      disabled in production, and it is how an age is opened and closed.
- [ ] Deploy. Persistence is serverless-safe; nothing else blocks it.

Stripe keys are **not** needed for the beta (it is free — see below). They come
back when the first paid age is planned.

## The beta age

The first public age is a beta. **Decided 2026-12-03:**

- **It is free.** No payment is taken, so Stripe is off the launch path.
- **It does not go in the Annals.** When it ends the world is wiped, not
  sealed; the first sealed age is the one after it.

Open, for the user:

- [x] The Charter in the beta: sales closed, the admin grants it to testers (2026-12-06).
- [x] How the beta ends: a real win (decided 2026-12-06). The admin can still end or delete it from `/admin/ages`.
- [x] How many AI rulers: 100, two bot clans of 16 (32 sworn), 68 free agents (decided 2026-12-06; the `BOT_PLAN` default).
- [x] Where testers report bugs — **a Discord server (decided 2026-12-05).**
      The in-house forum and world chat were deleted; the game keeps
      only letters (DMs) and clan chat.
- [ ] **USER: create the Discord server** and hand over the invite link; then
      add a "Discord / report a bug" link to the top bar and the login page.

To build (after auth and the bots):

- [x] **A real opening seed** (2026-12-05). A new world is empty at tick 0:
      no hand-made empires, clan or Bazaar asks; the dev seed, its `isBot`
      flag and the admin "Seed rich data" and "Seed a war" tools are gone.
      Everyone in a world is founded: players, guests, AI rulers (still
      marked `isAgent`). Testing the beta is done with a few real accounts.
      The era peace is gone too; the 72h shield is the only opening
      protection. Tests found their own players (`lib/testing/players.ts`).
- [ ] **Open the beta on a clean world:** delete The First Dawn (the dev
      world, now age 1) from `/admin/ages`, then start a draft marked beta
      and open it. Built 2026-12-06; not yet done on the live project.
- [x] **End the beta without sealing it** — a beta age is never sealed:
      ending it leaves no Annals page; deleting it removes it entirely.
- [x] **No payment in beta** — Charter sales are closed by default in a beta; the admin can open them to test (`spec/premium.md`, 2026-12-06).
- [ ] Mark the age as a beta in the UI (era name, a banner, the spectate page).
- [ ] Terms and privacy pages. Google's consent screen asks for them.
- [ ] Bring `progress.md` up to date; its header and "Working now" section
      describe the game before the reworks.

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

- [ ] Look at the game signed in under a changed age: the calculators,
      tooltips and guide should show the age's numbers.
- [ ] Late joiner: USER sets `LATE_START` (SHARE and the per-day figures) in
      the next age's Opening step. Off (SHARE 0) until then. Measured
      baseline in `spec/ages.md` §13.
- [ ] Before the beta: open it from `/admin/ages` as a beta (end or delete
      The First Dawn first — it is the dev world).

## Auth — to finish (`spec/auth.md` §9)

- [ ] **USER: Google and Discord sign-in credentials.** Both buttons are
      built and untested; each provider needs an app registered in your own
      account. The redirect URI for both is
      `https://jmidtuoxclntwluygiab.supabase.co/auth/v1/callback`.
      - **Google** — console.cloud.google.com → APIs & Services → OAuth
        consent screen (External; app name, support email) → Credentials →
        Create credentials → OAuth client ID → Web application → add the
        redirect URI above. Gives a client ID and client secret.
      - **Discord** — discord.com/developers/applications → New Application →
        OAuth2 → add the redirect URI above → copy the client ID and reset
        the client secret.
      - Then hand both pairs over (or put them in `.env.local` as
        `SUPABASE_AUTH_GOOGLE_CLIENT_ID` / `_SECRET` and
        `SUPABASE_AUTH_DISCORD_CLIENT_ID` / `_SECRET`); they go into
        `[auth.external.google]` / `[auth.external.discord]` in
        `supabase/config.toml` and are pushed.
- [ ] **`supabase config push` pushes the WHOLE file, without asking.** Run
      from an agent or script the CLI answers its own prompts, and
      `config.toml` is the local-development default, not a copy of the
      project. Diff by hand before every push; the first push here briefly
      switched off authenticator-app MFA and email confirmation and changed
      the email code length before being put back.
- [ ] Email code: change Supabase's email template to show the code, then test.
- [x] Phase 7 — Charter purchases recorded against the account (one age $14.99, lifetime $69), sold outside the game at `/account/premium`; admin grants and ledger at `/admin/premium` (`spec/premium.md`, 2026-12-06).
- [ ] **USER: Stripe for real money** — test keys in Vercel for the beta; the webhook endpoint (`/api/stripe/webhook`) and `STRIPE_WEBHOOK_SECRET`; taxes (Stripe Tax or a merchant of record) and the Terms page before live keys.
- [x] Phase 8 — agents: `/api/agents`, the briefing, idempotency keys, the
      per-bot limit, operator keys on the admin page.
- [ ] The keep-one choice when a guest signs in to an account that already
      rules this age (today the existing empire stays).
- [ ] Mark guest empires in the admin console.

## Auth — deferred, must land before guests are advertised

- [ ] **Bot check on guest founding** (Cloudflare Turnstile, `spec/auth.md`
      §4). Deferred by decision; until it exists the only brake on scripted
      guest creation is Supabase's per-IP limit on anonymous sign-ins. Every
      guest is an empire the tick walks, so this goes in before any ad or
      video points at the game. Needs a Turnstile site key and secret.
- [ ] **A mail provider for email sign-in codes.** Supabase's built-in sender
      is enough to test with, not to launch on.

## Bots — AI-run empires

The design is in [`spec/ai_bots.md`](spec/ai_bots.md); the code layout and how
to run it are in [`bots/README.md`](bots/README.md). The game side and the bot
server are built and pass their tests against an in-memory game
(`pnpm vitest run bots`, `pnpm bots:sim`). Nothing has run against a live
server or a real model yet.

**USER: needed to go live**

- [ ] An OpenRouter key, and the two models (primary and cheap). Until then
      every bot runs on the rules alone.
- [ ] Somewhere to host the bot server (`bots/Dockerfile`, `bots/fly.toml`
      are written, nothing is deployed).
- [ ] Mint an operator key on `/admin` and set the bot plan (defaults 100
      bots, 2 bot clans of 16).

**USER: decisions still open** (`spec/ai_bots.md`, *Open questions*)

- [ ] Whether "Hold the garrison line" and "Mend what is broken" are safe as
      automatic housekeeping. (Built as automatic; the wall is left alone
      under bombardment in wartime.)
- [ ] Whether a bot may leave a human clan on its own judgement. (Built: only
      with an LLM, never when sworn to a bot clan.)
- [ ] Shared lessons: promoted automatically, or only with approval. (Built:
      automatic once three bots hold the same lesson; the admin can strike one.)
- [ ] The per-bot limits and the models. (Placeholders: 80 commands a login,
      1M tokens a bot a day, 30M a day in all.)
- [ ] Every playbook threshold is a named placeholder at the top of its file.
      Tune them with `pnpm bots:sim`.

**Not yet done**

- [ ] Run it against the dev game and look at it: `/admin/bots`, the clan
      orders panel, the block button and the AI badge have not been opened in
      a browser.
- [ ] A first run with a real model, in shadow mode (`BOT_SHADOW=1`), then a
      sandbox run comparing models by score.
- [ ] Rule-only bots grow slowly and never go to war: in a 10-day sandbox they
      reach about 310 people and 70 regulars. Tune, or accept as the floor.
- [ ] The briefing does not say which engines an attacker brought, so garrison
      orders (27) are inferred from the battle's mode and wall damage only.
- [ ] Ally requests for aid are not in the briefing (asks are per clan), so a
      bot answers an ally only when an LLM passes the request.
- [ ] Letter replies are drafted in the same model call as strategy; the spec
      proposed a separate call that cannot see the plan.
- [ ] No kill switch for all bots at once (revoking the operator on `/admin`
      does disable every bot's key).
- [ ] Expired clan orders and requests are pruned only when a new one is made.
- [ ] `clanInvite` does not count outstanding invitations against the Hall cap.
- [ ] `rest` pays from loose food only, unlike every other purchase.
- [ ] `worldService/Dockerfile` uses `COPY . .` with no `.dockerignore`, so
      `.env.local` would be baked into that image.

## Blocked on the user

- [ ] Create the healthchecks.io check (10m period, ~25m grace) and set
      `HEARTBEAT_PING_URL`. Without it the ping is a no-op and a heartbeat that
      dies at 3am still dies quietly — including the Hobby-plan case, where a
      10-minute schedule is silently coerced to daily and every log line we emit
      still looks healthy.

## When there are enough players to need it

Not now. The trigger is real load, not a calendar. Each of these is cheap to do
when it matters and pure speculation before then:

- [ ] Evict the append-only logs (battles, chat, chronicle) from the world blob.
      Every save currently rewrites everything — write amplification is the quiet
      killer as player count grows.
- [ ] Shaped reads instead of whole-world fetches on hot paths.
- [ ] Deploy the single-writer world service (§14.2). The code exists and is
      exercised; this is a deploy decision, not a build. Before it takes real
      players:
  - [ ] **Same region as Supabase.** Supabase is `us-west-1`; both
        `worldService/fly.toml` and `bots/fly.toml` say `iad`. Every attack's
        report is flushed to `world_logs` before the reply, so cross-country
        adds ~70 ms per command. Set `primary_region = "sjc"`.
  - [ ] **Deterministic replay.** A hard crash replays `commands.jsonl`, which
        re-rolls the dice (`rng: Math.random` in `pipeline.ts`) and mints new
        report ids (`randomUUID()`), but the first roll's report is already in
        `world_logs` — two contradicting reports, one matching no world. Log a
        per-command seed in each `commands.jsonl` line, draw rolls AND report
        ids from it, so a replay files the identical rows (the upsert keeps the
        first copy). Optionally store `seq` on log rows for audits.
  - [ ] **Retire the Vercel cron and convert admin writes.** The service runs
        the tick itself; make `/api/tick` (vercel.json cron) a no-op ping or
        remove it. Admin write ops still go through `saveWorld`, which throws
        under service mode — route each through a command
        (`worldService/README.md`, Caveats).
- [ ] Per-entity persistence, incremental ladder index, chunked tick. Only if the
      three above stop being enough.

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

**Standing in for something else today**

- [ ] `[pixellab]` **Rocks** — shows the old Bill-hooks sprite
      (`COUNTER_ART.rocks → siege/bill_hooks`, `app/(game)/siege/page.tsx`).
- [ ] `[pixellab]` **Springalds** — borrows the ballista's picture; the code
      comment says "until they have one of their own".
- [ ] `[pixellab]` **Tower Catapults** — still the sprite drawn for the retired
      "Counter-Engine" (`siege/counter_engine.png`). A redraw was asked for
      once and never done.
- [ ] `[pixellab]` **Hoardings** — the redraw asked for alongside it.

**Missing outright**

- [ ] `[pixellab]` **Damaged clan works** — 24 sprites (Hall, Storage, Wonder,
      Beacon × 3 stages × hurt/wreck). They can be bombarded and `DamagedArt`
      is wired, but with no sprites they always render whole.
- [ ] `[pixellab]` **"Crown" tone emblem** — the seven other tones have one;
      crown events render no glyph (`ToneGlyph`).
- [ ] `[pixellab]` **Castle crest for the sign-in card** (`spec/auth.md` §3) —
      the card reuses the clan crest until this exists.

**Roadmap items that need generation** (the rest of each is code; see below)

- [ ] `[pixellab]` Isometric settlement tiles and building sprites.
- [ ] `[pixellab]` Wall ring segments, with damage states.
- [ ] `[pixellab]` Villager sprites and idle animations (smoke, banners).
- [ ] `[pixellab]` March animation for an attack.
- [ ] `[pixellab]` Battle-theater unit sprites in side view.
- [ ] `[pixellab]` Scene strips for page headers.

How to generate, and the limits found: memory note `woe-pixellab-art-pipeline`
(building sprites are PixelLab objects with states — make new stages with
`create_object_state`, never by re-uploading a PNG).

## Product roadmap — the game made visible

Not a queue; a direction. The pixel-art pipeline works (PixelLab via MCP,
192×192 transparent sprites matching the existing set), so these are unblocked
whenever they become the priority.

- [ ] **Isometric settlement view** — replace the flat building grid with a town
      that visibly grows. The single highest-impact visual change available.
      A view only: no engine or spec change. The sprites exist already (22
      buildings, isometric, 3 growth stages, hurt + wreck bands each).
  - [ ] **The layout** — one fixed, hand-placed isometric plan in DOM/CSS,
        replacing the flat grid in `components/SettlementView.tsx`:
        gatehouse at the front, Hearthstead cluster at the centre, workshops
        and stores in one quarter, civic halls in another, war yards in a
        third. Unbuilt plots stay as bare ground.
  - [ ] **Counted buildings as clusters** — Hearthsteads and Muster Halls
        drawn as a group that thickens with the count, capped at a dozen or so
        sprites.
  - [ ] **Click-through** — a building opens its upgrade / repair card, so the
        town is the way into Buildings.
  - [ ] **Where it shows** — (1) top of the Command View, (2) top of
        `/buildings` as the picker, (3) later, read-only on `/empire/[id]` and
        `/spectate`, showing only what the ladder already makes public
        (settlement title, wall) so it leaks nothing scouts pay for.
  - [ ] **Open art question** — the wall is one gatehouse sprite, not a ring.
        A true ring needs wall-segment sprites (see the wall item below).
- [x] ~~World / realm map~~ — **decided against (2026-12-03).** The ladder is the
      world; a map adds nothing this game uses.
- [ ] **Battle replay theater** — Canvas2D side-view playback of a report. The
      report is already structured per phase with per-side regular losses, so the
      data it needs exists.
- [ ] Walls drawn as an actual ring, with damage states.
- [ ] Villagers, idle animations, march animation on attack.
- [ ] Scene-framed page headers. (The 9-slice UI kit is built —
      `public/art/ui`.)

**Rendering verdict (settled):** DOM/CSS sprites first, Canvas2D only for the
battle theater. Three.js is the wrong tool — 3D fights the pixel-art direction
and costs more than it returns here.

## Art still to draw (PixelLab)

- [x] `siege/rocks` drawn (PixelLab, 2026-12-06); Tower Catapult and Springald pictures swapped to match what they are.
- [ ] `siege/ballistae` — the attackers' Ballistae show a wheeled catapult (the picture the Tower Catapult now uses); they want a bolt-thrower of their own.
- [ ] Clan works damage states: `clan/{storage,hall,wonder,beacon}/{1,2,3}-{hurt,wreck}` (24 images), as the town buildings have.

`npx tsx scripts/artAudit.ts` lists what the game draws and has no file for.
