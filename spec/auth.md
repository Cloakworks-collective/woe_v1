# War of Empires — Authentication

> **Status: phases 0–6 are built; see §9 for what is verified and what is
> still waiting on credentials.** Choices not marked **DECIDED** remain open
> to change.
>
> **DECIDED so far:** auth is rebuilt from scratch — no existing account, token
> or row needs to survive, and the database may be re-baselined. The provider
> is **Supabase Auth**. Apple sign-in is skipped. Agents may win the age.
>
> On sign-off, `architecture.md` (its *Auth* section still describes the
> retired per-empire realm token), `overview.md` and `clans.md` are updated in
> the same turn (§7 below).

---

## 1 · The recommendation in one screen

- **Supabase Auth for every human**, guests included. A guest is a Supabase
  anonymous user; "Save your kingdom" signs in with Google, Discord or an email
  code and the guest's empire is claimed by that account (§3).
- **Our own `accounts` table is the root of in-game identity.** Login
  identities hang off it; empires and purchases belong to it. Bots are accounts too, with no login identity at all.
- **Our own hashed API keys** for everything that is not a browser: the CLI,
  agents and operators. One table, three kinds.
- **A guest may touch only their own realm and the system.** Anything that
  reaches another player, or speaks in public, needs a verified account.
- **A guest has 72 hours** — the newcomer shield's own length. A kingdom still
  unsaved when it runs out is deleted.
- **The old model is retired whole**: the `woe_account` cookie, the `/enter`
  magic link, unauthenticated `POST /api/join`, and plaintext tokens.

### Why this and not the alternatives

| | Supabase Auth throughout (recommended) | Hybrid: own guests, Supabase to verify | Better Auth |
|---|---|---|---|
| Session security | Supabase's, with refresh rotation | ours to write and keep right | the library's, in our app |
| Guest abuse controls | built in: captcha hook and per-IP limits on anonymous sign-in | ours to build, with no shared memory between serverless instances | plugins, plus our own storage |
| Guest → verified | built in (identity linking) | ours to build | plugin |
| New infrastructure | none | none | a direct Postgres connection and its own tables |
| Cost | free tier covers roughly 50k monthly users, guests counted | same tier, guests not counted | free, no cap |
| Lock-in | highest | low | none |

The earlier draft recommended the hybrid because it changed the least. With a
clean slate that stops being a virtue, and what is left is that the hybrid
makes us write the three things most worth not writing: sessions, guest rate
limiting and account linking. Better Auth is a sound choice with no per-user
pricing; it loses here only because it adds a second database access path to
an app that speaks REST to Supabase and nothing else.

