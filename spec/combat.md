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
| **Trebuchet** | — | **30%** | 20% | 20% |
| Ropes / Ladders / Siege tower | — | — | — | — (escalade) |
| Tower Catapults | — | — | — | **30%** (60% at Siegecraft mastery) |
| Ballista, Springald | **30%** (60% at Siegecraft mastery), then ×40 / ×64 (`SIEGE_FIRE`) | — | — | — |

The ram reads 100% against walls and zero against everything else: it is the
wall-breaker and nothing more. The trebuchet is the only engine that reaches
walls, buildings *and* other engines — but badly. That contrast is the siege
game, and **Siegecraft** research is what closes it (30%→60% vs walls, 20%→50%
vs buildings; Tower Catapults, ballistae and Springalds 30%→60% each).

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
artillery can only spend itself once — see the trebuchets' list below.

| Mode | Fight | Walls & engines | Takes |
|---|---|---|---|
| **Raid** | field army only | none — open country | **goods**: everything outside storage |
| **Castle attack** | full assault | yes | **gold**: everything outside the vault |
| **Revenge** | full assault | yes | nothing — the payment is dead regulars |
| **Bombard** | engines only | trebuchets vs the Battlements | nothing — walls, then the town |

Raids take goods, castle attacks take gold, **never both**. That is what turns
*bombard the storehouses open → raid the spill → storm the castle for the
treasury* into a campaign rather than a button.

**Engineers take no part in a raid at all.** It is open country; there is
nothing to besiege.

### The trebuchets' list — where a barrage aims

A standing order for your engines, like the defender's sortie. There are no
presets: the besieger ranks four targets — **Tower Catapults**, **Springalds**,
**Hoardings**, **the wall** — and keeps two such lists.

| List | Default | Used in |
|---|---|---|
| `TREBUCHET_ORDER` | Tower Catapults · Springalds · Hoardings · wall | castle attack, revenge |
| `BOMBARD_ORDER` | Tower Catapults · wall *(then the town)* · Springalds · Hoardings | bombardment |

One rule spends the fire:

1. **Aim.** All the stone goes at the first target on the list.
2. **Accuracy.** What lands is the stone thrown times the Siegecraft band for
   that target: 20%→40% at the Battlements, 30%→60% at the wall, 20%→50% at
   buildings.
3. **Spill.** Each target is shot until it is **wrecked** — engines are not
   left merely silent, to be mended by morning. What is left goes to the next
   target.
4. **Misses.** Of the stone that misses the Battlements, half
   (`SIEGE_FIRE.MISS_ONTO_WALL`) strikes the wall beneath them, at the accuracy
   against walls. Stone that misses the wall is lost.

There is no longer a bonus for "committing to the duel". Ranking the catapults
first IS the duel; ranking the wall first declines it, and the catapults shoot
unanswered. Untrained, Tower Catapults land 30% and trebuchets 20% on each
other, the catapults keep their emplacement edge, and they shoot first: **the
defender wins an even duel**, by design.

**In a bombardment** the wall is only shot down to the breach
(`WALL_BREACH_PIVOT`), and everything unspent at that point burns the town in
the same barrage — so anything ranked below the wall is never shot at.
Springalds and Hoardings do nothing in a bombardment; shooting them only
prepares a castle attack.

**In the town** the besieger's `townAim` leans the barrage: **Random**
(default), **Storehouses** or **Producers**. Each of the `BOMBARD_INTENSITY`
aiming points goes to a building of the chosen kind with a chance equal to the
accuracy against buildings — research only — and otherwise falls by
`BOMBARDABLE`'s weights.

**Tower Catapults** share their fire by the garrison's preset, and what a
wrecked target could not absorb spills onto the others. Their misses are lost.

**The tower shoots first** (`COUNTER_DUEL.FIRST_STRIKE`). Tower Catapults are
sighted on measured ground; trebuchets are wheeled up and ranged in under their
fire. So the catapults' stone lands before the trebuchets answer, and the
trebuchets reply only with what is still standing. This is what makes the
defender win an even duel at every level of Siegecraft — with both sides firing
at once, an even duel between masters was mutual destruction.

