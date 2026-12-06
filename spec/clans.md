# War of Empires — Clans

Cooperative play: a shared Storage, four works, war, truce and alliance.
Rules in `lib/engine/clanOps.ts` (roster, works, storage, aid),
`lib/engine/clanPolitics.ts` (alliance, war, truce, revenges) and
`lib/engine/clanReports.ts` (shared reports, pinned notices). Every number is in
section 12 of `lib/constants/balance.ts`. Commands are in
`lib/server/clanCommands.ts`; what needs the whole world (notices, the hourly
turn) is in `lib/server/clanWorld.ts`.

---

## Size and leadership

The Clan Hall sets how many members a clan holds and how many Officers it seats.

| Hall | Members | Officers | Tax penalty felt | Cost |
|---|---|---|---|---|
| 1 | 4 | 0 | 100% | 50,000 gold (founding) |
| 2 | 8 | 1 | 83% | 500K gold + 250K each |
| 3 | 12 | 2 | 66% | 1.5M gold + 750K each |
| 4 | 16 | 3 | 50% | 3M gold + 1.5M each |

"Each" means that much wood, that much stone and that much ore.

| Seat | Count | May do |
|---|---|---|
| Leader | 1 | Everything; names the Vice and Officers; passes the leadership on |
| Vice-Leader | 1 | Admit, refuse, invite. War, truce, alliance. Pin notices. All an Officer may |
| Officer | by Hall | Raise and repair works. Remove plain members. Silence a member in chat |
| Member | the rest | Give, take, send aid, share reports, fight, bombard enemy works |

A clan saved under an older rule keeps members and officers over the new limits;
nobody is removed, and nobody is added until there is room.

**The gate.** A player petitions (`clanRequestJoin`); the Leader or Vice admits or
refuses (`clanAnswerRequest`). A refusal is permanent unless they later invite
(`clanInvite`), which lifts it.

**Churn.** Leaving or being removed (`clanLeave`, `clanKick`) forfeits deposits,
takes the member's shared reports with them, starts a 48-hour cooldown and counts
toward a limit of two departures per era. A clan left with no members is
dissolved and struck from every other clan's books.

---

## The four works

Paid from Clan Storage first. Whatever Storage cannot cover comes from the purse
of the leadership seat giving the order, loose goods before vaulted, and is
written to the ledger as a deposit. Repairs are paid the same way.

| Work | Levels | Gives | Cracked |
|---|---|---|---|
| Storage | 10 | the shared pool; gates the Wonder at 4 / 7 / 10 | holds less; contents stay, deposits refused |
| Hall | 4 | members, officer seats, tax shelter | less shelter; same member cap |
| Beacon | 3 | war grace, a wider watch | less of both; the free 6h stay |
| Wonder | 3 | cheaper war and research, lower levies, the victory clock | all shrink; under 70% no clock |

Every benefit scales with the work's health (`felt` in `clanOps.ts`).

### Clan Storage

| Level | Each resource | Gold | Cost: gold | Cost: each |
|---|---|---|---|---|
| 1 | 250K | 500K | 100K | 50K |
| 2 | 500K | 1M | 200K | 100K |
| 3 | 750K | 1.5M | 300K | 150K |
| 4 | 1M | 2M | 400K | 200K |
| 5 | 1.25M | 2.5M | 500K | 250K |
| 6 | 3M | 6M | 600K | 300K |
| 7 | 3.5M | 7M | 700K | 350K |
| 8 | 4M | 8M | 800K | 400K |
| 9 | 4.5M | 9M | 900K | 450K |
| 10 | 5M | 10M | 1M | 500K |

250K a level, doubled from level 6, and gold always double (`CLAN_STORAGE`).

- Only loose goods can be deposited.
- **The 3× rule.** `withdrawable = 3 × given − taken`, per resource. "Given"
  counts deposits, gifts sent, and what a member paid toward a work.
- **Withdrawal levy.** 20%, less 2% per Wonder level, burned. The amount that
  leaves Storage counts in full against the 3× allowance.

### Clan Wonder

| Level | War costs | Research | Gift levy | Withdrawal levy | Needs Storage | Cost |
|---|---|---|---|---|---|---|
| none | — | — | 50% | 20% | — | — |
| 1 | −10% | −2% | 35% | 18% | 4 | 1M gold + 500K each |
| 2 | −20% | −4% | 20% | 16% | 7 | 2.5M gold + 1.25M each |
| 3 | −30% | −6% | 5% | 14% | 10 | 5M gold + 2.5M each |