**Supabase Auth pricing** (checked 2026-12-03 against Supabase's billing docs):

| Plan | Price | Monthly active users included | Beyond that |
|---|---|---|---|
| Free | $0 | 50,000 | no overage is billed |
| Pro | $25 / month | 100,000 | $0.00325 per user |

- A monthly active user is a distinct user who signs in or refreshes a token
  in the billing cycle. Whether **anonymous** users count was not confirmed by
  the docs found; plan as though they do.
- Anonymous sign-ins are limited to 30 per hour per IP by default, and
  Supabase recommends a captcha (Turnstile or hCaptcha) on them.
- Free projects are paused after about a week of low database activity; paid
  plans never are. The game's tick writes constantly, so this bites only a
  dead world — but launch belongs on Pro regardless.

**Better Auth** is MIT-licensed and free at any scale; an optional paid
dashboard product exists and is not needed here.

---

## 2 · The identity model

```
Account                              accounts
├── Login identities                 Supabase auth.users + auth.identities
│   ├── anonymous (guest)
│   ├── Google
│   ├── Discord
│   └── email (one-time code)
├── API keys                         api_keys   (hashed; CLI)
├── Profile
│   └── Purchases                    purchases  (Charter, per age)
└── Empires — one per world / age    Player.accountId in the world document
```

- **Guest** = a human account whose `verified_at` is null. **Verified** = it is
  set, at the moment the first real identity is linked. That is the whole
  distinction.
- One account may link several identities; Google and Discord can both open it.
- The empire's name and race are chosen afresh each age. There is no public
  username: it existed for the forum, and the forum is gone (below).
- `verified_at` lives on our row, not only in the session, because API-key
  requests carry no Supabase session to read it from.
- **A human account's id is its Supabase user id.** The session token then
  names the account directly and no request pays a lookup to translate one
  into the other. Agent accounts, which have no Supabase user, get a generated
  id.

### The forum is gone (decided 2026-12-05)

The game no longer has a public forum of its own; the community lives on a
Discord server. `/forum`, its admin room, its moderation bans and the forum
name (`accounts.handle`) were deleted from the code. Migration
`0006_drop_forum.sql` (applied) dropped the `forum_threads`, `forum_posts` and
`forum_bans` tables, the `handle`, `handle_lower` and `is_admin` columns, and
the `forum:` side rows in `world_docs`. World chat was removed the same day. In-game talk is letters and the clan hall only; both
are part of the world document (`architecture.md`, *Social System*).

### Schema (fresh baseline)

```
accounts      id (= auth.users.id for humans) · kind (human | agent)
              · operator_id → operators (agents only)
              · verified_at · created_at · last_seen_at
operators     id · label · bot_cap · created_at · revoked_at
api_keys      id · key_hash · kind (player | agent | operator)
              · account_id | operator_id · created_at · last_used_at · revoked_at
purchases     id · account_id · product · era (number) · stripe_session_id (unique)
              · amount · created_at
world_docs    unchanged
```

Row-level security on, no policies: every read and write goes through the
server with the service role, as today. The migrations collapse into one new
baseline; `0001`'s normalized tables look unused and should be confirmed dead
before they are dropped.

---

## 3 · Human sign-in

### Methods at launch

| Method | Notes |
|---|---|
| Guest | Supabase anonymous sign-in, made when the founding form is submitted. The Turnstile bot check is **deferred** (DECIDED) — see §9 |
| Google | — |
| Discord | — |
| Email | a 6-digit code, not a link — a code survives being opened on another device. Needs a mail provider; Supabase's built-in sender is for testing only |
| Apple | skipped with iOS (**DECIDED**) |

### The screen

One card on `/login`, in the game's parchment-and-gold chrome. There is no
separate "log in" screen; a returning player uses the same buttons.

```
┌──────────────────────────────────────────────┐
│                 [castle crest]                │
│              Build your kingdom               │
│       Claim your land. Forge your empire.     │
│                                               │
│  ┌─────────────────────────────────────────┐ │
│  │        ⚔  Play instantly as guest        │ │   primary
│  └─────────────────────────────────────────┘ │
│  ──── or sign in to keep your realm ────      │
│  [ G   Continue with Google              ]    │
│  [ ◆   Continue with Discord             ]    │
│  [ ✉   Continue with email               ]    │
│                                               │
│   Free to play · No download · 👁 Spectate    │
└──────────────────────────────────────────────┘
```

### The flow

```
ad / video link
  └─► /login ─ "Play instantly as guest"            no form
        └─► founding: name pre-rolled, pick a race    the first real decision
              └─► the realm · Regent's Charges · 72h shield
                    └─► "Save your kingdom" — Google / Discord / email
                          └─► verified: full multiplayer
```

Signing in with no empire this age lands on the founding step.

### Saving a kingdom: claim, don't link

"Save your kingdom" is an ordinary sign-in, followed by a claim:

1. The save page, rendered for the guest, sets a short-lived signed cookie
   naming the guest account (`AUTH_COOKIE_SECRET`, 15 minutes).
2. The player signs in with Google, Discord or an email code. This creates a
   real account or opens an existing one — the same call either way.
3. On return the server reads the cookie and moves the guest's empire to the
   signed-in account, as an internal command. The guest account is deleted.

If the signed-in account **already rules an empire this age**, the player
chooses which to keep; the other is abandoned. One empire per account per age
stands.

Supabase can instead *link* an identity to the anonymous user in place. That
is refused whenever the identity already has an account, so linking needs this
claim path as its fallback anyway. A guest owns nothing but an empire — no
purchases or keys — so the claim alone covers both cases with one
code path. Linking a second provider to an existing account (Google *and*
Discord) is deferred.

### Where the auth calls run

- **Sign-in calls are made from the browser**, not from server actions.
  Supabase limits anonymous sign-ins and email codes per IP; called from the
  server, every player shares the deployment's addresses and one busy hour
  locks out all guests.
- **No anonymous user exists until the founding form is submitted.** "Play
  instantly" opens the founding step; the bot check, the anonymous sign-in and
  the founding happen together on submit. A visitor who bounces leaves nothing
  behind and is never a billable user.
- **`middleware.ts` refreshes the session** on each request (Next 15), and the
  server verifies the token locally rather than calling Supabase per page.
  This needs the project on asymmetric signing keys — to confirm in the
  dashboard.
- **One seam.** Everything that asks "who is this" goes through one function
  returning `{ accountId, kind, verified }` — from a Supabase session, an API
  key, or the dev bypass. About sixteen files call the current helpers; they
  change once, and tests stub the seam.

### Local development

With no Supabase keys, `/login` offers a dev-only "enter as…" backed by a
plain cookie, refused outright when `NODE_ENV` is production. `pnpm dev` keeps
working with zero setup; nothing about it ships.

---

## 4 · Guests

**The rule: a guest may do anything that touches only their own realm and the
system.** It is enforced as an allowlist of commands in the pipeline (default
deny, the same shape as `ALLOWED_AFTER_VICTORY`), so a command added later is
closed to guests until someone opens it.

| | Guest | Verified |
|---|---|---|
| Build, repair, train, research, assign workers, set tax, bank | yes | yes |
| Black Market, both sides | yes | yes |
| Regent's Charges, the manual, the Codex | yes | yes |
| Read rankings, annals | yes | yes |
| Scout, spy, attack | no | yes |
| Bazaar — buying or sending caravans | no | yes |
| Clans, aid | no | yes |
| Clan chat, DMs | no | yes |
| Royal Charter | no | yes |
| API keys (CLI) | no | yes |
| Listed on the ladder; eligible for the crown | no | yes |

Buying from the Bazaar is closed as well as selling: gold is plentiful, so a
guest alt buying its owner's caravans at the top of the band is a gold
transfer.

**Unlisted.** A guest empire does not appear on the ladder or in target
lists, so nobody is ranked against a throwaway.

**One number: a guest has 72 hours.** It is the newcomer shield's own length
(`NEWCOMER_SHIELD_HOURS`), measured from founding, so there is no second
constant to keep in step.

- Saved inside the window → an ordinary empire, listed, with whatever is left
  of its shield. Saving does not restart or extend it.
- Still a guest when it ends → the kingdom is **deleted**, empire and
  anonymous user both.

The deadline is a fairness rule, not only a funnel one. A guest is unlisted
and cannot be struck, so a guest with no deadline could grow in perfect safety
for weeks and then step onto the ladder fully built.

An earlier draft froze the kingdom at 72 hours and kept it 7 more days. That
bought a second chance for a kingdom that is three days old at most, at the
price of a second number, a dormant state in the tick, and a player waking on
day nine with no shield left. Starting again costs them less than that.

**How it is enforced.** The pipeline is pure and replays on conflict, so it
cannot ask Supabase anything. The empire carries its own `guest` flag in the
world document, set at founding and cleared by the claim. Deletion is two
steps: the tick removes the expired empire, and a sweep after the commit
deletes anonymous Supabase users with no empire. The length of the window is
a balance number (`balance.ts` §1), and the user's to set.

**Save prompts**: when the Regent's Charges are completed; a standing banner
("Unsaved kingdom — 41h left, then it is gone"); and on any blocked action, in place of the
refusal.

**Why the limits matter beyond fairness.** Every empire is in the one world
document and is walked on every tick, so unbounded guest creation is a
denial-of-service on the world. Three things bound it: the Turnstile check and
Supabase's per-IP limit on anonymous sign-ins, the purge, and closing
`POST /api/join` — the one way to found an empire today without a browser.

---

## 5 · API keys — the CLI, agents and operators

Every non-browser credential is a row in `api_keys`. Only the SHA-256 hash is
stored; the key is shown once, at creation.

| Kind | Prefix | Issued | Opens |
|---|---|---|---|
| Player | `woe_` | by a verified player, from the Command View ("Rule from the terminal") | their own empire, over the same `cmd:*` pipeline and read endpoints as the browser |
| Agent | `woe_agent_` | by the game, when a bot empire is founded | that bot's empire and its briefing |
| Operator | `woe_op_` | by the admin, on the admin page | found, retire and list its own bots — nothing else |

- **No key signs in to the web UI.** Keys are bearer credentials for the API
  and nothing more; the browser session is always Supabase's.
- **The CLI** takes a key with `woe login <key>` and founds its empire through
  the API with that key. `woe join` as an unauthenticated founding is retired.
- A player may hold several keys, and revoke or reissue any of them.

### Agents

```
admin page ──► operator key ──► bot server environment
bot server ──► POST /api/agents {name, race [, botId]}   Bearer woe_op_…
           ◄── { botId, agentToken }
bot server ──► GET  /api/briefing?since=<tick>           Bearer woe_agent_…
           ──► POST /api/cmd/attack                      Bearer woe_agent_…
                                                         Idempotency-Key: <unique>
```

Endpoint names are placeholders. The model-provider key lives only on the bot
server; the game never sees it.

- **A bot is an account** of kind `agent`, owned by an operator, with no login
  identity. It persists across ages; passing its `botId` re-founds the same
  bot in a new age with the same token.
- **Revocation is checked at use.** An agent key works only while its own row
  and its operator's are unrevoked, so revoking the operator disables every
  bot it founded with no fan-out.
- **Idempotency keys and the per-bot rate counter live in the world
  document**, beside the empire. A command that loses the compare-and-swap is
  replayed; a store outside that commit could record a command that never
  landed, or miss one that did.
- Command counts and last-seen are recorded for the admin page.
- **An agent is a player.** It is marked `isAgent` so everyone can see it is
  an AI ruler, and takes the ordinary rules except where the table below says
  otherwise. (There are no seeded empires: the dev seed and its `isBot` flag
  were removed on 2026-12-05.)

**Agents play by the ordinary rules, and may win the age (DECIDED).** An
agent empire is ranked, accrues the hold-clocks and can take the crown like
any other; stopping one is the players' problem. What an agent may or may not
do *in the game* — the Bazaar, clans, aid, a label on the ladder — is
gameplay, and out of scope for this document. Only the credential questions
are settled here:

| Question | Recommendation |
|---|---|
| Bots per operator | Capped on the operator row (`bot_cap`) |
| Retire | The key is revoked and the empire stands unmanned until the age ends, like any ruler who stops playing |
| Briefing and catalog | The catalog is public; the briefing is open to agent keys only, each for its own empire (DECIDED, `ai_bots.md`) |
| Who may be an operator | The admin only. The tables do not assume it |
| Watching a bot | A read-only variant of the admin console's impersonation, which today is read-write |

---

## 6 · Internal commands — DONE

`runCommand` trusts its caller: it is how a verified payment becomes a Charter
and how a founding lands. The two client doors — the form action and
`POST /api/cmd/[name]` — used to pass it whatever name the client sent, so any
signed-in player could issue `grantCharter` and take the Royal Charter free.

Both doors now go through `runClientCommand`, which refuses
`INTERNAL_COMMANDS` (`createEmpire`, `grantCharter`, `syncPlayer`) for every
credential. `dismissOnboarding` and `finishTour` stay open: waiving the
charges and closing the tour are the player's own to do. Pinned by
`lib/server/internalCommands.test.ts`, which also scans both call sites.

---

## 7 · Worlds and ages

Per-age rules, feature switches and the path to parallel worlds are
`ages.md`, which is **shelved**. This plan is built first and depends on
nothing in it. Its §7 checks every piece of this plan against that one, so
that auth is not redone when it is picked up; the summary:

- **Accounts, sign-in, sessions and API keys are global** and know nothing of
  ages. Which age a request means is a separate question from who is asking.
- **Everything per-age is already on the empire or in the age's own data**:
  the link to the account, the `guest` flag, and the length of the guest
  window, which is a rule and so comes from the age's ruleset.
- **What a guest may do is code, not a rule.** The allowlist is a security
  boundary and is deliberately not tunable per age. Whether guests may play
  at all is a per-age switch.
- **`purchases` is keyed by era number**, which is what an age's number will
  be. No `ages` table is created here.

An age turning wipes every empire, guests included. Accounts, keys
and purchase history persist; agents are re-founded by their operator.

---

## 7a · What changes elsewhere

- **Victory (`overview.md`)** — one line: guest empires are unlisted, so they
  are never #1. Agents are ranked and may win; the crown rule is otherwise
  unchanged.
- **The Charter (`clans.md`)** — recorded in `purchases` against the account,
  which closes that file's standing TBD. It remains a per-age purchase; the
  empire's `premium` flag is set from the purchase row for the current age.
- **Architecture (`architecture.md`)** — the *Auth* section, the read-endpoint
  table (`/api/join` goes), and the security list.
- **Admin** — impersonation is unaffected; it sits above the session.

---

## 8 · Gaps found, and how the plan closes them

| # | Gap | Resolution |
|---|---|---|
| 1 | Per-IP limits would see the server, not the player | sign-in calls run in the browser (§3) |
| 2 | "Play as guest" would mint a user for every bounce | no user until the founding form is submitted (§3) |
| 3 | Identity linking fails when the identity already has an account | claim instead of link, one path (§3) |
| 4 | Translating a Supabase user to an account costs a lookup per request | the account id *is* the user id (§2) |
| 5 | Checking the session with Supabase costs a network call per page | local token verification; needs asymmetric keys |
| 6 | The pure pipeline cannot know who is verified | a `guest` flag on the empire, mirrored at founding and claim (§4) |
| 7 | Purging an empire leaves its anonymous user behind | post-commit sweep (§4) |
| 8 | Turning the captcha on applies it to email sign-in too | the email form carries the same check |
| 9 | The Charter is bought against the empire id | Stripe's reference becomes the account id; grant flows from `purchases` (§7) |
| 10 | `pnpm dev` with no keys has no login | dev bypass behind the same seam (§3) |
| 11 | Preview deployments get new hostnames | wildcard redirect URL in Supabase; Turnstile hostnames listed — to verify on first preview |
| 12 | Signing out as a guest destroys the kingdom | the sign-out control warns and offers the save instead |
| 13 | A guest who loses their cookies loses the realm | accepted; the banner says so |
| 14 | Verification does not stop multi-accounting, only prices it | accepted; out of scope here |

### Still open

- Email at launch, or after Google and Discord? It is its own step below and
  can slip without blocking anything.
- Whether anonymous users are billed as monthly active users — unconfirmed.
  The plan does not depend on the answer; gap 2 keeps the number small either
  way.
- Supabase's per-IP limit has one public report of letting more through than
  configured. The captcha is the real control; the limit is a second line.

---

## 9 · Build plan and status

As of 2026-12-03. "Built" means written, typechecked and covered by tests;
"verified" says what was actually exercised.

| Phase | Delivers | Status |
|---|---|---|
| **0 · Close the hole** | internal commands refused at both client doors (§6) | **Built and verified** in the browser and by `internalCommands.test.ts` |
| **1 · Foundations** | migration `0005_auth.sql`; session clients; `middleware.ts`; the identity seam; dev bypass | **Built and live.** The migration was applied to the Supabase project on 2026-12-03 |
| **2 · Guests** | the `/login` card; guest founding; the `guest` flag; the allowlist; unlisting | **Built and verified against the live project**: anonymous sign-in, founding, the banner, unlisting, refusals |
| **3 · Save your kingdom** | the sign-in buttons; the claim; `/save`; sign-out | **Built.** The claim is verified end to end with the dev stand-in. Google and Discord are **untested** — no provider credentials exist yet |
| **4 · The clock** | deletion when the shield lapses; the sweep; the countdown banner | **Built and verified against the live project**, sweep included: an expired guest's account row and anonymous user were both removed |
| **5 · Email** | one-time-code sign-in | **Built, untested.** Supabase's default email carries a link, not a code; the template must be changed to show the code |
| **6 · API keys** | hashed keys; the key panel; CLI `link`/`join`; plugin docs; `/enter` and unauthenticated `/api/join` removed | **Built and verified** in zero-setup dev |
| **7 · Purchases** | Stripe keyed to the account; Charter granted from `purchases` | Table exists; **not built**. Guests are already turned away from checkout |
| **Before advertising** | the Turnstile bot check (`todo.md`) | Deferred by decision |
| **8 · Agents** | operator keys on the admin page; `/api/agents`; briefing; idempotency; per-bot limit; read-only admin view | Key kinds, operator revocation and the stores exist and are tested; **endpoints and admin UI not built** |

### Where the build departed from the plan

- **A forward migration, not a collapsed baseline.** `0005_auth.sql` drops and
  recreates the account and forum tables and leaves `world_docs` alone.
  Collapsing 0001–0005 into one file is cosmetic and can happen any time
  before launch.
- **No new secret is required.** The claim cookie's signing key is derived
  from the service-role key unless `AUTH_COOKIE_SECRET` is set.
- **The keep-one choice is not built.** When the account a guest signs in to
  already rules an empire this age, that empire stays, the guest's kingdom is
  left to lapse with its shield, and the player is told so. Offering the
  choice is still open.
- **Sign-in return runs in the browser.** `/auth/callback` is a client page
  that lets the Supabase client trade the code for a session, then calls the
  server — the same reason every other sign-in call is made there.

### Known gaps

- A session token outlives its user by up to an hour. The founding form
  therefore asks Supabase whether the user still exists before reusing a
  session; nothing else re-checks, so a deleted guest's open tab keeps
  rendering until the token lapses. It can do nothing — its empire is gone.

- A provider that is not switched on in Supabase sends the player to
  Supabase's own bare error page; the button cannot know in advance.
- Founding into a world whose clock is far behind gives a shield measured
  from a stale turn, so a long catch-up can expire a guest at once. In
  production the cron keeps the clock current.
- The admin console does not yet mark guest empires, and shows their score
  as 0.
- Session refresh in `middleware.ts` calls Supabase from the server when a
  token has expired; at very large scale that is subject to per-IP limits.

### Needed from the user

| For | What |
|---|---|
| Google sign-in | a Google OAuth client, with `https://jmidtuoxclntwluygiab.supabase.co/auth/v1/callback` as its redirect URI |
| Discord sign-in | a Discord application with the same redirect URI |
| Email at launch | a mail provider's SMTP credentials; Supabase's built-in sender is enough to test with |
| Before advertising | a Cloudflare Turnstile site key and secret |
| Launch | the Pro plan |
