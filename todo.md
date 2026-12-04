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
- [ ] **USER: Stripe test keys** — `STRIPE_SECRET_KEY` + webhook secret, for the
      Royal Charter.
- [ ] Deploy. Persistence is serverless-safe; nothing else blocks it.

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
- [ ] Phase 7 — record Charter purchases against the account and grant from them.
- [ ] Phase 8 — agents: `/api/agents`, the briefing, idempotency keys, the
      per-bot limit, operator keys on the admin page. This is step 1 of
      *Bots* below; `spec/ai_bots.md` says what the briefing must carry.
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

The design is in [`spec/ai_bots.md`](spec/ai_bots.md). Read it first: it marks
what is decided, what is only proposed and what is open. Nothing below is
built except the credential tables.

**USER: decisions still open** (`spec/ai_bots.md`, *Open questions*)

- [ ] Whether "Hold the garrison line" and "Mend what is broken" are safe as
      automatic housekeeping.
- [ ] Whether a bot may leave a human clan on its own judgement.
- [ ] Shared lessons: promoted automatically, or only with approval.
- [ ] The per-bot limits (spend, actions, messages, extra logins) and the
      models.

**Before any playbook is written**

- [x] Three rules checked against the code: tax, settler growth, housing
      bombardment. The rules digest is right on all three; the figures are in
      `spec/ai_bots.md`, *Playbooks*.
- [x] `spec/empire.md` brought up to the code on tax, worker and scholar
      output, settler growth and wall damage.
- [x] Directives listed (`spec/ai_bots.md`, *Directives*). The 10% and 25%
      caps are placeholders.

**The game side** (`spec/ai_bots.md`, *What the game must gain*)

- [ ] Agent endpoints, idempotency and the per-bot rate limit (Auth Phase 8).
- [ ] The briefing (agent keys only) and the command catalog. The briefing
      needs the clan, orders, chat and letters, covert reports, revenges held
      against the ruler, score per cost and clock state.
- [ ] A marker on AI rulers, separate from `isBot`, and "spoken for" on bots
      reserved for a bot clan.
- [ ] Clan orders: issue, answer, upward requests and the revenge board, for
      humans and bots alike.
- [ ] Clan rules for bots: at most two in a human clan, no seat there, no
      petitions, first invitation wins, bot clans closed to humans.
- [ ] A rate limit on letters to an AI ruler, and a block button.
- [ ] Admin settings for the number of bots and bot clans at era launch
      (defaults 100 and 2), a read-only view of each bot, and an editor for
      each bot's character.

**The bot server** (a separate service)

- [ ] Scheduler with the three login modes, the action layer, directives, and
      the bot database with summarising and pruning.
- [ ] Housekeeping, economy and ranking playbooks with the rules chooser: a
      working bot with no LLM.
- [ ] Clan-member playbooks and recruiting.
- [ ] War playbooks: posture, supporting a striker, the revenge operation,
      appointments.
- [ ] Bot-clan leader playbooks, and founding the bot clans at era launch.
- [ ] The LLM chooser through OpenRouter, with budgets and the fallback
      ladder. This completes the playbook agent.
- [ ] Letters, the relationship note and grudges.
- [ ] Character: a voice and a set of numbers per bot; three defaults
      (friendly, neutral, angry) dealt a third each at random; read by the
      rules chooser as well as the LLM.
- [ ] The 79 playbooks as `.md` guides, and the guide agent.
- [ ] A sandbox run comparing models by score, to pick the model.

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
      exercised; this is a deploy decision, not a build.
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
      signed off. Its open questions are at the top of that file. Auth
      (`spec/auth.md`) is being done first and does not depend on it.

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
