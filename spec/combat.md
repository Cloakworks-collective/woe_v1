# War of Empires — Combat

How a battle resolves, end to end. Every number lives in
`lib/constants/battleBalance.ts`; this file explains what they mean and why.

---

## The model

The whole engine is one line:

```
damage = basePower × (1 + Σ bonuses) × delivery
```

**Everything that fights has Power. Everything that can be hurt has Health.**
Troops, walls, buildings and siege engines all sit on ONE scale, so "damage"
means the same thing everywhere and a single formula covers the lot.

**Bonuses ADD.** Race, veterancy, research, the wall's edge, clan war, revenge
bloodlust, unit-role bonuses — they sum into one pool. A new bonus therefore
contributes exactly what it says and never multiplies the whole stack. This is
what keeps the ceiling predictable as the game grows.

**Clan war and revenge bloodlust add to DAMAGE only.** They make a host hit
harder and nobody harder to kill. In the health pool as well, a war's +100%
doubled damage and health together and cancelled itself — and, sitting beside
the wall's +50%, shrank the wall's edge, so declaring war left a garrison safer.

**Delivery MULTIPLIES**, and only three things qualify. Each answers *what
fraction of my power actually shows up?*

| Gate | Range | Meaning |
|---|---|---|
| Stamina | 0.5 – 1.0 | how much power you can bring |
| Effectiveness | 0 – 1.0 | how much applies to **this** target |
| Luck | 0.9 – 1.1 | how much lands today |

These are ratios, and ratios don't add. Folding the trebuchet's 30% wall
accuracy into the additive pool as "−70%" would leave a maxed attacker's
trebuchet doing ~79% of a ram's wall damage instead of 30% — the ram/trebuchet
distinction would die. Same for stamina (exhaustion would cost 15% instead of
50%) and luck (the fog of war would shrink to ±3%).

---

## The effectiveness matrix

The most important table in the game. Read a row to learn what a thing is FOR.
A zero means "cannot touch that target at all".

| | vs Troops | vs Walls | vs Buildings | vs Engines |
|---|---|---|---|---|
| Footmen / Archers / Cavalry | 100% | — | — | — |
| **Battering ram** | — | **100%** | — | — |
| **Trebuchet** | 15% | **30%** | 20% | 20% |
| Ballista | 10% | — | — | — |
| Ropes / Ladders / Siege tower | — | — | — | — (escalade) |
| Any defensive counter | — | — | — | **100%** |

The ram reads 100% against walls and zero against everything else: it is the
wall-breaker and nothing more. The trebuchet is the only engine that reaches
walls, buildings *and* other engines — but badly. That contrast is the siege
game, and **Siegecraft** research is what closes it (30%→60% vs walls, 20%→50%
vs buildings, and sharper counter-battery fire for the defender too).

Siegecraft is the one field that works through BOTH halves of the damage model:
it adds to the siege bonus pool like any other war research, and it interpolates
the trebuchet's delivery gates. It used to be two fields — Siegecraft and Siege
Accuracy — split along that implementation seam. Nobody ever built engines and
then declined to aim them, so the split was two prices for one idea; they were
merged, and `normalizePlayer` folds old Accuracy levels into Siegecraft (summed
and capped, so the investment survives).

Counters read 100% because they are emplaced, purpose-built, and shooting at
something crawling toward them at walking pace.

### Medicine — the field hospital

The one research that gives back something already lost. A share of the
critically wounded are carried off the field alive (`MEDICINE`, 4%/level with a
floor of one head per level, paid in food from the stores or the vault).

**Both armies**, each at its own level — an army that marches carries its
surgeons with it, and a field nobody can use on the attack is half a field. It
used to be defence-only, on the reasoning that a hospital works where your
stores and roofs are.

**Your own dead and the hired are two separate budgets.** Pooling them was a
real fault rather than a rounding one: a screen dying in bulk bought a recovery
budget far larger than the regular casualties it was spent on, and since your
own are treated first, a big enough sellsword massacre recovered every single
regular who fell. Your people were being saved by other men dying.

**Regulars are treated first** when the granary runs short. They are population,
they cannot be re-bought at any price, and their veterancy dies with them.

