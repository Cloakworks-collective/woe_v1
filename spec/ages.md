# War of Empires — Ages: per-age rules and switches

> **Status: BUILT (2026-12-06) — per-age numbers.** Rules as data, the ages
> table, the admin's age screens, the Codex section and the late joiner's head
> start are in; §14 says how it was built and where it departs from the plan
> below. Switches (§4) and per-age code (§11) are not built, by decision.
>
> **The goal (DECIDED):** an admin can open a new age with different rules and
> different features switched on, and doing so — or deploying the code that
> makes it possible — changes nothing about an age already running or already
> sealed.
>
> How an age is *won* is `overview.md`. Who may sign in is `auth.md`; §7 below
> is the check that this plan asks nothing new of it.

---

## Decided 2026-12-05

- **Numbers now, code later.** Only per-age *numbers* are being built: when
  the admin opens a new age they go through the parameters, change what they
  want, and open it. That is §3 and the drafting half of §5.
- **Switches (§4) are not being built now.** A code change meant for a new
  age only is handled as in §11 until that stops being enough.
- **Turn length is fixed** at 10 minutes for every age. It is not a knob.
- **There is no era peace** (removed 2026-12-05). The newcomer shield
  (`NEWCOMER_SHIELD_HOURS`, 72h) is the only opening protection; everyone who
  founds on day one is shielded together. The shield is the opening knob.
  A guest's life stays tied to it (`auth.md`): a guest is unlisted and
  untouchable, so it must not outlive the shield.
- **Parallel worlds may happen.** The admin decides, and may run one age at a
  time. The world is keyed by age. As built, one ruleset is in force per
  PROCESS (§14): a second world running at once is a second deployment
  (§11, option 3), not a second ruleset in one server.
- **Fixed shapes, never knobs:** turn length (and so the day and the hour),
  the top building and research levels, the three troop tiers, the Wonder's
  top level. Changing one is a code change (`FIXED_RULES` in
  `lib/constants/rules.ts`).
- **The knobs live in `/admin`, per age** (§12). Opening an age is a set of
  steps there: name it, go through the knobs, confirm.
- **An open age can still be changed**, with a warning that it has started.
  It is not locked: a game-ending mistake in a number must be fixable without
  ending the age. Every such change is an amendment (§3): logged with who,
  when, old, new and why, and shown in that age's Codex.
- **The admin can delete an age** (§12), behind two warnings and the age's
  name typed out.
- **Three troop tiers, always.** Not a knob.
- **Rules that are code stay code** (clan-war scoring, loot by mode, phase
  order, scatter order, starvation). They are not knobs.
- **A late joiner gets a head start** scaled to how many days late they are:
  more people and more resources than a day-one start, less than they would
  have had by playing. Wanted; the formula is proposed in §13 and its numbers
  are not chosen.

## Open questions

Settled by building: the model (a full frozen ruleset per age, the age as the
storage key), parallel worlds (allowed, as separate deployments), and when to
convert (done before launch). Still open:

1. May a drafted age be opened on a schedule, or only by pressing the button?
   (Built: by the button.)
2. Is the whole ruleset public? (Built: the Codex shows every rule set apart
   from the defaults, and every amendment with its reason.)
3. Should an amendment also post a notice in the world chronicle? (Built: no;
   it shows in the Codex.)

---

## 1 · Where we are today

- **An admin can already turn the age.** "Close the Age" on `/admin` runs
  `eraReset`: the annals are sealed and a fresh world is seeded.
- **Rules are compiled in.** About 184 tunables live in `balance.ts`,
  `battleBalance.ts` and `covertBalance.ts`, imported by name across roughly
  140 files. Changing one is a deploy, and a deploy changes the age that is
  running at that moment.
- **The Balance Workbench edits nothing.** It previews and exports a diff that
  no code reads.
- **There are no feature switches.** Every page and command exists in every
  age.
- **There is one world**, stored under the fixed row id `main`.

So today "a new age with different rules" means: edit the constants, deploy,
and close the age in the same breath — and nothing stops the deploy landing on
a live age first.

---

## 2 · The model

```
Age                                  ages  (its own table, outside the world document)
├── id, number, name, status         draft → open → ended → sealed
├── rules                            the COMPLETE ruleset, frozen when the age opens
├── features                         the switches, frozen when the age opens
├── amendments                       audited, deliberate changes after opening
└── world                            the world document, stored under the age's id
```