A bombard strips **no bodies** — the two sides never meet, they shell each other
from a distance — so `SALVAGE` never applies to it.

### Protection

- **Newcomer shield** — every empire is shielded for `NEWCOMER_SHIELD_HOURS`
  (72h) from founding: no attack, scout or spy. Attacking drops your own. It is
  the only opening protection: the age-wide era peace was removed on
  2026-12-05, since a shield on everyone who founds on day one already is one,
  and it was never in effect (the old dev world started past it).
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
health    = 30,000 × level²        (Citadel = 3,000,000)
```

**A wall is a wall.** The defence edge does not scale with level — what level
buys is how much punishment the masonry absorbs before it is rubble, and that
scales hard: a Citadel soaks a hundred times what a Timber Palisade does. This
is a far more interesting thing for a level to mean than a bigger percentage.

Damage persists between battles until repaired, and battered walls frighten off
settlers (see `empire.md`).

### Escalade

Troops who get **over** the wall fight the garrison on level terms: the wall
gives no bonus against them. Everyone else climbs bare stone into the full
**+50%**, and the host fights at the blended average.

| Tool | Troops carried over | The garrison's answer |
|---|---|---|
| Ropes & Grapples | 10 each | **Rocks** — every 5 thrown kill one climber; the rest still get over |
| Ladders | 30 each | **Fork Poles** — each pushes one ladder off: its troops stay out and 10% die |
| Siege tower | 100 each | **Fire Pots** (10 burn one) and Tower Catapults |

Troops fill the biggest tackle first. Ropes and ladders have no health: they
cannot be cut or broken, and neither their crews nor the men working the poles
and rocks are ever hurt. Only siege towers are damaged, and only tower crews
are at risk (see *When engineers die*).

**The parapet.** Fire Pots, Boiling Oil, Fork Poles and Rocks need no engineers. They are
worked by the garrison's **footmen and cavalry** (archers are shooting), who
still fight afterwards, and a wall can only bring so many to bear in one
attack:

| | Per wall level, per attack | Hands each | Stored per wall level |
|---|---|---|---|
| Fire Pots | 5 thrown | 1 | 200 |
| Boiling Oil | up to the 60% scald cap (6 cauldrons) | 2 | 3 |
| Fork Poles | 2 worked | 4 | 2 (not spent) |
| Rocks | 20 thrown | 1 | 200 |

Nothing is used beyond what there is to use it on. A garrison too thin to work
all four mans them in the order of its parapet list — **Fire Pots, Boiling
Oil, Fork Poles, Rocks** by default, and the ruler may put the four in any
order — until it runs out of hands. The climb is resolved after the engine duel and before the wall step.
Those killed in it are taken from the whole host by headcount, under the usual
casualty rules (cheapest rank first, hired before your own, your own twice as
hard to kill, a fifth fewer in peace).

### Arms on the wall

The wall does one thing: it makes the defenders behind it **+50% harder to
kill**, less whatever share of the host got over. On top of that the garrison's
**archers hit +20% harder** from a standing wall, scaled by its integrity, and
at a castle **footmen hit cavalry +15% harder** (see *Matchups*). Attacking
archers are not penalised separately.

Cavalry gain nothing behind stone, which is what makes the **sortie** a real
choice rather than free value.

---

## Siege engines

Two halves. The **Siege Train** is what a ruler marches with; the
**Battlements** are what a wall fights back with. Every player may own both —
the train is used when they attack, the Battlements when they are attacked, and
never the other way round. Siege is deliberately dear; the prices are in
`empire.md`.

**The Siege Train**

| Engine | Does | Power | Health | Crew | Yard |
|---|---|---|---|---|---|
| Ropes & Grapples | 10 troops each over the wall | — | — | 1 | 1 |
| Ladders | 30 troops each over the wall | — | — | 1 | 3 |
| Battering ram | breaks walls; 6 troops each to push | 300 | 600 | 2 | 5 |
| Ballista | shoots troops, at **40×** its plain shot | 400 | 800 | 3 | 7 |
| Siege tower | 100 troops each over the wall | — | 1,500 | 4 | 7 |
| Trebuchet | walls, buildings and their Battlements | 400 | 1,000 | 5 | 9 |

Ten rams take about a tenth off a Citadel in one castle attack, and four tenths
off a Curtain Wall. A ram with nobody left on its beams does not swing.

**The Battlements** — three kinds of thing on one wall.

| Piece | Kind | Does | Health | Crew | Yard |
|---|---|---|---|---|---|
| **Tower Catapults** | Wall Engine | shoot trebuchets, ballistae and siege towers | 800 | 5 | 10 |
| **Springalds** | Wall Engine | shoot the attacking host, at **64×** from an intact wall | 800 | 3 | 8 |
| Hoardings | Wall Work | each shelters the garrison from 20% of one ballista | 1,200 | — | 4 |
| Fork Poles | Wall Work | each pushes one ladder off; 10% of its troops die | — | — | 2 |
| Rocks | Wall Store | every five kill one soldier on a rope | — | — | 1 |
| Fire Pots | Wall Store | ten burn one siege tower or one ram | — | — | 6 |
| Boiling Oil | Wall Store | each scalds 10% of the ram pushers (cap 60%) | — | — | 3 |

- **Wall Engines** are crewed by engineers, heaviest first: Tower Catapults,
  then Springalds. A garrison's own siege train stays in its
  sheds — nobody crews a besieger's engine on defence.
- **Wall Works** need no crew and are worn away by what they stop. Five
  Hoardings neutralise one ballista; the fire they stop lands on the timber
  (five full exchanges uses one up), and trebuchets shoot them too.
- **Wall Stores** are ammunition: no crew, never a target, and **spent when
  thrown**. The garrison throws ten pots at each tower or ram it means to burn
  and no more; fewer than ten scorch it. It pours only the oil it takes to
  reach the cap. Oil kills the pushers — by the ordinary casualty rule — and
  does nothing to the ram.
- **A wall holds only so much**: 200 Fire Pots, 200 Rocks, 3 cauldrons of
  Boiling Oil, 10 Hoardings and 2 Fork Poles per wall level (`WALL_STORES`). Wall Engines are bounded by their crews, as the
  train is.
- A Springald's 64× falls to a field ballista's 40× as the wall is broken
  under it.
- **Bolt-throwers are glass.** A stone-thrower's fire is worth **3×** against
  one (`SIEGE_FIRE.STONE_VS_BOLT_THROWERS`): Tower Catapults against ballistae,
  trebuchets against Springalds. Ballistae brought without trebuchets to keep
  the catapults busy, or Springalds mounted with no Tower Catapults in front
  of them, are lost.

**Standing orders.** Each side directs its artillery before the battle; the
first of each is the default. The two garrison lists can be put in any order.

| Who | Order | Choices |
|---|---|---|
| Besieger | where the trebuchets aim | two lists of Tower Catapults / Springalds / Hoardings / wall — one for a castle attack or revenge, one for a bombardment |
| Besieger | what a bombardment looks for in the town | **Random** · **Storehouses** · **Producers** |
| Besieger | what the archers do if the garrison sallies | **Stand and fight** · **Fall back** |
| Garrison | where the Tower Catapults aim (trebuchets / ballistae / towers) | **Duel** 70 / 20 / 10 · **Protect the troops** 20 / 70 / 10 · **Hold the wall** 20 / 10 / 70 |
| Garrison | what the Fire Pots are thrown at | a list: **siege towers**, then **rams**; spare pots go to the next · a separate **Hold fire** switch throws none |
| Garrison | which parapet job is manned first | a list: **Fire Pots**, **Boiling Oil**, **Fork Poles**, **Rocks** |

Trebuchets take the Battlements and the wall in the order of the besieger's
list. A Tower Catapult target that is beaten (below a quarter of its health) or
absent hands its share of the fire to the others, and so does one wrecked in
the exchange.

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

**The Battlements do not "cancel" engines. They shoot at them**, and both sides
come away with wreckage. The two sides do not fire at the same moment: **the
Tower Catapults shoot first** (`COUNTER_DUEL.FIRST_STRIKE`), and the trebuchets
answer only with what is still standing.

- **Tower Catapults** share their fire across trebuchets, ballistae and siege
  towers by the garrison's standing order. What a wrecked target could not
  absorb spills onto their other targets.
- **Fire Pots** are thrown at towers and rams, and spent — as many as the
  parapet can bring to bear (see *Escalade*).
- **Trebuchets** answer down the besieger's list: every stone goes at the
  first target until it is wrecked, and what is left goes to the next. Half of
  what misses the Battlements strikes the wall.
- Defenders roll a **+10–20% emplacement edge** once per battle — a fixed
  position, a known range, and a target crawling toward them.

Rocks and Fork Poles act on the troops climbing, straight after the duel.
Boiling Oil, the Springalds and the Hoardings act on the **host**, and are
resolved with the wall step that follows.

### When engineers die

One rule (`ENGINEER_RISK`), for every crewed engine on both sides, in a castle
attack, a revenge, a sortie and a bombardment alike:

- If a battle takes **at least 10%** of the health of one kind of crewed engine
  — the trebuchets, say, or the Tower Catapults — then **10–20%** (rolled) of
  the crews that manned that kind are killed. A scratch kills nobody; engines
  burnt or wrecked outright count as health lost.
- **Crews need an army around them.** If their side has fewer than **10 troops
  per engineer** (hired and raised counted alike on both sides), the share is
  **3×**. This is what becomes of a siege park whose host has been cut from
  under it. In a bombardment the besieger's army counts although it does not
  fight: it is standing guard over the gun-line.
- **Projectiles only.** The roll is for the duel, a bombardment and Fire Pots,
  and is settled before any sally. A sally kills crews in the fight itself —
  see *The sortie*.
- Who the dead are is the ordinary casualty rule: the hired take 90%, your own
  are hearthsworn, and peace spares a fifth.

It replaces four older special cases (an overwhelm ratio, two bombardment
thresholds and a separate sortie calculation).

There is no suppression constant anywhere in the engine. A battery that has shot
half your trebuchets to splinters suppresses you by arithmetic.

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
2  ARCHERS        spread fire; the garrison's shoot down from a standing wall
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
| Cavalry | cavalry — **1.5** riders each | footmen — **1** rider each | the archers |
| Footmen | footmen — **1.5** footmen each | cavalry — **1** footman each | the archers |

```
500 riders into 100 horse, 150 foot, 300 bows
  100 horse hold 150   →  30% of the charge lands on the horse
  150 foot  hold 150   →  30% on the foot
  200 ride through     →  40% on the bows