**After the mercenary cascade, inside the cap.** `settleMercenaries` runs first,
and hired recovery is clamped to the room `CAP_RATIO` leaves — otherwise the
surgeons would spend grain saving men who ride away the same afternoon.

**The losses ledger reports who is STILL DEAD**, not who fell: anyone the
surgeons carried off is standing in the muster again. It used to double-count
them, so a report said eight regulars lost while the army showed none missing.

Note that the **battlefield yield** path books its merc deaths for the hospital
too. It writes groups directly instead of going through `kill`, so it records
them by hand — those are the men who covered the retreat, and the fight where
surgeons matter most.

---

## Unit power & health

Light tier; medium ×1.8 and heavy ×3 on **both** power and health.

| Unit | Power | Health |
|---|---|---|
| Footman | 10 | 20 |
| Archer | 12 | 12 |
| Cavalry | 15 | 16 |
| Siege engineer | 10 | 10 |

Engineers never **attack** — they crew engines and they die. The 10 power is
read in exactly one place: the rear-guard clash of a sortie, where horse are
already among the engines and the crews pick up whatever is to hand. They also
take `DAMAGE_TAKEN` 0.30 — level with cavalry, worse than a drilled footman —
and that is flight rather than skill: they scatter, and a rider chasing one is
a rider not burning a trebuchet. The yard is bounded by them too: you may keep
only `SIEGE_STOCK_RATIO` × what your crews can man, counted apart for the train
and the battery.

---

## Attack modes

Every attack costs **10 action turns** and resolves in **one exchange**. There
are no rounds anywhere: a raid, a castle attack and a revenge each run once down
the order of battle, and a bombardment lands as a single barrage weighing
`BOMBARD_INTENSITY` volleys.

A **bombard** is the one attack whose fire has to be allocated, because
artillery can only spend itself once — see the siege stance below.

| Mode | Fight | Walls & engines | Takes |
|---|---|---|---|
| **Raid** | field army only | none — open country | **goods**: everything outside storage |
| **Castle attack** | full assault | yes | **gold**: everything outside the vault |
| **Revenge** | full assault | yes | nothing — the payment is dead regulars |
| **Bombard** | engines only | trebuchets vs Counter-Engines | nothing — walls, then the town |

Raids take goods, castle attacks take gold, **never both**. That is what turns
*bombard the storehouses open → raid the spill → storm the castle for the
treasury* into a campaign rather than a button.

**Engineers take no part in a raid at all.** It is open country; there is
nothing to besiege.

### The siege stance — where a barrage aims

A standing order for your engines, like the defender's sortie.

| stance | at their battery | at the wall / town |
|---|---|---|
| **General** | the delivery share (20%, up to 40% with Siegecraft) | everything left over |
| **Counter-siege first** | that share **×1.5** — 20%→30%, 40%→60% | **nothing — wasted** |

Committing to the duel buys accuracy against their Counter-Engines with your
whole barrage. It is the only way a wall ever falls to a battery you cannot
out-shoot, and a thrown-away bombard against a token one. The defender keeps
their emplacement edge either way: choosing to duel makes you better at it, it
does not make it fair.

With **no battery present** the stance is moot — there is nothing to silence, so
the whole barrage falls on the masonry whichever order stands.

Both sides fire **simultaneously**, as everywhere else in the engine: the
trebuchets loose at the same moment the battery answers, so a train that is
wrecked still got its stone away.

A bombard strips **no bodies** — the two sides never meet, they shell each other
from a distance — so `SALVAGE` never applies to it.

### Protection

- **Era peace** — nobody may be attacked in the opening days of an age.
- **Newcomer shield** — 72h for anyone joining mid-era. Attacking drops your own.
- **The refusal band** — your captains refuse a target ranked ≥1.75× your score.
  This applies to **bombard** as well as assaults: its job is to stop a small
  account making itself a permanent nuisance to a large one with nothing to
  lose. A siege specialist is not locked out by it, because engineers and
  defensive works both count toward ranking (see `overview.md`) — the investment
  shows even though the siege train does not.
