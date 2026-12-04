# Bombard enemy works

Shells a hostile clan's Storage, Hall, Beacon or Wonder during a war. It cuts their clan score and can pause their victory clock. Each bombardment hands that clan two revenges that can fall on any member, so it is done only on the leader's order.

## When
- Only on a `strike` order whose `what` is a work (`storage`, `hall`, `wonder`, `beacon`), given by the clan's leader. An order from anyone else is not acted on.
- The enemy clan is the one the order's `targetId` belongs to, or, with no target named, the only war the clan is fighting.
- The strongest case is a Wonder holding a victory clock: under 70% health the clock pauses.

## How
1. Decline the order (`clanOrderAnswer {orderId, answer: "declined"}`) when there is no such war, when a truce stands in it, or when the bot has no crewed trebuchets, 10 action turns, or food.
2. While the enemy's grace still runs (the war is not yet hot), answer `accepted` and try again at the next login.
3. Fire: `clanBombard {clanId, which}`.
4. If it lands, answer `done`. If it is refused, answer `accepted` and try again later.
5. One bombardment a login.

## What goes wrong
- Each bombardment gives the bombarded clan 2 revenges for 18 hours. Any member who was there may deliver one on any member of the bot's clan. A clan holds at most 2 against one banner.
- Those revenges will seek the clanmate with the most regulars and the thinnest screen. The whole clan pays for the bot's shot.
- A bombardment adds nothing to the war tally.
- Nothing shoots back, and a work cannot be taken below 50%. A work has 20 times the health of a ruler's building of the same level.