Three ideas carry the whole design.

**1. An age owns a complete copy of its rules.** When an age opens, every
tunable is resolved to a value and the full set is stored with the age — not a
diff against the defaults. A diff would still move whenever the defaults did.
With a full copy, `balance.ts` stops being "the rules" and becomes **the
defaults the next age starts from**.

**2. A switch that an age does not have is off.** Every new mechanic or screen
ships behind a named switch. An age's switches are frozen when it opens, so
code deployed afterwards is dark for it automatically, without anyone
remembering to turn it off.

**3. The age is the unit of storage.** The world document is keyed by the
age's id rather than `main`. That costs almost nothing now and is the one
thing that would be painful to retrofit; it is also what parallel worlds would
need (§6).

### What this does and does not protect

| A deploy that… | Running age | Sealed age |
|---|---|---|
| changes a default number | untouched | untouched |
| adds a mechanic or screen behind a switch | untouched — the switch is off | untouched |
| fixes a bug in ungated engine code | **gets the fix** | untouched |
| changes ungated behaviour on purpose | **changes** | untouched |

The last row is the one the model cannot prevent, only forbid: **a behaviour
change that is not a bug fix must sit behind a switch.** Rules are data and
can be pinned; code cannot. Pinning code as well would mean one deployment per
age, with every fix back-ported to each — rejected, because the usual state is
one live age, and a fix reaching it is wanted.

---

## 3 · The ruleset