- **Vacation** — a departed ruler cannot be touched **at all**: no raid, no
  siege, no bombard, no revenge, and **no rangers or spies either**. Nobody may
  depart while owing revenge; departure queues until every window against them
  closes. The queue is the guard, so combat needs no special case.

  The covert half of that is enforced in the `covert` command
  (`lib/server/pipeline.ts`) rather than in `validateAttack`, because scouting
  and spying never went through the attack validator. `covertBlocked` in
  `lib/constants/attackGating.ts` mirrors it so the ladder's popover and the
  profile's War Council grey out the same buttons the pipeline would refuse.

  Rangers and spies used to get through an absence, on the reasoning that
  vacation shelters an army rather than a secret. It does not survive contact
  with the rest of the model: a departed empire has nobody home to intercept
  anyone, so its Ranger's Lodge counts for nothing and every op lands at no
  risk. That made an absence a standing invitation to be read and robbed — the
  opposite of what it is for. One sentence now covers the whole state: **while
  you are away, nothing lands.**

  The economy pays for it, and the three dials move by different amounts:

  ```
  tax          ×0.5    the collectors keep their rounds
  production   ×0.2    the yards go quiet
  research     ×0.3    the Collegium reads on — but only while there is food
  recruitment  ×1.0    UNCHANGED — settlers arrive at the full rate
  ```

  Research is deliberately the softest cut: study is the one thing a player can
  leave running while away, and it keeps a long absence from being a dead loss.
  It is still gated on food like everything else — a **starving** empire studies
  nothing, away or not.

  Recruitment is not touched at all. Settlers are sampled from beds and the
  garrison (`arrivalsNow`), neither of which cares whether the regent is home,
  so an absence that was set up properly keeps growing. The catch is the beds:
  once the town is full the intake stops, and nobody is there to raise more
  Hearthsteads. The departure dialog says so, with the ruler's own numbers.

- **Coming home** — an absence of **6 hours or more** earns a **1-hour shield**
  on return (`VACATION_RETURN_SHIELD_*`). Shorter hops earn nothing, so the
  shield cannot be farmed by ducking in and out; and it is granted with `max`,
  never assignment, so a newcomer's 72h shield is never cut down to an hour by
  taking a holiday. Being shoved home by the era budget running dry counts as a
  return and earns the same shield — that is the case that needs it most.

  The shield is short on purpose: an attack costs 10 action turns, so an hour is
  time to bank, muster and read the board, and not enough to matter otherwise.
  The **18-hour re-attack cooldown** on your *own* sword arm is unchanged and
  runs alongside it (revenge excepted), so returning is still no way to duck a
  siege and swing straight back.

---

## Walls

```
edge      = +50%, FLAT, for any standing wall
health    = 10,000 × level²        (Citadel = 1,000,000)
```

**A wall is a wall.** The defence edge does not scale with level — what level
buys is how much punishment the masonry absorbs before it is rubble, and that
scales hard: a Citadel soaks a hundred times what a Timber Palisade does. This
is a far more interesting thing for a level to mean than a bigger percentage.

Damage persists between battles until repaired, and battered walls frighten off
settlers (see `empire.md`).

### Escalade

Escalade no longer bypasses the wall. Each tool delivers troops onto a **lesser**
wall, and the host fights at the blended average:

| Tool | Troops carried | Wall edge they face |
|---|---|---|
| — (bare stone) | — | +50% |
| Ropes & Grapples | 10 each | +30% |
| Ladders | 30 each | +20% |
| **Siege tower** | **100 each** | **+10%** |

Troops are assigned to the best tackle first. Bring enough and the wall stops
mattering; bring none and you are climbing sheer stone into the full edge.

### Arms on the wall

| Arm | On the parapet |
|---|---|
| Archers | **+20%** — lethal from cover |
| Footmen | **+10%** — built for holding it |
| Cavalry | **+0%** — dismounted and wasted |

Attacking archers shoot badly at men behind cover: delivery falls to ×0.5
against an intact wall, recovering toward ×1.0 as the masonry comes down. That
is the counterweight to the defenders' +20%, and it is why breaching matters
even to an army with no intention of storming the breach.

Cavalry being worthless on a wall is deliberate — it is what makes the **sortie**
a real choice rather than free value.

---

## Siege engines

