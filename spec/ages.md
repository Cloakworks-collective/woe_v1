# War of Empires — Ages: per-age rules and switches

> **Status: SHELVED (2026-12-03). Not signed off, not scheduled, nothing built.**
> Authentication is being done first and on its own. Pick this up again by
> answering the open questions directly below.
>
> **The goal (DECIDED):** an admin can open a new age with different rules and
> different features switched on, and doing so — or deploying the code that
> makes it possible — changes nothing about an age already running or already
> sealed.
>
> How an age is *won* is `overview.md`. Who may sign in is `auth.md`; §7 below
> is the check that this plan asks nothing new of it.

---

## Open questions — to settle when this is picked up

1. **Sign-off on the model itself** (§2): a full frozen ruleset per age,
   switches that default to off, the age as the storage key.
2. May a drafted age be opened on a schedule, or only by pressing the button?
3. Is the ruleset of a running age public in full (the Codex shows it), or
   may an age keep some rules hidden?
4. Do mid-age amendments post a notice in the world chronicle?
5. Is the rule "a behaviour change that is not a bug fix must sit behind a
   switch" acceptable as a discipline, given the model cannot enforce it?
6. Parallel worlds (§6): wanted at all, and if so when?
7. Phase A1 converts ~184 constants across ~140 files. Do it before launch,
   while nothing is in production, or after?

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
- clan chat channels keyed by age (the public forum stays shared).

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
