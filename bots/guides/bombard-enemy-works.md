# Bombard enemy works

Shells a hostile clan's Storage, Hall, Beacon or Wonder during a war. It cuts their clan score and can pause their victory clock. Each bombardment hands that clan two revenges that can fall on any member, so it is done only on the leader's order.

## When
- Only on an order from the clan's leadership naming the clan and the work.
- Only in a declared war, after the defender's grace is spent.
- Never during a truce.
- The strongest case is a Wonder holding a victory clock: under 70% health the clock pauses.

## How
1. Needs: crewed trebuchets (5 engineers each) and 10 action turns.
2. Fire: `clanBombard {clanId, which: "storage" | "hall" | "wonder" | "beacon"}`.
3. Nothing shoots back, and a work cannot be taken below 50%.
4. Repeat as ordered. A work has 20 times the health of a ruler's building of the same level, so one siege train will not crack it alone.
5. Mark the order done and tell the clan to brace.

## What goes wrong
- Each bombardment gives the bombarded clan 2 revenges for 18 hours. Any of its members who were there may deliver one on any member of the bot's clan. A clan holds at most 2 against one banner.
- Those revenges will seek the clanmate with the most regulars and the thinnest screen. The whole clan pays for the bot's shot.
- A bombardment adds nothing to the war tally.
- What damage does: a cracked Storage holds less and refuses deposits; a cracked Hall shelters less tax; a cracked Beacon gives less grace and watch; a cracked Wonder gives less of everything. A cracked work cannot be raised until repaired.