Costs are gold, wood and ore. **Stone went into the walls it will break** —
quarries feed buildings now, forges feed war.

| Engine | Power | Health | Crew | Engine Yard |
|---|---|---|---|---|
| Ropes & Grapples | — | 100 | 1 | 1 |
| Ladders | — | 200 | 1 | 3 |
| Battering ram | 300 | 600 | 2 | 5 |
| Ballista | 400 | 800 | 3 | 7 |
| **Siege tower** | — | 1,500 | 4 | 7 |
| Trebuchet | 400 | 1,000 | 5 | 9 |

| Counter | Answers | Power | Health | Crew | Engine Yard |
|---|---|---|---|---|---|
| Bill-hooks | ropes | 100 | 200 | 1 | 2 |
| Fork Poles | ladders | 150 | 300 | 1 | 4 |
| Boiling Oil | rams | 300 | 800 | 2 | 6 |
| **Fire Pots** | **siege towers** | 400 | 900 | 2 | 8 |
| Hoardings | ballistae | 400 | 1,200 | 3 | 8 |
| Counter-Engine | trebuchets | 400 | **2,000** | 5 | 10 |

The Counter-Engine's doubled health is load-bearing: an emplaced battery that
survives long enough to shoot back is what turns a ten-bombard siege into a
twenty-bombard one.

### Wear, wreck and repair

Engine health is tracked **per type** and persists between battles. A battered
park fires proportionally weaker, so attrition compounds on its own. Below
**20% health** engines are wreckage and the count drops for good.

- **Mend** — a third of the build cost, scaled by damage.
- **Salvage** — sell back for half.

Rebuilding therefore costs three times repairing, which is why a long
bombardment is a running expense and why a ruler who is at the keyboard between
volleys can hold out against one who is not.

---

## The engine duel

**Counters do not "cancel" engines. They shoot at them.** Every round, each
counter type trades fire with the one it answers, and both sides come away with
wreckage.

There is no suppression constant anywhere in the engine. A battery that has shot
half your trebuchets to splinters suppresses you by arithmetic.

- Defenders roll a **+10–20% emplacement edge** once per battle — a fixed
  position, a known range, and a target crawling toward them.
- **Boiling Oil gets +100% against rams**, and scalds the ram crews besides.
- A counter outgunning its target by **3×** stops bothering with the woodwork
  and starts killing the crews.

### When a battery falls silent

Only when **both** hold: 70% of it is wreckage **and** what remains is at most
half the attacker's strength.

Requiring both is deliberate. With an OR, a defender who kept almost no counters
would qualify immediately and lose nothing — turtling by under-investing would
be free. Requiring 70% destroyed means you cannot reach the give-up state
without first being ground down to it, paying engineers and engines on the way.
And a defender with *no* counters makes the attacker instantly dominant, so
their walls fall roughly three times faster. The incentive points the right way
at both ends.

Once silent, no more engines or crews are lost — but walls and buildings take
fire freely.

---

## The round

```
0  COUNTER DUEL   counters and engines shoot each other to pieces
1  WALLS          rams grind masonry, trebuchets throw, their engines answer
2  ARCHERS        spread fire; attackers shoot badly at an intact parapet
3  CAVALRY        aimed: cavalry → footmen → archers
4  FOOTMEN        aimed: footmen → cavalry → archers; ram crews join a breach
5  SORTIE         the defender rides out, if they chose to
```

A **raid** is phases 2–4 only. Castle attacks and revenge run the lot.

Damage within a phase is simultaneous — both sides' damage is computed before
either is applied. Phases themselves are sequential.

**Engineers are never a target for a charge.** They die in the duel, or to a
sortie that got past the screen, and nowhere else.

### Holding the line

An arm can only occupy so many of the enemy, **counted in men, not power**
(`LINE_HOLD`). Regulars and sellswords count alike. One rule for raid, castle
attack, revenge and sortie.

| Strike | First met by | Then | What is left reaches |
|---|---|---|---|
| Cavalry | cavalry — **2** riders each | footmen — **1** rider each | the archers |
| Footmen | footmen — **2** footmen each | cavalry — **1** footman each | the archers |