The clan victory clock needs Wonder 3 at 70% health or better
(`wonderHoldsClock`). Below that the clock pauses and does not reset.

### Clan Beacon

| Level | Grace | Members' watch | Cost |
|---|---|---|---|
| none | 6h | — | free |
| 1 | 12h | +10% | 400K gold + 200K each |
| 2 | 18h | +20% | 1M gold + 500K each |
| 3 | 24h | +30% | 2M gold + 1M each |

- **Grace** is per clan and guards that clan's own members: blows against them
  land at peacetime rates and their works cannot be bombarded until it is spent.
  It is measured from the declaration (`warIsHot`).
- **Watch** multiplies each member's own watch against scouts and spies and is
  not held to that watch's ceiling (`beaconWatch`, passed into `runCovertOp`).

---

## Moving goods

Everything lost is burned.

| Transfer | Lost | Limits |
|---|---|---|
| Withdrawal | 20 / 18 / 16 / 14% by Wonder | the 3× rule |
| Gift to a clanmate | 50 / 35 / 20 / 5% by Wonder | ±30% score band; the ledger 3× both ways |
| Gift to an ally's member | 50% | ±30% score band; daily and era limits below |

**Aid to an allied clan** (`giftToAlly`, `OUTSIDE_AID`):

- A sender's daily limit is 5,000 × the era day per resource, gold double.
- A ruler may be sent at most 2M per resource and 4M gold from outside their
  clan in an era, from everyone together.
- Both count what was sent, before the levy. What was received from a ruler who
  later joins the clan stays counted.

**Untrustworthy marks** add 1% per mark to what the marked *receive*, capped at
30%: the receiver's own marks on a withdrawal or a clanmate's gift; the
receiver's and their clan's on a gift from outside.

---

## Stances between clans

| Stance | Starts | Means | Ends |
|---|---|---|---|
| Neutral | default | nothing | — |
| Allied | Leader or Vice offers, the other accepts | no attacks or spies between members; shared presence, reports, aid | either side ends it; binds 24h more |
| At war | Leader or Vice declares | double damage, 100% loot, works bombardable, once grace is spent | a lead of 2,000 attacking kills, a truce that holds, or 72 quiet hours |
| Truce | two clans at war: one offers, one accepts | no blow for 24h, then one blow ends it | peace at 72h, or broken |

`strikeBar` is the one place that decides whether a blow between two clans may
land. The pipeline calls it for attacks, spy missions and clan bombardment.
Scouts are never stopped.

### Alliance

- At most 2 per clan (`ALLIANCE.MAX`); one that is ending still counts.
- Not with a clan you are at war with, not within 7 days of a war between the
  two, not while a revenge is owed between their members.
- War cannot be declared on an ally. End the alliance, wait 24 hours.
- Ending: reports and aid stop at once (`areAllied` false); the bar on striking
  holds for the notice (`swornPeace` true).

### War

- No limit on wars. Both clans record the war from the same tick.
- **The tally.** A clan's score is the enemy regulars its members kill in
  their OWN attacks (`recordWarKills`). What a defender kills is on nobody's
  tally. Mercenaries never count; recruits do. The first clan 2,000 ahead wins
  (`WAR.NET_REGULAR_KILLS_TO_WIN`). A bombardment adds nothing.
- **No winner.** A war with no blow for 72 hours, or a truce that holds, ends in
  peace: nothing on either record, no frozen clocks, no reparations. A truce,
  agreed or running, stops the 72-hour clock.
- **Winning** (`settleVictory` in `lib/server/clanWorld.ts`):
  - Who answers for the defeat: the losing clan's members, and anyone who left
    it within 24 hours before (`Clan.departed`, `losersOf`).
  - Each of them gives up 5% of their army's experience. The total is split
    equally among the winner's members.
  - The loser's victory clocks freeze for 48 hours.
  - It goes in the world news, in every member's notifications on both sides,
    and on each clan's roll of wars won and lost (`Clan.warHistory`, newest 10).