- **Shape.** One plain JSON object holding every export of the three balance
  files, plus a schema version. The files already forbid functions ("pure data
  only"), so it serialises as it stands; a test round-trips it to prove that.
- **One shape, three users.** The same object is what the Workbench edits,
  what an age stores, and the overlay the planned balance harnesses want
  (`tuning_todo.md` §1.1).
- **Immutable once open**, and therefore cached in memory by age id for the
  life of the process. Kept out of the world document, which is rewritten on
  every save.
- **Amendments.** A number may still be changed mid-age — a broken constant
  should not need an age to fix. It is a deliberate admin action, recorded
  with who, when, the old and new value and a reason, and shown in that age's
  Codex. It is never a side effect of a deploy.
- **Rules outlive the code that wrote them.** When a constant is renamed,
  split or removed, a `normalizeRules` step upgrades older rulesets on load,
  as `normalizePlayer` does for saves. A constant the ruleset simply lacks
  falls back to the compiled default — so **a new constant's default must
  reproduce the behaviour from before it existed**, or belong to a switch.

### How the engine reads it

The engine keeps importing by name; what the names point at changes.

- Each exported table becomes a live view onto the **active ruleset**. The 66
  bare-number exports cannot be views and move inside tables or behind an
  accessor.
- The active ruleset is set once at each entry point — a command, a tick, a
  page or API read — and is scoped to that request, so two requests for
  different ages in one server instance cannot see each other's rules.
- With nothing set, the compiled defaults apply. The test suite and `pnpm sim`
  therefore run unchanged, and passing unchanged is the proof the conversion
  altered no number.
- The curve helpers in `derived.ts` stay the single place each curve is
  evaluated; they read the active ruleset like everything else.
- **The browser needs it too.** Eight client components import constants. The
  game layout hands them the age's ruleset, or they would display the
  defaults while the server charged the age's numbers.

The engine's purity claim is unaffected: the ruleset is an immutable input,
so a command replayed after a write conflict reads the same rules.

---

## 4 · Switches

A registry (`lib/constants/features.ts`) lists every switch: its key, what it
does, and its default **for a new age**. An age stores only the switches it
was opened with.

A switch gates all four layers, or it is not a switch:

| Layer | When off |
|---|---|
| Navigation | the entry is not shown |
| Page | the route is a 404 |
| Command | the pipeline refuses it — hiding a button is not enough |
| Tick | the step does not run |

- A switch may carry a value, not only on/off, where a screen has variants.
- New art, new screens and new mechanics still need code and a deploy. What
  the switch buys is that the deploy is safe to make while an age is running.
- Retiring a switch: once no live age has it off, the gate is deleted and the
  feature is simply part of the game.

Candidates from what exists or is planned: the battle replay theater, the
isometric settlement view, the Black Market, clan Works, guest play (§7).

---

## 5 · The admin's side

**Drafting the next age.** The Workbench stops being a preview. Its edits
build a draft: a name, a ruleset (the current defaults with the edits
applied) and a set of switches from the registry. The draft can be saved,
reopened and compared against the running age.

**Opening it.** "Close the age and open the next" does what `eraReset` does
now, and additionally stores the resolved ruleset and switches on the new age
and seeds its world from them. The era name still defaults to the winner's;
the admin may set another.

**The Codex follows the age.** `/almanac` shows the open age's rules, marks
what differs from the defaults, and lists amendments. A sealed age keeps its
ruleset with its annals, so the history books can say what the rules were.

**Text that quotes numbers.** The Field Manual, tooltips and the plugin's
rules digest state some numbers in prose. Under a changed ruleset those lie.
They need an audit, and the plugin should read rules from the game rather
than carry a copy — the catalog endpoint in `auth.md` §5 is that source.

---

## 6 · Parallel worlds — allowed for, not built

The design does not assume one live age. Two could be open at once, each with
its own rules, because the age is the storage key and the ruleset is scoped
per request. What would still have to be built:

- a way to say which age a request means — a URL segment or a cookie in the
  browser, a header for API keys;
- an age picker after sign-in;
- the tick and the cron looping over every open age;
- the in-memory world cache keyed by age;
- clan chat channels keyed by age.

None of it is in this plan's phases. Until it is built, "the open age" is
unambiguous and no request needs to name one.

---

## 7 · The fit with `auth.md`

Nothing in the auth plan has to be redone. Checked point by point:

| Auth piece | Per-age? | Fit |
|---|---|---|
| Accounts, sign-in methods, sessions | no — global | untouched by ages |
| API keys | no — they name an account | which age a request means is a separate, later header (§6) |
| Empire ↔ account | yes | already inside the age's world document |
| The `guest` flag | yes | already on the empire |
| The guest window (72h) | yes | it reuses the newcomer shield's length, which is a rule — so it comes from the age's ruleset with no new plumbing |
| What a guest may do | no | an allowlist in code. It is a security boundary, not a tunable, and is deliberately not in the ruleset |
| Whether guests may play at all | yes | a switch (`guestPlay`) — an invitation-only age turns it off |
| Purchases | yes | `auth.md` keys them by era number, which is an age's `number` — no change needed when ages are built |
| Agents | yes | an operator founds a bot in a named age, defaulting to the open one; the account and key are global |
| Sweep of stale anonymous users | — | "has no empire in any live age" |
| Opening and amending ages | — | admin-only, through the existing admin gate |

**Auth depends on nothing here.** It is built first and alone, with no `ages`
table; this plan adds that table when it is picked up.

---

## 8 · Gaps and risks

| # | Gap | Resolution |
|---|---|---|
| 1 | Ungated code changes reach a running age | the rule in §2; reviewed at each change, not enforceable by the model |
| 2 | Live views on hot paths may slow the tick, which walks every empire | measure after conversion; hot loops read the ruleset once |
| 3 | The Workbench catalog describes curves and scalars, not the ~100 tables | tables are edited as JSON in the draft at first; the catalog grows as needed |
| 4 | A ruleset from an older code version meets newer code | `normalizeRules`, plus a kept fixture of an old ruleset that must still load |
| 5 | The single-writer world service loads the world on its own | it must load the age's ruleset the same way |
| 6 | Prose that quotes numbers | audit (§5) |
| 7 | An amendment mid-age changes the game under players | audited and shown in the Codex; whether to announce it is the admin's call |

---

## 9 · Build plan

| Phase | Delivers | Verified by |
|---|---|---|
| **A1 · Rules as data** | the `Ruleset` type; a resolver that builds the full set from the compiled files; JSON round-trip; the request-scoped active ruleset; constants converted to live views | every existing test and `pnpm sim` pass unchanged |
| **A2 · Ages** | the `ages` table; the world stored under the age id; rules and switches frozen at opening; entry points set the active ruleset; the client receives it | open an age with one changed number — it charges and displays the new value; change the default and redeploy — the age does not move |
| **A3 · Switches** | the registry; gates at navigation, page, command and tick | a switch off in the running age hides, 404s and refuses; on in a new age it works |
| **A4 · The admin's side** | drafts from the Workbench; open-next; amendments with their log; the Codex per age; sealed ages keep their rules | draft, open, amend, and read all three back in the Codex |
| **A5 · Parallel worlds** | §6 | not scheduled |

A1 touches the most files and changes no behaviour; it is the right thing to
do while nothing is in production. A2 onward is small by comparison.

---

## 10 · Audit of the codebase (2026-12-05)

A pattern sweep, not a line-by-line read: every line with a numeric literal
was listed and its context read. A rule written without a number (a
hard-coded race or building check) would not show.

### What there is to tune

| Where | Count | State |
|---|---|---|
| `balance.ts` | 119 exports (50 bare numbers, the rest tables and curves) | already data |
| `battleBalance.ts` | 53 exports (12 bare numbers) | already data |
| `covertBalance.ts` | 12 exports (4 bare numbers) | already data |
| Engine code (`lib/engine`, `buildings.ts`) | 8 named + 17 inline rule numbers | **buried in code** |
| Server and pages | about 30 rule numbers | **buried in code** |
| World seed (`seedWorld`, `seedBot`) | about 40 numbers | gone: a new world is empty (2026-12-05) |
| Prose (guide, descriptions, exam, tooltips, server messages) | about 200 literal numbers | **will lie** under a changed ruleset |

Read by: 31 engine files, 12 server files, 37 pages, 30 components, 18 bot
files, 8 scripts and 50 test files.

### Numbers that ignored their own constant (all seven fixed 2026-12-05)

Changing the constant would change the text and not the game, or the reverse.

| Place | Hard-coded | Constant it should read |
|---|---|---|
| `lib/engine/tick.ts:158` | unrest `0.75` | `UNREST.TAX_PENALTY`, `UNREST.PRODUCTION_PENALTY` |
| `lib/server/pipeline.ts:1049` | attack costs `10` turns | `ACTION_TURNS.ATTACK_COST` |
| `lib/server/clanCommands.ts:514,535` | clan bombard costs `10` turns | no constant yet |
| `lib/server/world.ts:54` | revenge window `18` hours | `REVENGE_WINDOW_HOURS` |
| `lib/engine/onboarding.ts:136` | wall quest says "+10%" | `WALL_EDGE.BASE` (0.5) |
| `components/TaxSlider.tsx:28` | `0.4` gold per civilian | `GOLD_PER_CIVILIAN_AT_FULL_TAX` (50) — to confirm |
| `lib/server/world.ts:235` | seed ore ask at 20 gold | above `MARKET_PRICE_MAX` (19) |

### Rule numbers buried in code (to move into the constants files)

- Max building level 10 and tier cap 3 (`buildings.ts:222,226`); the trainer
  level each tier needs (`commands.ts:80`); cost-band breakpoints 3 / 6 / 8
  (`buildings.ts:140`); the Engine Yard unlock ladder (`buildings.ts:161`).
- Opening quest rewards and thresholds (`onboarding.ts:53-142`).
- Scout turns cap at double the minimum (`scouting.ts:445`); a misread is one
  level out (`scouting.ts:224`); report reliability bands 100 / 85 / 70.
- Spy work assumes a level-10 guild and a fixed quadratic (`spying.ts:101`).
- Troop cost floor of 1% (`commands.ts:155`); the Steward retries with half
  (`steward.ts:198`); public strength bands (`reports.ts:112`).
- Clan work crack floor 0.5 (`clanCommands.ts:526`); 50 buildings per batch
  (`pipeline.ts:525`); letter length 800 (three copies).
- Clan orders: 2 agents per human clan, 6 letters a day to an agent, order
  life 1 day (max 3), 3 open asks each (`agentRules.ts`, three copies).
- Turn length written as a literal: `TickCountdown.tsx:11` (10),
  `ResourceBar.tsx:25` (6 per hour), `VacationGate.tsx:79` (144 per day).

### Deliberately not per-age

Rate limits, retry counts, cache lifetimes, key lengths, name lengths, page
sizes, catch-up caps and the guest allowlist are operational or security
limits. They stay compiled.

### Structural, not numeric

Max levels, the three troop tiers, the 16 × 5 research grid and the turn
length are shapes the art, the cron and the save format are built around. An
age that changes one needs code, so it is a switch (§4), not a ruleset entry.
**Open:** whether turn length is ever per-age (it is tied to the 10-minute
cron and to catch-up caps counted in ticks).

### What the model in §2 must also reach

- **Derived at module load:** `REVENGE_WINDOW_TICKS`,
  `VACATION_TICKS_PER_ERA`, `ORDER_MAX_TICKS` and the Workbench catalog are
  computed once when the file loads. They must be computed from the active
  ruleset instead.
- **The browser:** 7 client components import constants, and 4 more run
  engine functions in the browser (the two calculators, the tax panel, the
  recruit-hour picker).
- **One world everywhere:** `WORLD_ROW_ID = "main"`, the process caches,
  battle side rows keyed `battle:<id>` with no age in the key (and pruned
  across all ages), the world service, and `eraReset`, which has no place
  where a ruleset is chosen.
- **The Workbench** describes 19 curves and about 128 numbers of the ~184
  exports; its output is read by nothing.

### Done 2026-12-05

- **P0** — the seven mismatches are fixed.
- **P1** — the buried rule numbers are in the balance files: `MAX_BUILDING_LEVEL`,
  `MAX_TIERED_LEVEL`, `COST_BAND_TOP_LEVELS`, `TRAINER_LEVEL_FOR_TIER`,
  `TROOP_COST_FLOOR`, `BUILD_BATCH_MAX`, `ONBOARDING`, `STRENGTH_BANDS`,
  `CLAN_ORDERS`, `MESSAGE_MAX_CHARS` (fixed), `SCOUTING.TURNS_CAP_MULTIPLE`,
  `SCOUTING.TRUST_BANDS`, `ACTION_TURNS.CLAN_BOMBARD_COST`. Values unchanged.
- **P2** — about 360 literal numbers in the guide, descriptions, research
  blurbs, exam, command catalog, pages, tooltips and server messages now read
  their constant. Spelled-out figures became digits ("twice" → "2×").
  Where text and constant disagreed the constant won: starting resources on
  the login page (said 1,000, is 2,000), the caravan road (said 100 → 10
  turns, is 60 → 6), the sellsword cap (said a third, is 3 for every 7),
  vacation research (said a third, is 30%).

### Second pass — what an admin still cannot set (2026-12-05)

A logic read of the engine and the rule-bearing server code, not a number
sweep. About 300 findings; the ones that matter:

**Opening and ending an age**
- A new age opened with the peace already spent (`seedWorld` started at
  `ERA_PEACE_TICKS`). Resolved by removing the era peace altogether.
- `eraReset` has nowhere to choose a ruleset, and no age has a maximum length
  or an end other than a win or the admin's hand.
- `START` covers gold, resources, peasants, light footmen, stamina and
  buildings. Starting workers, other troops, specialists, research and banked
  stock are literal zeros in `newEmpire.ts`. A late joiner gets a day-one start.
- The seeded bots, clan and Bazaar asks were code; removed 2026-12-05.

**Time**
- Turn length is stated four times: `TURN_MINUTES`, `TURNS_PER_DAY`,
  `TICKS_PER_HOUR` (three independent literals) and the cron. `WAR.TRIBUTE_TURNS`
  is a raw 144. Hold clocks and chat limits are wall-clock and would not scale.

**Rules that are code, not numbers**
- What scores a clan war (only the attacker's kills of four troop kinds; a
  net lead), loot by attack mode, what revenge is exempt from, the battle's
  phase order and one-round verdict, the scatter order (farmers go first),
  all-or-nothing starvation, which research fields count for rank.
- Per-field research effect: `RESEARCH_EFFECT_PER_LEVEL` is honoured for two
  fields only; every other field reads the global `EFFECT_PER_LEVEL`, so an
  override there would silently do nothing.
- A covert mission's `level` is its unlock level, turn price and danger at once.

**Rule data outside the three balance files** (decided: the ruleset carries
these too, in phase A1): `WAR_FOUNDRY_LADDER` and the building id lists in
`buildings.ts`, `RESEARCH_FIELDS` (the `ranked` flags), `EXAM_PASS_MARK` and
`EXAM_REWARD`, `AGENT_RATE`, `DEFAULT_BOT_PLAN`, `CHARTER_PRICE_CENTS`.

**The same rule stated twice** — refactored to one definition each on
2026-12-05, with no change to play: the Wonder's top level (one constant, a
`wonderStorageNeed` helper, and a test that the cost, gate and levy tables
agree with it), the scout turn cap, the revenge window in ticks, the
production-line table, wall manning, the order kinds, the catch-up cap and the
calculators' clamps. **One visible change:** the sealed "Strongest Empires"
board now uses the same clan score as the live ladder and the victory clock
(members plus works); it used to leave the works out. What was found: Wonder max level (four ways),
clan score (the victory clock counts works, the sealed board does not), the
scout turn cap (`TURNS_CAP_MULTIPLE` and an implicit 2 in `scoutsNeeded`),
the revenge window in ticks (two files), `WITHDRAW_MULTIPLE` and
`AID_LEDGER_MULTIPLE`, the calculators' sandbox clamps.