```
500 riders into 100 horse, 150 foot, 300 bows
  100 horse hold 200   →  40% of the charge lands on the horse
  150 foot  hold 150   →  30% on the foot
  150 ride through     →  30% on the bows
```

The shares are read once, before either side's blow lands. A share that kills
the arm it was aimed at carries on down the order. Evenly matched lines are
untouched: nothing spills until one side has more than double the other's arm.

Before this, a charge spent itself entirely on the enemy's horse until the last
was dead — fifty riders screened an army from five hundred, at the price of
being annihilated, and nothing behind them was touched.

An arm holds its own kind two-for-one and the other kind one-for-one: horse
answer horse, and a shield wall answers a shield wall, better than either
answers the other. That makes "enough horse and foot to
cover the bows" a real composition question, and it is what lets a sortie reach
a siege park through a line that is too thin.

### Ram crews

Six pairs of hands per ram, drawn **footmen → cavalry → archers**, with
effectiveness ×1.20 / ×1.10 / ×1.00 by who is pushing. They are *not* in the
battle line — pushing a ram against a gate is not holding a shield wall — and
Boiling Oil can scald them where they stand. At a breach (wall ≤50%) they drop
the beams and join the assault.

### The sortie

A standing order the defender sets out of combat. The garrison's horse and foot
ride out and **the cavalry and footmen steps are fought again** in front of the
siege lines, by the same rules as the main battle — both sides bleed. Defenders
keep the wall's protection throughout. **A revenge is never met with a sortie**:
an answering strike expects the gates shut.

**The gates open** only when three things are true. Below any of them they stay
shut and the phase is silent.

1. The defender's field arm (footmen and cavalry — archers never count)
   outweighs the attacker's screen by **1.5×**.
2. The garrison is at **70 stamina or better**. Tired men hold the wall.
3. Their hired footmen and cavalry are at **70% of the hire cap**. Sellswords
   absorb the merc share of every blow, so riding out without them means paying
   for the charge in your own population. Hired archers and engineers are not
   counted — they stay behind the wall and cushion nothing.

Note where (2) sits relative to `STAMINA.MERCY_FLOOR` (40). Between the two a
garrison is well enough to FIGHT but not well enough to SALLY, and that band is
deliberate: **a sortie is a first answer, not a last one.** A defender being
ground down through a morning stops riding out long before they stop resisting,
so an attacker cannot be counter-charged forever by a host they have already
worn to nothing.

**Who meets the sally** is `LINE_HOLD`, exactly as in the cavalry and footmen
steps (see *Holding the line*), read once before a blow lands:

| The sally's | First met by | Then | What is left reaches |
|---|---|---|---|
| Cavalry | the besieger's cavalry — 2 each | their footmen — 1 each | the rear guard |
| Footmen | the besieger's footmen — 2 each | their cavalry — 1 each | the rear guard |

The besieger's cavalry and footmen strike back by the same orders and holds.

**The rear guard** is what stands where the order of battle would say
"archers": the **archers**, fighting at **50% power** (a bow is a poor weapon at
knife range), and the **engineers** at 10 power. A screen protects the siege
train by being **numerous** — every rider it cannot occupy is in among the
engines. What lands at the rear is split **half into the siege park, half into
the men holding it**.

**One multiplier is the sortie's own**, and it belongs to the garrison: horse
coming out of a gate at speed are worth **+50%**. The besieger's footmen and
cavalry fight at flat power, entrenched or not.

Engines are **worn, not fired**: damage comes off integrity tallest-engine
first (trebuchets → ballistae → towers → rams) and an engine is only lost once
it is battered below the wreck line. A breakthrough that used to end a siege
now costs the besieger a repair bill and three or four sorties' patience.

---

## Casualties

Two rules decide who dies when a blow lands on an arm:

1. **By rank.** Light, then medium, then heavy — and **everyone in a rank dies
   before the next rank is touched**, hired and raised alike.
2. **Inside a rank.** Where sellswords and your own stand in the same rank, the
   sellswords take **80%** of what lands there and your own **20%**
   (`CASUALTY_SPLIT.MERC_SHARE`). If either cannot absorb its share the other
   takes the difference. A rank holding only one kind takes all of it.