- **Reparations** (`lib/engine/clanReparations.ts`), held in the WINNER's books
  as `Clan.reparations`:
  - For 24 hours each payer hands over 20% of what their realm makes each turn:
    tax, and each harvest (food net of upkeep). No ceiling.
  - The share is of what was made this turn, or of what the realm made when the
    war was declared (`ClanWar.ratesAtStart`, written at the declaration and
    when a member joins), whichever is more. Idling workers saves nothing.
  - Taken from loose goods first, then the vault, never more than there is. It
    goes into the winner's Storage even when that is full.
  - Two defeats each run their own 24 hours.
  - Until a clan's last reparation ends: nobody may join it; a leave or a kick
    is queued (`Clan.pendingExits`, called off with `clanStay`) and happens in
    the hourly settle once it is paid; a payer's vacation is queued the same way.
- However a war ends: no new war between the two for 48 hours, no alliance for
  7 days (`closeWar`).

### Truce

| Stage | Length | Rule |
|---|---|---|
| Queued | until no revenge is owed; 72h at most | no new fight; rulers with a revenge between them may go on |
| Hard | hours 0–24 | no attack, spies or bombardment |
| Soft | hours 24–72 | a blow lands and breaks the truce; the ruler must confirm |
| Peace | hour 72 | the war ends: no winner, no spoils, no record |

- A spy mission in the soft stage breaks the truce only if a spy is caught.
- **Breaking it** (`breakTruce`, `breakTheTruce`): the war resumes; the breaker's
  clan forfeits its Beacon grace while the other's starts afresh; the clan takes
  1 mark and the ruler 2; no new truce in that war for 7 days; the chronicle
  names the ruler.
- Marks last the era. A ruler's follow them to any clan.

### Bombarding works

- War only, after the defender's grace, by any member (`clanBombard`). 10 action
  turns and crewed trebuchets; nothing shoots back; floor 50%.
- A work has 20× the health of a ruler's building of its level
  (`clanWorkHealth`).
- Each bombardment gives the bombarded clan 2 revenges for 18 hours against the
  bomber's clan, deliverable by any member who was there, on any member of the
  other clan. Never more than 2 held against one banner. A ruler's own revenge
  is used before the clan's.
- Repair: half the level's build cost × the share damaged. A cracked work cannot
  be raised.

---

## Shared reports

A member shares one of their own scout or spy reports from its page
(`clanShareReport`, with `clan` or `allies`). A copy is filed on the clan
(`Clan.sharedReports`), kept 3 days from when the report was filed and capped at
the newest 50. `/clan/reports` lists them, with those allied clans have opened;
an empire's page links to the reports held on it. Refused and failed missions,
and reports of attacks suffered, cannot be shared.

## Chat and notices

Every clan has a hall of its own (`/clan/chat`, channel `clan:<id>`), members only, keeping its
last 200 messages. The Leader or Vice may pin up to 2 messages (`clanPin`); a
pin is a copy, so it outlives the message, and a third pin takes down the oldest.

What stands between clans (war, truce, alliance, bombardment) is sent to every
member as a `clanWar` tiding, which the page toasts. Household business
(`clanEvent`: the roster, the gate, aid) is not kept as a tiding.

## Presence

The roster's Seen column and the online highlight are shown to members and to
allied clans, and to nobody else. `GET /api/rankings` returns `online` for your
own clan only. `lib/server/presencePrivacy.test.ts` scans both files.

---

## The Royal Charter (premium)

A per-age purchase — **the Royal Charter, $8.99 per age (tunable)** — that
places **the Steward** in the player's court: an automation officer for
players who can't check in every ten minutes. The Charter lasts until the
era turns (every empire begins a new age uncharted, since the world resets).
All numbers tunable.

**The beta age is free (decided 2026-12-03).** No payment is taken in the first
public age. Whether every beta ruler is given the Steward or the Charter is
simply switched off is still open (`todo.md`, *The beta age*).

---

### The fairness principle (design pillar)

**The Charter buys attention, never power.** Every Steward action is one of
the same instant commands a free player could issue by hand at that moment —
same costs, same validation, same capacity gates. Premium grants no stat,
resource, troop, or ranking advantage of any kind, and never will. What it
sells is *presence*: the Steward acts on the tick, while the free player
must be at the keyboard.