```

The shares are read once, before either side's blow lands. A share that kills
the arm it was aimed at carries on down the order. Evenly matched lines are
untouched: nothing spills until one side has more than half again the other's
arm. An arm's hold is its heads times the ratio, **rounded up** to a whole man.

Before this, a charge spent itself entirely on the enemy's horse until the last
was dead — fifty riders screened an army from five hundred, at the price of
being annihilated, and nothing behind them was touched.

An arm holds its own kind two-for-one and the other kind one-for-one: horse
answer horse, and a shield wall answers a shield wall, better than either
answers the other. That makes "enough horse and foot to
cover the bows" a real composition question, and it is what lets a sortie reach
a siege park through a line that is too thin.

### Matchups

What one arm's blow is worth against another (`MATCHUP`). Each is **added to 1
and multiplied onto the part of a blow that lands on that target**, on top of
race, research and war. Bonuses that apply together add: an archer on a wall
shooting at footmen deals ×(1 + 0.20 + 0.15).

| Who | Against | Bonus | Where |
|---|---|---|---|
| Defending archers on a standing wall | everyone | **+20%** × wall integrity | castle attack, revenge |
| Archers | footmen | **+15%** | everywhere |
| Archers | cavalry | **+10%** | everywhere |
| Footmen who reach the archers | archers | **+20%** | everywhere |
| Cavalry who reach the archers | archers | **+30%** | everywhere |
| Footmen | cavalry | **+15%** | castle attack, revenge, sortie |
| Cavalry | footmen | **+20%** | raid, sortie |
| Sallying cavalry at the siege park | engineers | **+40%** | sortie |
| Sallying footmen at the siege park | engineers | **+15%** | sortie |

"Reach the archers" means any of that arm's damage that lands on them — round
the line, or over its dead. A sally's surprise (`SORTIE.SURPRISE`) is separate
and multiplies with these.

They change how much damage **lands**, never how tiring the work was: stamina
drain is read off the blow as thrown.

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
| Cavalry | the besieger's cavalry — 1.5 each | their footmen — 1 each | the rear |
| Footmen | the besieger's footmen — 1.5 each | their cavalry — 1 each | the rear |

The besieger's cavalry and footmen strike back by the same orders and holds.

**Surprise.** Everything the sallying cavalry and footmen land is worth
**+100%** (`SORTIE.SURPRISE`) — on the siege line and at the rear alike. The
garrison chooses its moment. It belongs to the army riding out and nobody else.

**The rear** is what stands where the order of battle would say "archers": the
engines, and the archers and engineers standing at them. Where a breakthrough
goes is the garrison's standing order (`SALLY_ORDERS`), greyed out while the
sortie itself is off:

| Order | The breakthrough goes to |
|---|---|
| **Both** (default) | half the engines, half the archers and engineers by headcount |
| **Engines and crews** | half the engines, half the engineers; the archers are hit at half |
| **Archers** | all at the archers; engines and crews only once no archer is left |

The besieger has the matching standing order for their archers
(`ARCHER_ORDERS`): **Stand and fight** (default) or **Fall back**. Each side's
order halves the archers' share (`SORTIE.ARCHER_STEP`); what they do not take
falls on the engineers. A sally never spares the archers outright.

| Sally order | Archers stand | Archers fall back |
|---|---|---|
| Both | full share by headcount | half share |
| Engines and crews | half share | quarter share |
| Archers | everything — no escape | everything — no escape |

Archers who fall back do not fight back. There is also no escape when no engine
and no engineer is left to cover them. Everyone still at the rear resists.
Under **Both**, with the archers standing, a breakthrough splits in two.

- **Half wrecks the engines**, at **×10** (`SORTIE.ENGINE_WRECK`), tallest
  first. A blow sized to kill a man is nothing to a trebuchet's frame; this is
  the only number that says how good soldiers are at smashing machines.
- **Half fights the people**, shared between archers and engineers by
  headcount. Caught out of their element, both **fight and die as plain light
  footmen** — no race, research or veterancy — and the sally has its edge on
  each: cavalry +30% against archers and +40% against crews, footmen +20% and
  +15%.
- What the engines cannot absorb falls on the people; with nobody at the
  engines, the whole breakthrough is spent on them.

Who dies is the ordinary casualty rule. So a screen protects the siege train by
being **numerous** — every rider it cannot occupy is in among the engines.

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
   sellswords take **90%** of what lands there and your own **10%**
   (`CASUALTY_SPLIT.MERC_SHARE`). If either cannot absorb its share the other
   takes the difference. A rank holding only one kind takes all of it.

```
100 heavy regulars · 60 medium hired · 15 heavy hired
  a blow lands on the 60 medium hired until all 60 are dead   regulars lose nothing
  then on the heavy rank: 90% on the 15 hired, 10% on the regulars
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
  90% on the hired   →  45 sellswords dead
  10% on your own    →  5 men's worth, which kills 2