**Met on the way, fixed 2026-12-05:** the unread `clanWar` field on the attack
check and the unread `ACTION_TURNS.REST_COST` are deleted (the refusal band
applying between warring clans is what `combat.md` says); the walls advisor
now states what the wall draws and would draw; the resource bar's spy-turn
notes state the real price.

### Order of work this implies

| Step | Work | Changes behaviour? |
|---|---|---|
| **P0** | fix the seven mismatches above | yes — they are bugs |
| **P1** | move the buried rule numbers into the constants files | no |
| **P2** | make prose read the constants (about 200 places; exam answers too) | no |
| **A1–A4** | the build plan in §9 | no, until an age is opened with changed rules |

P0–P2 are worth doing whether or not this plan is signed off.

---

## 11 · Code that differs between ages — viability (not built)

Asked 2026-12-05: can a later age run a different codebase against the same
sign-in and the same database? **Yes.** Three ways, cheapest first.

**1. Ages in sequence: merge at the boundary.** While one age runs at a time,
no second codebase is needed. Work meant for the next age sits on a branch;
it is deployed when the old age is closed and the new one opened. The running
age only ever receives bug fixes. Cost: discipline, and nothing else.

**2. Switches (§4).** Needed only if next-age code must be deployed while an
age is running.

**3. A second deployment.** A separate build of the code, on its own address,
with its own world row, sharing the Supabase project. It works because the
account side is already global (Supabase Auth, `accounts`, API keys,
operators) and an age's whole state is one document. What it requires:

