# War of Empires — Espionage (Spies & Scouts)

The shadow war. Rules in `lib/engine/scouting.ts` and `lib/engine/spying.ts`;
every number in `lib/constants/covertBalance.ts`.

---

## Two arms, one budget

| | Scouts | Spies |
|---|---|---|
| Work | read a rival from outside the walls | burn, steal and break inside them |
| House | Ranger's Lodge, one mission per level | Shadow Guild, one mission per level |
| Research | Pathfinding | Tradecraft |
| Caught? | never | yes, and one caught spy names you |
| At home | the realm's **watch** against scouting and spying | nothing |

Both spend from one pool of **spy turns**, and both are ordered the same way:
**a mission, how many to send, how many turns to give them.**

- How many are *needed* comes from the size of the realm and its watch.
- The turns each agent costs come from the mission's level.
- Falling short costs scouts their certainty and spies their lives.

---

## The spy turn economy

| | Action turns | Spy turns |
|---|---|---|
| Rate | 2 per game turn (288/day) | **1 per game turn (144/day)** |
| Cap | 500 | **200** |
| Spent by | armies | **scouts and spies** |

Reports from both arms, for the sender and for the target, are kept
**3 days** (`COVERT_LOG_DAYS`) on the player record and pruned on write.

---

## Scout operations

Overt, safe, **never caught**, and the target is never told. Gated by the
**Ranger's Lodge**. The ruler chooses three things: the mission, the scouts,
and the spy turns. Constants live in `SCOUTING` (`covertBalance.ts`); the rule
and the report are in `lib/engine/scouting.ts`.

```
scouts needed = 25 × population ÷ (population + 1,500)      (at least 2)
                × their watch                                (1 to 2)
                − 4% per level of your Lodge                 (all 10 levels)
                − up to 40% for turns above the minimum      (full at double)
minimum turns = scouts sent × 0.25 × difficulty
                − 8% per level of your Pathfinding
their watch   = 1 + 0.5 × scouts ÷ (scouts + 50)
                  + 2.5% per Lodge level + 5% per Pathfinding level
reliability   = scouts sent ÷ scouts needed, ± 5 points, at most 100%
```

Size sets the scouts, difficulty sets the turns per scout, and the share of
the need you sent sets the reliability. Scouts needed climbs fast for small
realms and flattens for large ones.

One mission per Lodge level; difficulty is the Lodge level. Turns shown are
for an unwatched realm of 3,000 with no Lodge relief and no Pathfinding.

| Lodge = difficulty | Mission | Scouts | Turns |
|---|---|---|---|
| 1 | Survey Resources | 17 | 5 |
| 2 | Survey Gold | 17 | 9 |
| 3 | Map Civilian Buildings | 17 | 13 |
| 4 | Map Civilian Population | 17 | 17 |
| 5 | Map Army (line by tier, sellswords, stamina, scouts) | 17 | 22 |
| 6 | Map Veterancy | 17 | 26 |
| 7 | Map Research | 17 | 30 |
| 8 | Map Attacking Siege | 17 | 34 |
| 9 | Map Defences | 17 | 39 |
| 10 | Map Standing Orders (all ten) | 17 | 43 |

Scouts needed, unwatched, no Lodge of your
own, minimum turns:

| Population | 100 | 500 | 1,500 | 3,000 | 5,000 | 10,000 |
|---|---|---|---|---|---|---|
| Scouts | 2 | 7 | 13 | 17 | 20 | 22 |

**Three outcomes.**

| Outcome | When | Cost |
|---|---|---|
| Refused | turns offered are below the minimum | 5 turns or half the offer, whichever is more |
| Failed | reliability below 60% | the same |
| Report | otherwise | every turn offered, up to double the minimum |

A refusal names the minimum for that party. The form shows no forecast: the
minimum, and a rival's watch, are learned by trying.

**Every line of a report can be wrong, and says by how much.** One reliability
is rolled per report.

- A **number** is off by up to (100% − reliability), high or low: at 90%, ten
  trebuchets read as 9, 10 or 11, and the line is marked `±10%`.
- A **level or an order** is right with a chance equal to the reliability and
  marked `90% sure`. A wrong level is one step out; a wrong choice is another
  option; a wrong ranked list has two neighbours swapped.

Each mission has three fixed tellings, one picked at random and filed with the
report; refusals and failures have three each. The data fills the fields.

---

## Spy operations

One mission per Shadow Guild level. Each spy costs 0.5 turns per mission level,
double a scout.

| Guild | Mission | Turns per spy | What one spy does at Guild 10 (× up to 2 for Tradecraft) |
|---|---|---|---|
| 1 | Torch the Stores | 0.5 | burns 7,500 goods |
| 2 | Steal the Stores | 1.0 | carries off 4,500 goods |
| 3 | Steal Gold | 1.5 | carries off 15,000 gold |
| 4 | Undermine the Walls | 2.0 | 500 wall health |
| 5 | Sabotage the Siege Train | 2.5 | 100 engine health |
| 6 | Sabotage the Battlements | 3.0 | 80 engine health |
| 7 | Incite Unrest | 3.5 | 1 hour |
| 8 | Sow Research Doubt | 4.0 | 1 hour |
| 9 | Assassinate the Scouts | 4.5 | 1 scout per 6 spies |
| 10 | Steal the Learning | 5.0 | 5% chance of one level |

Goods and gold climb steeply with the Guild (`floor + steep × level²`: a spy at
Guild 1 burns 1,300, at Guild 10 burns 7,500). The rest climb in a straight
line from half the top at level 0 to the top at level 10.

### The rule