```
100 heavy regulars · 60 medium hired · 15 heavy hired
  a blow lands on the 60 medium hired until all 60 are dead   regulars lose nothing
  then on the heavy rank: 80% on the 15 hired, 20% on the regulars
  once the 15 are dead: everything on the regulars
```

So regulars are only ever hurt **at their own rank**. A hired rank in front of
them is a complete shield until it is dead; hired men beside them take most of
what reaches it; and a rank with no sellswords at it or below it takes every
blow on real population. Crews (engineers, and the men pushing rams) follow the
same two rules by the head.

**Hired and raised fight as one army.** A sellsword has the power and the
health of your own soldier of the same arm and rank — race, veterancy, Forge,
Armoury, research and the wall all reach them.

**Hearthsworn.** What your own people have that no contract buys is each other.
A regular was raised from your Hearthsteads: he stands beside his neighbours and
in front of his own roof, and when he goes down there are hands to drag him back
behind the shields. A sellsword who falls is stepped over. So it takes
**2×** the damage to kill one of your own (`HEARTHSWORN.RESOLVE`).

It is read in the casualty rule and nowhere else — not health, not the dodge,
not power — so it changes how many regulars *die* and nothing about who wins,
who yields or how fast anyone tires. Sellswords die exactly as they would
without it.

```
a shared heavy rank takes a blow worth 50 men
  80% on the hired   →  40 sellswords dead
  20% on your own    →  10 men's worth, which kills 5
```

A side **breaks** below 30% of its starting power.

### The mercenary cascade

Sellswords serve under the regulars of **their own arm**, and no more than a
third of them. When those regulars die — in battle, to an assassin, to
starvation, to a discharge — the men who can no longer be commanded are paid off
and ride away.

```
75 regulars / 25 hired  →  lose 1 regular  →  74 supports only 24  →  74 / 24
```

**Killing one regular kills two soldiers.** And the buffer protecting the
survivors thins at the same time:

| Regulars lost | Regulars | Hired | Total lost |
|---|---|---|---|
| 0 | 75 | 25 | — |
| 25 | 50 | 16 | **34** |
| 40 | 35 | 11 | **54** |

It fires *after* a battle, never mid-round — mid-battle disbanding would collide
with the casualty split and make the report unreadable. Disbanded sellswords are
simply gone and must be re-hired with gold.

Note it never fires while the buffer is doing its job: with the 70/30 split, a
force at full ratio absorbs a normal night's losses without dropping under the
cap. The cascade is a late-stage punishment for being ground down, not a tax on
every skirmish.

---

## The battlefield yield

Before the first round, a defender lays down arms if either holds:

- the attacker's **worth** — power plus health, the whole host — is more than
  **1.4×** theirs (`YIELD.WORTH_ADVANTAGE`), **or**
- their stamina is below the mercy floor: **40**, or **30** in a declared clan
  war (`STAMINA.MERCY_FLOOR` / `MERCY_FLOOR_WAR`), where a host holds out longer.

**The wall counts for only a quarter here** (`YIELD.WALL_SHARE`). In any fight
that happens it protects in full; when a garrison weighs whether to fight at
all, only 25% of its edge is counted. Counted in full, stone made a beaten
garrison feel half again as tough, so it stood and lost battles — and regulars
— it would have declined in the open. A raid is open field and counts no wall.

A yield resolves as a real battle with `rounds: 0` and the attacker victorious:
full loot for the mode, the defending **regulars untouched**, their sellswords
losing 25% covering the retreat, no wall damage, and next to no stamina drain.

**Revenge never yields.** However beaten a target is, a revenge strike is a real
battle and their regulars die. It is the only answer to a player who turtles
behind repeated yields.

---

## Aftermath

**Stamina** drains with the damage you **dealt**, measured against what it would
have taken to wipe the enemy out — ceiling 80 for the attacker, 50 for the
defender. Swinging hard tires an army; standing in a shield wall absorbing blows
does not. Cut them down to the last man and you pay the full price; walk into a
yield and you pay almost nothing. Bombard drains none from either side — it is
engines against masonry, not men.

**Salvage** is separate from loot, and is paid on every battle.