- the world row keyed by age instead of `main`, and battle side rows carrying
  the age in their key (today one deployment's prune would delete the
  other's reports);
- the shared tables never changed in a way the older build cannot read —
  additive migrations only while two builds are live;
- one tick cron per deployment;
- sign-in on both addresses: sibling subdomains sharing the session cookie,
  or signing in once on each (the same account either way), and both
  addresses on the providers' redirect lists;
- every fix made twice while both are live.

The only part that is cheaper to do early is keying the world and battle rows
by age. It belongs in phase A2.

---

## 12 · The admin's age screens (decided 2026-12-05, not built)

Today `/admin` has one button, "Close the Age": it seals the running age
into the Annals and opens the next in the same press, with the compiled
rules and a name taken from the winner. There is no step between, nothing to
set, and no way to remove an age.

**Start a new age** — steps, in order; the last is the only one that acts.

1. **Name** the age.
2. **Opening** — newcomer shield, the starting empire (gold,
   resources, people, troops, buildings), bot plan.
3. **The knobs**, by area (economy, buildings, troops, research, battle,
   siege, espionage, market, clans, victory, scoring). Each shows the default
   and the last age's value, and marks what has been changed.
4. **Review** — only what differs from the defaults and from the last age.
5. **Open** — freezes the full ruleset on the age and seeds its world.

A draft can be saved and come back to. Starting from "the last age's rules"
or "the defaults" is a choice at step 1.

**Change a running age** — the same knob screens, opened on the live age,
under a standing warning that the age has started and players are living
under these rules. Each change asks for a reason and is logged as an
amendment. The opening knobs are shown but closed: the age has already opened.

**End an age** — seal it into the Annals. Separate from starting the next,
so an age can be ended and the next one prepared at leisure.

**Delete an age** — remove it as if it had not happened. That is: its world
(every empire, clan, order, letter and report), its battle rows, its
ruleset and amendment log, its entry in the Annals and its records, its
analytics rows, and any Charter purchases recorded against it. Accounts, sign-ins,
API keys and operators are not touched. It cannot be undone, so it takes three steps: a first
warning that lists what will be removed, a second that says it cannot be
undone, and then the age's name typed out. Deleting the age that is open
says so in both warnings. Ending the beta
without sealing it (`todo.md`) is this action.

---

## 13 · The late joiner's head start (proposed 2026-12-05, numbers not chosen)

Today everyone founds with `START`, whenever they arrive. Decided: a late
joiner gets more, scaled by days late, in people and in resources — a share
of what steady play would have built, never all of it.

```
days    = min(LATE_START.MAX_DAYS, whole days since the age opened)
people  = START people    + SHARE × days × PEOPLE_PER_DAY
gold    = START.GOLD      + SHARE × days × GOLD_PER_DAY
each    = START.RESOURCES_EACH + SHARE × days × RESOURCES_PER_DAY
```

- **`SHARE`** (0–1) is the whole idea in one number: how much of a steady
  player's growth is handed over. Below 1, playing always beats waiting.
- **`PEOPLE_PER_DAY`, `GOLD_PER_DAY`, `RESOURCES_PER_DAY`** describe that
  steady player. They should be measured, not guessed: run the bot sandbox and
  read what a middling rule-bot holds on day N.
- **`MAX_DAYS`** stops the grant growing for the whole age.
- **People arrive housed and guarded**: enough Hearthsteads and Muster Halls
  for them, and the garrison kept at the scatter line (`SCATTERING.TROOP_RATIO`),
  or the first dawn would scatter the gift.
- **Nothing else is given** — no buildings beyond housing, no research, no
  veterans. The opening charges still pay, so the tutorial still teaches.
- **Abuse — the farmed alt.** A second account made late, never played, is
  a sack of free goods for its owner to raid or rob once the newcomer shield
  drops. Proposed answer: **the grant is an endowment, not stock.**
  - The extra gold and resources sit in a separate purse, the Crown's
    Endowment. The realm's own spending (building, training, research,
    repairs) draws on it first.
  - Nothing else can reach it: it cannot be looted, stolen by spies, gifted,
    deposited in a clan vault, or sold at the Bazaar or the fence.
  - So it can only ever become buildings and troops in that one realm. An
    idle alt holds exactly what any day-one start holds, as today.
  - The extra people cannot be moved either; an idle realm's people are no
    prize to anyone.
  - Optional second lock, if wanted: the endowment is released in slices as
    the ruler completes the opening charges, so an account that never plays
    never holds it at all.
  - What it earns by spending the endowment (buildings, an army) counts for
    score, aid bands and everything else as normal.