```
spies needed  = the realm's size (the scouts' curve) × their watch (1 to 5)
minimum turns = spies sent × 0.5 × mission level
power         = (hired + 2 × your own) × race × patience
strength      = power ÷ spies needed

share caught  = 2% × mission level  +  80% × (1 − strength, if short)
                ÷ (1 + 20% × Tradecraft)   × patience   × 1.5 in a clan war
                × 2 against a watch set to hunt
work done     = what one spy does × (1 + 20% × Tradecraft) × power
                × strength (at most 1)
```

- **There is no number that must be sent.** A thin party does a matching share
  of its work and loses most of its people. A fat one does all its work, per
  spy, for the mission's base share caught, which sending more never lowers.
- **Patience.** Turns above the minimum, up to three times it: power ×1.5 at
  double and ×2 at triple; the share caught ×0.5 at double and **zero at
  triple**. Turns past triple are not taken.
- **Refusal.** They refuse for too few turns (the reply names the minimum), or
  when more than half would be caught, judged after Tradecraft, patience, war
  and hunting (the reply gives no number). Either costs 10 turns or half the
  offer, whichever is more.
- **Who goes, who dies.** A party fills from the hired first. While a hired spy
  is in the party, each one caught is hired 9 times in 10 (if none of your own
  came, always). Once the hired in the party are gone, your own.
- **Named.** One caught spy names the sender and opens the target's revenge
  window. A raid in which nobody is caught leaves no name.

### The watch

```
watch = 1 + 1.75 × scouts ÷ (scouts + 200) × focus
          + 0.025 per Lodge level + 0.05 per Pathfinding level      (at most 5)
```

The scouts' **standing order** (`army.scoutOrder`, `SCOUT_ORDERS`) sets `focus`:
2 on the missions it names, 0.8 on every other, 1 when balanced.

| Order | Guards |
|---|---|
| Balanced | everything, evenly |
| The stores | Torch the Stores, Steal the Stores, Steal Gold |
| The works | Undermine the Walls, both Sabotage missions |
| The people | Incite Unrest, Assassinate the Scouts |
| The research | Sow Research Doubt, Steal the Learning |
| Hunt spies | nothing harder (0.8 everywhere); twice as many spies caught |

A balanced watch tops out near ×3.25; only a focus reaches ×5. Scouting keeps
its own watch, capped at ×2. Map Standing Orders shows the order.

A clan's **Beacon** multiplies both watches for every member by 10% a level,
past these ceilings (`beaconWatch`; see `clans.md`).

### Limits on the work

- **Goods and gold.** What lies outside the storehouses and the vault goes
  first, shared across the resources in proportion. What is inside takes three
  times the spies, and is touched only once nothing is left outside. A bank can
  be emptied.
- **Walls.** Never below half health by spies.
- **Engines.** Wrecked whole, lowest health first (rams 600, ballistae 800,
  trebuchets 1,000, towers 1,500; on the wall Springalds and Tower Catapults
  800, Hoardings 1,200). What is left of the blow wears the next ones, never
  below the wreck line. Pieces with no health cannot be touched.
- **Unrest and Doubt.** At most 24 hours outstanding.
- **Assassination.** At most half their scouts in one mission, their own first.
- **Stolen learning.** One level per mission, of the field where they are
  furthest ahead. Stolen levels may be at most 10% of all the levels you hold.
- **Clan war.** Doubles wall and engine damage; nothing else.

### Two reports

Each mission that crosses the wall files a report on both rulers, each with one
of three fixed tellings for that mission. The sender's gives what was done, the
party's strength, the hired and own spies caught, and whether they were named.
The target's gives what was lost, the scouts on duty and their order, how many
spies were caught, and the sender's name only if one was. It never says how
many came. A refusal files a report for the sender alone.

When a mission did any damage, the sender's report adds **what is left**: goods
and gold still there, loose and vaulted, the wall's health, the engines still
standing, or the scouts still alive. A mission that did nothing says nothing.

A ruler in a clan can share their own report with the clan or its allies
(`clans.md`, Shared reports).

---

## Recruitment

Measured against **total population** — civilians and regular military together,
sellswords never, since they are on your payroll rather than in your realm.

| | |
|---|---|
| Spies | ≤ **5%** of population |
| Scouts | ≤ **5%** of population |
| Combined | ≤ **10%** |
| Engine crews | ≤ **5%** of the regulars in your battle line |

**These bound your OWN, not your hired.** Sellsword knives, rangers and crews sit
on top under the ordinary hire ratio — which is itself measured against the
regulars of that arm, so hiring extends a shadow service you have already built
and can never replace one you have not.

Six hundred rangers therefore means a realm of twelve thousand souls, which is a
genuinely enormous one, and a realm that large deserves to be near untouchable.

**Engines you cannot crew are engines you may not keep.** A realm may hold
`SIEGE_STOCK_RATIO` × what its engineers could man, counted separately for the
offensive train and the defensive battery. Without it the yard is a bank:
engines are bought with resources and sold on the black market, so income could
be poured into trebuchets nobody meant to crew and broken out again later,
beyond the reach of tax or raid.

Both arms can also be **hired**, capped at a third of your own of that arm.
Hired knives need a Shadow Guild; hired rangers a Rangers Lodge. A party fills
from the hired first, and while a hired spy is in it, nine caught in ten are
hired — which is what keeps your own people alive.

Covert agents are civilians: they pay tax, they eat, and unlike engine crews they
need no barracks bed.

---

## Ranking

Spies and scouts of your own score 60 points each on the ladder, hired ones 30.
Tradecraft and Pathfinding score nothing.