Whoever holds the field walks it afterwards and strips the fallen — the enemy's
dead and their own alike. Two sources, one rate each:

| the dead | give back | share |
|---|---|---|
| Regulars | **ore** — mail and blades outlive the man | **70%** |
| Sellswords | **gold** — they were bought, not built | **40%** |

Nothing else is stripped: not engineers, not timber, and a regular's muster gold
stays spent. Bombard therefore has no salvage at all, since engineers are the
only thing it kills.

It is deliberately not loot, and is reported on its own line:

- **Loot** comes out of the defender's **storehouses**. Capped, size-scaled,
  halved on a surrender, and revenge and bombard take none of it.
- **Salvage** comes off the **bodies**. It scales with nothing but how many died
  and does not care which mode was fought — so **revenge**, which carries nothing
  home by design, still pays for the armour of the men it killed.

Read before the mercenary cascade and the field hospital: sellswords paid off for
want of an officer rode away alive, and ones the surgeons saved are alive too.
Neither is lying there to be stripped.

**Loot** comes down to four numbers:

| | Fought and lost | Laid down arms |
|---|---|---|
| At war | **100%** | **50%** |
| At peace | up to **50%** | up to **25%** |

Two rules produce that whole table.

**War** removes the roll, the size-scaling and the relief: everything outside the
vault is simply gone, and the vault becomes the only defence there is.

**Surrender always costs half** of what fighting to the end would have — one
factor, applied last, in war and peace alike. That is the entire reason to lay
down arms.

In peace the share is a rolled band (raid and castle alike, 50–70%), scaled by
relative size — punching up (target ≥1.5× your power) pays **×1.25**, farming
someone half your weight pays **×0.75** — then given the 0.85 peacetime relief,
then clamped to the **50% ceiling**. Without that ceiling a lucky peacetime raid
reached 74.4%, which is war money for a peacetime blow and leaves war with
nothing to escalate to.

**Experience is outcome-based**, not opponent-based:

| | |
|---|---|
| Per enemy **regular** killed | +0.05 |
| Per civilian driven off | +0.025 |
| Per mercenary killed | **0** — they were never anybody's people |
| Defending, always | +5 |
| Ceiling per battle | +10 |

There is no "bully band" any more and none is needed: farming a minnow pays
badly because there is nothing there to kill. Veterancy dies with the veterans —
`XP × (1 − lost/before)` — and discharging costs **half** what dying does, which
closes the old laundering hole where you could discharge to a skeleton and
retrain a fully-veteran army.

Engineers keep their **own** veterancy stat, covering both the engines they push
forward and the ones they man on the wall.

**Civilians flee a sacked town.** Every successful attack drives some off
outright — 1–3% on a raid, 3–6% on a castle attack, 4–8% on revenge, 1–2% on a
bombard (terror needs no swordsman), halved on a yield. This is separate from,
and compounds with, peasant scattering at the daily reset: the attack drives some
away now, and the troops it killed may drop the garrison under the 20% floor,
driving more away at dawn.

---

## Bombard

Trebuchets against Counter-Engines and nothing else. No troops march.

1. **The duel** — both batteries grind each other down (above).
2. **The walls** — surviving trebuchets work the masonry at 30% accuracy.
3. **The town** — once walls are breached (≤50%), fire spills onto a random
   building, weighted toward storages. Cracking those spills goods out for the
   raid that follows.

Every structure has a **50% integrity floor**: artillery cracks things open but
never levels them.

### What a bombard may burn

**The walls must fall first.** Nothing in the town is reachable until the
masonry is breached, which is what makes bombardment a campaign rather than a
button.

Past the breach, a bombard burns the **town**, never the **army**:

| Hit | Weight | What the damage costs |
| --- | --- | --- |
| The five stores | 3 | Protected capacity — the vault spills, and the spill is lootable |
| The four producers | 2 | That resource line's output |
| The Hearthsteads | 2 | Beds for tomorrow's settlers — see below |
| The Muster Halls | 2 | Bunks for tomorrow's recruits — see below |
| The Collegium | 1 | Research per scholar |
| The Market Square | 1 | Caravan capacity — a cracked market loads smaller |