- All five are knobs in the "Opening" step (§12). `SHARE: 0` is today's rule.

**Decided 2026-12-05:** the head start is people and resources only (with
the housing and garrison share the people need to exist), and it arrives as
the endowment described above.

**Measured 2026-12-05** — `pnpm bots:sim --bots 40 --clans 2 --clan-size 6
--days 30 --seed 1`, rule-only bots, one seed. Means over the 40:

| Day | People | of them troops | Settlers/day | Producer level | Gold in hand | Goods in hand (all four) |
|---|---|---|---|---|---|---|
| 0 | 100 | 20 | 18 | 0 | 5,000 | 8,000 |
| 5 | 210 | 80 | 36 | 3.6 | 462,000 | 367,000 |
| 10 | 370 | 145 | 49 | 6.4 | 489,000 | 1,155,000 |
| 15 | 547 | 211 | 56 | 7.7 | 815,000 | 2,451,000 |
| 20 | 733 | 288 | 62 | 9.0 | 1,760,000 | 4,005,000 |
| 25 | 896 | 362 | 66 | 9.5 | 8,167,000 | 7,769,000 |
| 30 | 1,020 | 419 | 68 | 9.8 | 23,570,000 | 13,201,000 |

Final population ran from 328 to 1,774 (median 925).

What it says:
- **People grow almost in a straight line**, about 31 a day. `PEOPLE_PER_DAY`
  can be read straight off it.
