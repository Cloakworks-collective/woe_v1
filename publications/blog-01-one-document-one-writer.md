# One Document, One Writer, and a Ten-Minute Clock

*How a persistent multiplayer war game runs on a single JSON blob — and why
that turned out to be the right call, three times in a row.*

---

War of Empires is a persistent, turn-based multiplayer strategy game in the
old browser-game tradition: your empire keeps farming, taxing and mustering
while you sleep, the world ticks every ten minutes, and somewhere out there a
rival is counting your granaries. I'm building it as a solo project on Next.js
and Supabase, and the architecture underneath it is the kind of thing that
sounds naive until you watch it survive contact with real problems.

The entire world — every player, every clan, every battle, the market, the
chronicle — is **one JSON document**.

Not a table of players. Not an ORM. One document, read whole, computed on in
memory, written whole.

## The engine is pure, and everything follows from that

The game itself lives in a pile of TypeScript functions with one shape:

```
(state, command) → (newState, events)
```

Combat resolution, the ten-minute tick, banking, espionage, market fills —
none of it touches a database, a clock, or a random number generator it wasn't
handed. The RNG is injected, which means every battle is replayable and the
whole game is unit-testable without infrastructure. As of this week the suite
is 659 tests and runs in about four seconds.

Purity is what makes the one-document model coherent instead of lazy. If the
game is a pure function over the world, then the storage layer's only job is
to hand that function its input and keep its output. Postgres is used as a
document store: one versioned JSONB row. In dev it's a plain file. The engine
cannot tell the difference, because the engine never sees either.

There's a subtlety worth stealing here: for a tick-based simulation that
touches nearly every player every ten minutes, "load once, compute in code,
save once" genuinely beats thousands of row updates. The tick isn't a query
plan. It's a for-loop.

## Problem one: two writers, and the lie of last-write-wins

The naive version dies the moment two serverless instances save at once. One
save silently clobbers the other: a battle un-happens, a casualty resurrects,
gold double-spends. Nobody gets an error. That's the worst kind of bug —
corruption that looks like a working system.

First fix: **compare-and-swap**. The world row carries a version; every save
says "update where version = what I loaded." If zero rows come back, someone
beat you — reload, replay your command, try again. Silent clobbering becomes
a detected, recovered retry. That's insurance, not scale, and it was never
meant to be more.

## Problem two: scale, and the single writer

The real fix is older than most databases: **one always-on process owns the
world**. It holds the whole thing in memory, applies every command through an
in-process queue — an array and a promise chain, nothing more — and ticks
itself on a timer. Next.js becomes a thin forwarder: commands POST to the
service, reads GET a consistent snapshot. Persistence happens off the request
path as a disk snapshot plus an append-only command log, the classic
journal-and-checkpoint pair.

This is the MUD model, and it's absurdly effective. A single Node process
serializing in-memory commands handles thousands per second. Hundreds of
players is nowhere near the limit.

People keep asking where the message broker is. There isn't one, on purpose.
A queue would transport commands to… the same single consumer, while turning
request/response — a player needs their battle report back *in the same HTTP
response* — into correlation IDs and reply queues. The durable-replay job a
broker might do belongs to the command log, which is storage, not delivery.
HTTP into one process is the simple version *and* the correct one.

## Problem three: the wire, or how a 5MB book learns to travel

Here's the cost nobody bills you for until it's late: in service mode, every
page render fetches the world from the service. Today the world is 451KB with
19 players. At 500 players it projects to about 5MB — and a fresh copy was
traveling on *every page view*. Back-of-napkin at 500 players: on the order of
100GB a day, spent almost entirely on bytes the reader already had.

The fix landed in three layers, and the order matters:

**Revision tags.** The world only changes on a command or a tick. Every
snapshot carries its revision; a reader holding rev N gets an empty `304`
back. Between changes, a read costs a round trip and zero bytes.

**gzip.** The world is names, keys and zeroes — it compresses about tenfold.

**Delta sync.** The interesting one. The world is cut into *sections* — one
per player, one per player's inbox, one per remaining top-level key — each
tagged with the revision it last changed at. A reader says `?since=41` and
receives only the sections newer than that, plus tombstones for anything
deleted. Command responses carry the post-command delta beside the result, so
the page render after a click transfers a click's worth of change.

The trick that makes deltas trustworthy: sections are compared **by their
serialized string**, and the serialization was already being paid for — the
service stringifies the world once per state change regardless. A false
"changed" costs a few bytes. A missed change is structurally impossible,
because the string *is* the payload. The test suite proves merge ≡ truth
byte-for-byte, and a live probe against the running service confirmed it: a
one-player change travels as a **2KB delta against a 17KB world**, and the
ratio improves with scale, because a click still touches one or two players
when there are five hundred of them.

Pages never changed. They still say "give me the world" and read it from
local memory. What changed is what the wire carries.

## The side-store trick: growing without migrations

One more pattern worth taking. The world doc stays small by keeping only what
every page reads. Heavy or append-only data rides in **prefixed rows of the
same `world_docs` table**:

- `battle:<id>` — a battle's full prose log and muster roll, kilobytes each.
  The doc keeps a slim 300-entry index; only the report page pays for the
  detail. Rows are pruned after 45 days.
- `forum:t:<id>` — the forum's reactions, edit stamps, reply links and tags.
  The forum's own tables are fixed columns and I can't run DDL from the app —
  so new features land in side rows instead of migrations.

Battle docs are immutable once filed, which is what lets them bypass the
single-writer discipline entirely. Immutability is the cheapest concurrency
strategy there is.

## What I'd tell you to copy

Start with the blob. Really. The one-document model bought me a pure,
fully-testable engine and two years of not thinking about storage, and every
scaling problem it eventually produced had a boring, incremental fix: a
version column, then one process, then a diff. At no point did the engine —
the actual game — change at all.

The architecture documents its own ceiling now: past a few hundred concurrent
players, per-page projection endpoints are the next step. But the wire no
longer needs them at any population a single writer can carry, and a single
writer carries more than you think.

*War of Empires is in development. The world ticks every ten minutes whether
or not anyone is watching.*