Immune, by design and not by oversight:

- **The war yards** (Drill Yard, Fletcher's Range, Knight's Stables, Forge, War
  Engine Yard). An enemy may not disarm you by shelling. You break an army by
  killing it, not by cracking the sheds that built it.
- **Shadow Guild and Ranger's Lodge.** Spies and scouts are the intel game;
  blinding a rival from outside their walls would gut it.
Anything added to this table needs an integrity **effect** wired somewhere, or
the damage is inert and the battered sprite lies to the player.

#### Roofs cost capacity, not occupants

The Hearthstead and the Muster Hall were immune until 2026-08, on the grounds
that terror already displaces civilians and their roofs should not be a second
lever on the same thing. They are targetable now because the lever turned out to
be a different one.

**Shelling a roof evicts nobody.** Every peasant already under one stays; the
garrison stays to the last man. What falls is **capacity** — housing and bunks
scale by integrity — so a town shelled to 60% keeps everything it has and gains
nothing further: the next dawn's settlers find no bed and walk on, and no fresh
troops can be raised until the halls are mended. A besieger who wants your army
smaller must still kill it. What they can do is make sure you never replace it.

That makes bombardment a **slow strangling** rather than a massacre, and it is
the only damage in the game whose cost is entirely invisible on the dashboard —
no number moves, growth simply stops. The population advisor calls it out
explicitly for that reason.

#### Two health models

| | Shape | Why |
| --- | --- | --- |
| **Levelled** buildings | `level² × 3,000` | Exactly a tenth of a wall at the same level. One curve for all of them; they differ in *weight*, not toughness |
| **Counted** structures | `2,000` / cottage, `4,000` / hall | Linear, because `level()` on a counted building returns **how many you own**. Squaring a count would read a 240-hall barracks as 172,800,000 health — fifty-seven Citadels |

Repair follows the same split: `buildingCost` quotes one cottage, so
`repairCost` multiplies by the count. Mending a quarter of two hundred
Hearthsteads is fifty cottages' worth of carpentry, not a quarter of one — the
bigger the army, the dearer its roof is to keep over its head.

### The anchor

Every siege number is fitted to one target, and it is written into
`battleBalance.ts` so it cannot silently drift:

> A **mid-game** attacker (Siegecraft 3, ~50 engineer veterancy, no race bonus)
> with **40 crewed trebuchets** levels a **Citadel in 10 bombards** (100 action
> turns). With full defensive siege answering, **20**.

Move `SIEGE_GEAR.trebuchets.power` or `WALL_HP_CURVE` and that target moves;
everything else is calibrated against it.

---

## The report

Structured, not prose. Every entry carries its round, its phase, and the
**regular losses on each side**, so a reader can see *where* their army died
rather than hunting for it in a paragraph. `regularsKilled` and
`civiliansDisplaced` are surfaced on the report itself, and sellswords paid off
by the cascade are reported separately from battle deaths so the arithmetic is
legible.

The **public War Ledger** stays redacted: who attacked whom, mode, victor,
rounds, aggregate losses, engines destroyed, wall damage. Composition, loot,
stamina and veterancy stay with the combatants — an army's makeup is
intelligence you pay spy turns for.

---

## Open / TBD

- [ ] **Race spread is 34.6 points** in open-field raids — but that figure
      measures one axis and must not be read as a balance defect on its own.
      Trolls (siege 1.4, stone 1.6) and Dwarves (walls 1.25, ore 1.4) are the
      siege and fortress races; losing field raids is what they trade away.
      Balance is whether every race has a *path to winning an age* — production,
      ranking, siege, defence, or the shadow war — not whether they all win the
      same fight. The sim needs broadening to score all of those before any
      multiplier moves. See the tuning backlog in `todo.md`.
- [ ] **The archer phase is the one genuine suspect.** It fires first and
      spreads proportionally, so it can decide a raid before cavalry or footmen
      swing — which would make archer multipliers worth more than any other unit
      stat regardless of race intent. Test by reordering or damping phase 2
      BEFORE concluding anything about races.
- [ ] Tune the anchor against real play once an age has run.
- [ ] Simultaneous-attack / reinforcement rules for coordinated clan assaults.