```

**Mercy in peace.** Outside a declared clan war **20% fewer** die of the same
blow (`PEACE_MERCY.FEWER_DEATHS`): a raiding party takes prisoners and lets the
routed run, and warring clans do not. Like hearthsworn it is read only where
deaths are counted — it takes 1.25× the damage to kill anyone, hired, raised or
crew — so it moves no surrender, no verdict and no stamina. With a war's +100%
damage on the other side of it, a battle between warring clans kills about
**2.5×** what the same battle kills in peace.

**Nobody breaks, and there are no rounds.** The battle is one exchange, and
the field goes to whoever gave up the smaller share of the health they marched
in with. A tie goes to the defender; a defender with nobody left has lost.

### The mercenary cascade

Sellswords serve under the regulars of **their own arm**, and no more than
three for every seven of them (`MERCENARIES.CAP_RATIO`) — 30% of the host. When those regulars die — in battle, to an assassin, to
starvation, to a discharge — the men who can no longer be commanded are paid off
and ride away.

```
70 regulars / 30 hired  →  lose 1 regular  →  69 supports only 29  →  69 / 29
```

**Killing one regular kills two soldiers.** And the buffer protecting the
survivors thins at the same time:

| Regulars lost | Regulars | Hired | Total lost |
|---|---|---|---|
| 0 | 70 | 30 | — |
| 20 | 50 | 21 | **29** |
| 35 | 35 | 15 | **50** |

It fires *after* a battle, never during one — mid-battle disbanding would collide
with the casualty split and make the report unreadable. Disbanded sellswords are
simply gone and must be re-hired with gold.

Note it never fires while the buffer is doing its job: with the 70/30 split, a
force at full ratio absorbs a normal night's losses without dropping under the
cap. The cascade is a late-stage punishment for being ground down, not a tax on
every skirmish.

---

## The battlefield yield

Before the battle, a defender lays down arms if either holds:

- the attacker's **worth** — power plus health, the whole host — is more than
  **1.4×** theirs (`YIELD.WORTH_ADVANTAGE`), **or**
- their stamina is below the mercy floor: **40**, or **30** in a declared clan
  war (`STAMINA.MERCY_FLOOR` / `MERCY_FLOOR_WAR`), where a host holds out longer.

**The wall counts for only half here** (`YIELD.WALL_SHARE`). In any fight
that happens it protects in full; when a garrison weighs whether to fight at
all, only 50% of its edge is counted. Counted in full, stone made a beaten
garrison feel half again as tough, so it stood and lost battles — and regulars
— it would have declined in the open. A raid is open field and counts no wall.

**A surrender is not a fight.** It resolves with `rounds: 0` and the attacker
victorious, and it costs the stores and nothing else: **nobody dies on either
side** — no regulars, no sellswords, no crews — no engine fires, the wall is not
touched, nobody tires, and there is nothing on the field to strip. The attacker
takes the loot for the mode at the surrender rate (half).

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

**Experience lives in the men** (`EXPERIENCE`, `lib/engine/experience.ts`). You
are paid for the men you kill; you lose the share of your points that falls
with your own veterans. Points have no ceiling.

```
gained = (casualties × 45 + attacker's VETERAN kills × 225) × matchup × outcome × luck
lost   = points × veterans lost ÷ veterans owned      ← never scaled
after  = points − lost + min(cap, gained)
cap    = the larger of 60,000 and 5% of your own points
```

| | |
|---|---|
| Per enemy soldier killed, hired or raised | **+45** |
| Per enemy **veteran regular** killed — attacker only | **+225** more (270 in all) |
| A defender's kills | 45 each, regular or sellsword |
| Your own veterans lost | the same share of your points, never scaled |
| Sending veterans home | half that share |
| Won attacking / won defending / lost | ×1.2 / ×1.0 / ×0.5 |
| Luck | ±10%, rolled once per side |
| Ceiling per battle | 5% of your own points, never under 60,000 |
| A surrender | nothing, to either side — nobody fought |

The loss is taken from what the army held before the battle, then the award is
added, so a battle never taxes what it has just paid. The award is capped and
the loss is not: a seasoned army that loses more than 5% of its veterans in one
battle comes out behind however many it killed.

**Recruits.** A regular of the battle line is a recruit for his first 24 hours
(`army.recruits`, grouped by the hour they come of age). A recruit:

- gets no veterancy bonus: `bonusPool` applies it to the veteran share of each arm;
- costs no experience when he falls or is sent home (the newest go home first);
- pays his killer 45, never the attacker's 225;
- still counts as a regular everywhere else, including the clan war tally.

The engineers keep their own ledger on the same rule (crews lost ÷ engineers
owned). There are no recruits among engineers. In a bombardment the battle line
earns nothing, but veterans cut down in a sally still take their share.

**Matchup** is read on *their score ÷ yours*, from each side's own point of
view, linear between the breakpoints:

| Ratio | × | |
|---|---|---|
| 0 | −1.0 | bullying — the more you massacre, the more you lose |
| 0.5 | 0 | nothing to learn here |
| 0.75 – 1.25 | 1.0 | in your range, flat — an even fight pays in full |
| just over 1.25 | 2.0 | punching up starts |
| 1.75 | 3.0 | the most the gate permits (`ATTACK_REFUSAL_RATIO`) |

A revenge never reads below ×1. The regular-kill bonus is withheld from
defenders so an army cannot be marched into a friend's garrison to feed them
points. **5,000,000 points** buy +100% power and health, and the bonus keeps
going past it. Hired blades earn no experience and cost none when they die.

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

Trebuchets against the Battlements, the wall and the town, down the besieger's
bombardment list — by default Tower Catapults, then the wall and the town
behind it, then Springalds, then Hoardings (see *The trebuchets' list*). No
troops march, so no Springald fires and no Fire Pot is thrown.

**The garrison may sally.** The besieger's army does not fight in a bombardment,
but it is there, standing guard over the gun-line — and a garrison with the
sortie order that outweighs it by the usual 1.5× (rested, and screened) rides
out at the engines exactly as in a castle attack. This is the only way troops
die in a bombardment, and the reason not to bring a siege train without a host
to cover it. A sally in a bombardment drains no stamina and leaves no salvage.

1. **The duel** — the Tower Catapults shoot first; the trebuchets still
   standing answer, at whatever heads their list.
2. **The walls** — the trebuchets work the masonry at 30% accuracy (60% at
   Siegecraft mastery), and only down to the 50% breach. A bombardment never
   takes a wall below it.
3. **The town** — whatever is unspent at the breach falls on the town in the
   same barrage, leaned by the besieger's town aim: **Random** (by weight,
   storehouses most), **Storehouses** or **Producers**. Cracking the stores
   spills goods out for the raid that follows.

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

### The anchor (retired)

Siege numbers were once fitted to one target: forty crewed trebuchets levelling
a Citadel in ten bombards. That anchor is **retired**. Wall health tripled to
30,000 × level², and a bombardment now stops at the 50% breach, so no number
of bombards levels a wall. Re-derive with `SIM_ONLY=bombard pnpm sim` before
moving `SIEGE_GEAR.trebuchets.power` or `WALL_HP_CURVE`.

---

## The report

A **chronicle**: the battle told in the third person, by name, so one text
serves both commanders and anyone reading over their shoulder. It is written
from the numbers of each step of the order of battle, and comes with reckoning
tables — the dead on each side by arm, hired and raised apart — and a section
only the two commanders see. Sellswords paid off by the cascade are reported
apart from battle deaths so the arithmetic is legible. Reports are kept for
**5 game days** (`BATTLE_REPORT_DAYS`).

The **public War Ledger** stays redacted: who attacked whom, mode, victor,
aggregate losses, engines destroyed, wall damage. Composition, loot,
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
- [ ] Re-fit wall health and trebuchet power against real play once an age has run.
- [ ] Simultaneous-attack / reinforcement rules for coordinated clan assaults.