- **`START` gold and goods are small beside a single day's income** (a
  starting town taxes roughly 290,000 gold a day at the default rate). A late
  joiner is not short of coin for long; they are short of people and of the
  buildings the coin bought.
- **Gold and goods in hand are a poor baseline.** They leave out everything
  already spent on buildings, and they balloon after day 20 once the bots
  have little left to buy. Up to day 20 they run near 90,000 gold and 50,000
  of each resource a day.
- A truer baseline for the endowment is what the average town has
  **spent** by day N — measured next.

**Spent on buildings, measured 2026-12-06** (same run shape, after the era
peace and dev seed were removed; "goods" is wood + stone + ore together;
buildings beyond the starting set, at the prices in force):

| Day | People | Built: gold | Built: goods | Gold a day so far | Goods a day so far |
|---|---|---|---|---|---|
| 5 | 210 | 654,000 | 603,000 | 131,000 | 121,000 |
| 10 | 361 | 3,403,000 | 3,151,000 | 340,000 | 315,000 |
| 15 | 513 | 9,513,000 | 8,269,000 | 634,000 | 551,000 |
| 20 | 659 | 21,832,000 | 18,384,000 | 1,092,000 | 919,000 |
| 30 | 967 | 55,082,000 | 45,482,000 | 1,836,000 | 1,516,000 |