This also means the Steward does **not** bend the build-capacity-ahead
pillar (`empire.md`): arrivals still walk when housing is full, training
still needs vacant slots. The Steward just issues commands on time; it never
queues *people* or buffers overflow.

### Purchase — Stripe

- **Stripe Checkout**, one-time payment (`mode: payment`), hosted page.
  The player is identified by `client_reference_id`; granting sets
  `player.premium = true` — idempotent, safe to run from both paths:
  - **Webhook** (`/api/stripe/webhook`, `checkout.session.completed`,
    signature-verified via `STRIPE_WEBHOOK_SECRET`) — the production path.
  - **Success-redirect verification** — `/premium?session_id=…` retrieves
    the session server-side and grants if `payment_status = paid`; lets dev
    and preview environments work without webhook plumbing.
- **Test mode:** with Stripe *test* keys, Stripe's own test cards work on
  the hosted page — `4242 4242 4242 4242` succeeds, `…0002` declines, etc.
- **No keys at all (zero-setup dev):** `/premium` shows a built-in **test
  terminal** that emulates Stripe test-mode card behavior (4242… succeeds;
  0002 declined; 9995 insufficient funds; 0069 expired; 0127 bad CVC).
  Same dual-mode philosophy as the store (Supabase ↔ JSON file).
- Env: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` (see `.env.example`).
- **A guest cannot buy the Charter.** Checkout sends an unsaved kingdom to
  `/save` first: a purchase must belong to an account that can be signed back
  in to (`auth.md` §4).
- The flag lives on the Player document. A `purchases` table keyed to the
  account exists (`auth.md` §2) but the grant does not read it yet — that is
  phase 7 of the auth plan.

### The Steward (premium features)

Runs **every tick** for Charter holders, after the economy tick, in this
order. All caps 10 (tunable).

#### 1. Build queue (≤ 10 entries)

- Queue any building from the Buildings page (or `cmd:queueBuild`).
- Each tick the Steward tries the **head** entry: if the treasury covers it,
  it's built instantly (the normal `build` command) and the next entry
  becomes the head. Multiple entries can complete in one tick.
- **Strict FIFO — no skipping:** if the head is unaffordable, the queue
  waits (an unaffordable Citadel blocks the cheap Hearthstead behind it —
  ordering is the player's strategic statement).
- Entries for a building already at max level are dropped silently (built
  by hand in the meantime).

#### 2. Research queue (≤ 10 entries)

- One entry = **one level of one field** (queueing Masonry twice = levels
  1 and 2). The Steward keeps `research.activeField` pointed at the head
  entry; when the target level completes, it advances to the next.
- Banked-RP rules are unchanged (`empire.md`): there is no level gate, so
  the Steward simply keeps `research.activeField` on the head entry and the
  scholars bank toward it at the Collegium's speed.

#### 3. Standing orders (≤ 10 active)

"**Once X, do Y**" — evaluated every tick; executed the moment the
condition holds *and* the action is payable.

| Conditions (X)                       | Actions (Y)                          |
|--------------------------------------|--------------------------------------|
| a building reaches a level/count     | train troops (type, tier, count) / spies / scouts / engineers |
| a research field reaches a level     | raise a building (one-shot)          |
| gold on hand reaches an amount       | set the tax rate (one-shot)          |
| a resource stock reaches an amount   | …                                    |

- **Count-based actions fulfill partially**: the Steward does as many as
  resources/slots allow each tick and keeps the order alive until the full
  count is reached ("train 1,000 light footmen" trickles in as gold, ore, and
  Muster Hall slots appear). One-shot actions retry until they succeed once.
- Orders whose condition is already true fire on the next tick.
- Queues feed orders within the same pass: a queued Drill Yard completing
  can trigger "once Drill Yard is built, train 1,000 light footmen" that tick.

#### Chronicle

Every Steward action lands in the player's Chronicle feed, prefixed
"🪶 The Steward: …" — the morning report of what he did overnight.

### Commands (protocol)

`cmd:queueBuild`, `cmd:queueBuildCancel`, `cmd:queueResearch`,
`cmd:queueResearchCancel`, `cmd:orderAdd`, `cmd:orderRemove` — all rejected
without the Charter. UI: Queue buttons on Buildings/Collegium pages; the
Steward page (`/steward`) manages queues and standing orders; `/premium`
sells and explains the Charter.
