# X / Twitter Threads

Draft threads distilled from the three blog articles. Each tweet is numbered
and kept under 280 characters; post as a thread in order.

---

## Thread 1 — One JSON document (from blog-01)

**1/**
My multiplayer war game stores its entire world — every player, clan, battle,
market order — as ONE JSON document.

Not a players table. Not an ORM. One blob, read whole, written whole.

This sounds naive. It has now survived three real scaling problems. 🧵

**2/**
It works because the game engine is pure:

(state, command) → (newState, events)

No DB calls, no clocks, no hidden RNG — randomness is injected. Every battle
is replayable. 659 unit tests, ~4 seconds, zero infrastructure.

**3/**
If the game is a pure function over the world, storage has ONE job: hand the
function its input, keep its output.

Postgres becomes a document store — one versioned JSONB row. In dev it's a
file on disk. The engine can't tell and doesn't care.

**4/**
Problem 1: two serverless instances save at once. Last write wins, silently.
A battle un-happens. Gold double-spends. No error anywhere.

Fix: compare-and-swap. Save only where version = what you loaded. 0 rows
updated → someone beat you → reload, replay, retry.

**5/**
Problem 2: scale. The real fix is older than most databases — ONE always-on
process owns the world.

Whole world in memory. Commands through an in-process queue (an array and a
promise chain). Persistence = disk snapshot + append-only command log.

The MUD model. It's absurdly effective.

**6/**
"Where's the message broker?"

There isn't one. A queue would deliver commands to… the same single consumer,
while turning request/response into correlation IDs and reply queues.

Durable replay is the command log's job. That's storage, not delivery.

**7/**
Problem 3: the wire. World is 451KB at 19 players → ~5MB at 500. And a fresh
copy traveled on EVERY page view. That's ~100GB/day of bytes the reader
already had.

**8/**
Fix, in layers:
• rev tags → unchanged world = empty 304
• gzip → ~10× (game state is names, keys, zeroes)
• delta sync → world cut into per-player sections, each tagged with the rev
it last changed at. "I hold rev 41" → you get only what's newer.

**9/**
The trick that makes deltas trustworthy: sections are compared by their
SERIALIZED STRING — which was already being paid for.

A false "changed" costs bytes. A missed change is structurally impossible,
because the string IS the payload.

**10/**
Measured live: a one-player change travels as a 2KB delta against a 17KB
world. The ratio only improves with scale — a click still touches one or two
players when there are 500 of them.

Pages never changed. They still say "give me the world."

**11/**
What to copy: start with the blob.

Every scaling problem it produced had a boring incremental fix — a version
column, then one process, then a diff.

At no point did the game itself change at all. That's what an architecture is
for.

---

## Thread 2 — 498 sprites, no artist (from blog-02)

**1/**
I can't draw. My war game has 498 pixel-art sprites — buildings with growth
stages and damage states, 6 playable races, a UI carved from wood.

All of it AI-generated with PixelLab, driven from the same terminal as the
code. The rules that made it work: 🧵

**2/**
Rule 1: a sprite is an OBJECT, not a prompt.

Generate each building once as an object, then ask for *states* of it —
upgrade stages, hurt, wrecked. Never re-describe, never re-roll the base.

That's how 172 building images stay one family instead of 172 strangers.

**3/**
The damage art isn't decoration — it encodes a mechanic. Bombardment destroys
CAPACITY, not occupants: a shelled town keeps its people but takes no new
settlers until the roofs are mended.

So "hurt" must look repairable and inhabited. Rubble would teach the player
the wrong rule.

**4/**
Art completeness is unit-tested. A vitest suite walks every bombardable
structure's stage ladder and fails if any stage is missing its hurt or wreck
band.

Add a stage → the test tells you what to draw next. Art as CI.

**5/**
Rule 2: six races, and every player sees their own people. An orc's farmer is
an orc. 102 unit sprites in 6 folders, same silhouettes so *rank* reads
before race does — at 72px, in a table row.

The "raceless" defaults were byte-identical to human. Deleted; code resolves
default → human/.

**6/**
Rule 3: the UI art is furniture, not screenshots. One 56KB wood-plaque PNG
becomes every button, tab and rail via CSS nine-slice:

border-image: url("/art/ui/button-wood-trim.png") 30 30 fill / 11px 15px;

Whole visual identity ≈ a dozen requests, cached for a day.

**7/**
The one non-negotiable for pixel art in a browser:

image-rendering: pixelated;

…and integer scaling only. Bilinear smearing is how pixel art dies.

**8/**
Rule 4: generate to the mechanic, not the mood. Every art request started
from a game rule. When the mechanic changed, the art was wrong — and that's
the correct direction of causality.

The reverse (mechanics bent to fit pretty art) is how games end up incoherent.

**9/**
Honest costs: generation budget (the damage-art rollout ran out of monthly
generations two wreck states short of done) and art DIRECTION time, which
doesn't disappear because a model holds the pen.

Choosing what exists and what it means is still the job.

**10/**
Result: an entire game's visual identity, six races deep, tied to a damage
system the engine actually exercises — by one person, in the margins of
building the game.

The gnoll farmer is my favourite. He looks so tired.

---

## Thread 3 — I don't pick the numbers (from blog-03)

**1/**
Balancing my war game, I follow one contract with my AI pair:

Build the mechanism. Generate the data. The HUMAN picks the numbers.

It produced better balance than intuition ever did — and found the worst bug
in the game's history. 🧵

**2/**
The tooling: five simulation harnesses that march thousands of seeded battles
through the REAL combat engine — no mocks — and print tables.

A test asserts "the sortie fires at 1.5× riders." A harness answers "so what
happens to my army?" across every size × screen × 400 seeds.

**3/**
Finding 1: footmen die of DURATION, not weakness.

They have the most health — and kept dying most. Why: least damage per point
of survivability → battles run 3× longer → more exchanges for damage to walk
past the mercenary screen.

Time on the field is a cost.

**4/**
Finding 2: higher stamina drain makes battles LESS lethal.

Drain scales with intensity, so exhaustion is self-limiting — armies that
tire faster disengage sooner and go home alive.

The "more punishing" knob was a mercy knob. Only the table knew.

**5/**
Finding 3: a screen protects by being NUMEROUS, not good. Defending footmen
each occupy 2 riders — counted in men, not power.

Power decides who wins a clash. Numbers decide who's in it. Cheap light
troops became a real answer to cavalry.

**6/**
The real payoff isn't balance. Making numbers visible makes lies visible.

A harness table showed engineers vanishing across raid campaigns. Everyone
assumed attrition.

**7/**
A 5-line probe found the truth: EVERY raid in the game's history had silently
deleted every engineer on both sides. The battle write-back assigned a
not-fielded side's zero over the player's real count.

150 crews marched in. 0 came home. For months. Nobody noticed — the number
was never in front of anyone.

**8/**
Why the human picks the numbers: the machine's failure mode is inventing a
constant to fill every gap. Each one reasonable. Each one silently changing
the model the designer is reasoning about mid-experiment.

Mechanisms and measurements from one side. Decisions from the other.

**9/**
Last piece: every tuned constant lives in a balance catalog — value, range,
unit, and a paragraph of why — rendered as a public page players can read AND
an admin workbench with sliders.

A war game is a machine for generating arguments. Make it show its work.

---

*Posting notes: threads 1 and 3 land best with a screenshot of the actual
table/terminal output as the image on tweet 1; thread 2 wants a before/after
of a building's pristine → hurt → wreck ladder.*