Spending is not linear: building prices climb level by level, so a steady
town spends more each day than the last. People stay nearly linear (~29 a
day). The formula in this section is linear in days, so the per-day figures
decide which part of the age it tracks: day-10 rates (~340,000 gold and
~105,000 of each resource a day) keep early joiners close and under-give late
ones; day-20 rates (~1.1M gold, ~300,000 each) do the reverse. `LATE_START`
still holds the earlier placeholders (90,000 gold, 50,000 each) with SHARE 0.
**USER: pick the figures and the share.**

---

## 14 · As built (2026-12-06)

**Rules as data** (`lib/constants/rules.ts`). A ruleset is every export of the
three balance files plus the Engine Yard ladder, minus `FIXED_RULES` and the
values derived from rules — 201 rules, about 21 KB of JSON. The engine still
imports rules by name; `applyRules` changes what the names hold:
- tables are rewritten **in place**, element by element, so every module that
  holds one sees the change and accessors survive;
- single numbers are `export let`, set through each balance file's
  `__set*Rule`, and derived values recomputed by its `__derive*`;
- text and limits a module computed from rules at load are rebuilt on every
  change (`rebuiltOnRules`, `onRulesChange`), and effect text inside rule
  tables is computed (`get does()`, `get desc()`) so it always states the
  numbers in force;
- comparisons ignore key order (Postgres reorders stored JSON);
- `normalizeRules` reads rulesets written by older code: renames carried
  (a kept fixture from 2026-12-05 must still load), unknown rules dropped,
  missing or wrong-kind ones filled from the defaults.

**One ruleset per process**, not per request as §3 planned: the same key twice
is a no-op, so every request pays one string compare. Safe because one age is
open at a time; a parallel world is its own deployment.

**Ages** (`lib/server/ages.ts`, migration 0007, applied 2026-12-06). Each age
row holds its status (draft, open, ended), its world row id, its full frozen
ruleset, a rules version, its amendments and, once ended, its Annals page. The
age that predates the table was adopted on first sight as an open age on the
`main` row; new ages write `world-<age id>`. Every `getWorld` first asks which
age is in play (the open one, else the most recently ended), points the store
at its row and puts its rules in force. With no age at all the game serves an
empty, closed stand-in that refuses every command and is never saved. Local
play without Supabase opens a first age by itself.

**Lifecycle** (`lib/server/ageLifecycle.ts`): open (a draft, refused while
another is open: freeze the rules, write a new empty world at tick 0), end
(freeze the world like a win, seal the Annals page — none for a beta), delete
(world row, its battle reports, its spectator snapshots, the age row; accounts
untouched). The old one-press "Close the age" is gone.

**The admin's side** (`/admin/ages`): the open age with End; Start a new age
(name, beta, start from the defaults or an earlier age's rules); a draft's
five steps — name, opening, the knobs by area, review (differences from the
defaults and from the last age), open; the open age's rules with the standing
"this age has started" warning, a reason required, and the opening rules
locked; the three-step delete. Areas and one-line notes come from the balance
files' section headers and doc comments (`scripts/ruleAreas.py`, kept complete
by a test). Tables are edited as JSON.

**Everywhere else the rules reach:** the browser (the root layout hands the
differences to `RulesInForce`), the bot server (the briefing carries them; a
session applies them first), the world service (re-read every minute), and
the Codex, which now opens with the age's own rules and its amendments.

**The late joiner's head start** (`LATE_START`, `grantLateStart`): built as
§13 says, off by default (`SHARE: 0`). The endowment is `Player.endowment`;
`worksGold`/`spendOnWorks*` draw it first for building, training, siege gear,
sellswords and repairs; the purse functions every trade, gift, deposit,
tribute and loot path uses never see it.

**Not built:** switches (§4); a maximum age length; an age opening on a
schedule. The bot server's founder still founds to the plan in the world's
meta, which an age now seeds from its `BOT_PLAN` rule.
