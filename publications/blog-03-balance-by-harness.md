# I Don't Pick the Numbers

*Balancing a war game with simulation harnesses: the designer decides, the
machine measures, and neither does the other's job.*

---

There's a moment in every strategy game's development where someone has to
decide whether a heavy footman should cost 600 gold or 800, and whether the
merc screen should absorb 70% of a blow or 60%. Most solo devs decide by
feel, ship it, and spend a year patching. War of Empires runs on a different
contract, and it's written into the project's working rules:

**Build the mechanism. Generate the data. The human picks the numbers.**

The result is a set of simulation harnesses that sit next to the test suite —
`cushionTest`, `sortieTest`, `castleTest`, `revengeTest`, `covertTest` — each
one a script that marches thousands of seeded battles through the *real*
engine and prints a table. No mocks, no simplified combat model. The same
`resolveBattle` the server runs, with the RNG injected so every run is
reproducible.

## What a harness answers that a test can't

A test asserts "the sortie fires when riders outnumber the screen 1.5×." A
harness answers "*so what happens to my army?*" — across three army sizes,
four screen strengths, and four hundred seeds each:

```
size | screen | sortie  | screen regs | archer regs | treb wear
 200 |    400 | no fire | 0 (0%)      | 0 (0%)      |  0%
 200 |    200 | held    | 8 (4%)      | 0 (0%)      |  0%
 700 |    175 | THROUGH | 15 (9%)     | 1 (0%)      | 11%
1500 |    188 | THROUGH | 31 (16%)    | 5 (0%)      | 27%
```

That table *is* the design conversation. The designer looks at it and says
"regulars should only die 5–10% of the time, 20% at the worst" — and the next
run says whether the mechanism delivers that, not whether it feels right.

## Three findings the tables produced that intuition never would have

**Footmen die of duration, not weakness.** The complaint was "we're still
losing too many regular footmen — they have the most health!" The harness
showed why: footmen deal the least damage per point of survivability, so
their battles run three times longer than archer battles — and every extra
exchange is another chance for damage to walk past the mercenary screen. The
fix wasn't buffing footmen. It was understanding that *time on the field* is
a cost, which reshaped how stamina drain works per arm.

**Higher stamina drain makes battles less lethal.** Sounds backwards. But
drain is proportional to intensity, so exhaustion is self-limiting — armies
that tire faster disengage sooner and everyone goes home alive. The harness
made a "more punishing" knob into a mercy knob, measurably, before it
shipped.

**A screen protects by being numerous, not by being good.** When the sortie
was rebuilt so defenders' footmen each "occupy" two riders — counted in men,
not power — cheap light troops became a genuine answer to cavalry, and the
tables showed the breakthrough cliff moving exactly where headcount said it
should. Power decides who *wins* a clash; numbers decide who's *in* it.

## The harness as bug detector

The most valuable output isn't balance at all. Making numbers visible makes
lies visible.

The best example: a harness table showed engineers vanishing between battles
in long raid campaigns. Everyone had assumed attrition. A five-line probe
script proved the truth — **every raid in the game's history had been
silently deleting every engineer on both sides**, because the battle
write-back assigned a not-fielded side's zero over the player's real count.
150 crews marched into a raid; 0 came home; nobody had noticed for months,
because the number was never *in front of anyone*.

Same story, smaller scale: a "sortie cavalry bonus" constant that a comment
swore was central to the design turned out to be referenced by nothing — dead
since the day it was written. Harness-driven work keeps forcing the question
"where does this number actually enter the formula?", and about one time in
ten the honest answer is *it doesn't*.

## The contract, precisely

The working rule that governs all of this deserves quoting, because it's the
part most AI-assisted projects get backwards:

> Build the mechanism as simply as possible, leave the existing constants
> where they are, and run the harnesses so there is data. The designer
> decides the tuning. When a change genuinely needs a new dial, say so and
> let them choose — do not name it, set it, and run with it in one step.

The machine's failure mode is inventing a constant to fill every gap — a
flat drain here, a cap there — each one reasonable, each one silently
changing the model the designer is reasoning about mid-experiment. The
contract kills that: mechanisms and measurements from one side, decisions
from the other. Every number in the balance files has a human fingerprint on
it, and every one of them earned its value from a table someone actually
read.

## Where the numbers live

The last piece: every tuned constant is declared once in a balance catalog —
value, range, unit, and a paragraph of *why* — which renders as both a public
"Codex" page (players can read every formula that governs them) and an admin
workbench with live sliders. The harness proposes, the designer disposes, the
catalog remembers, and the players can check the math.

A war game is a machine for generating arguments. The least you can do is
make the machine show its work.

*War of Empires' balance catalog currently tracks ~120 dials across combat,
siege, economy and espionage. The designer has final say on all of them. The
harnesses have opinions about most of them.*
