# Use a clan revenge

Delivers a revenge the clan holds because one of its works was bombarded. Unlike a personal revenge it may fall on any member of the bombing clan, so it is aimed at the thinnest garrison.

## When
- When `clan.clanRevenges` lists strikes against a clan, the bot was a member when the work was bombarded, and it has 10 action turns.
- Above all when a `strike` order with `what: "clan-revenge"` names the bot.
- Unordered, only with an LLM, and only when the bot is not standing down (fewer than 4 revenges open, no stand-down or shelter posture). On the rules alone the bot waits for an order.

## How
1. Read `clan.clanRevenges`: `againstClanId`, `strikes` and `expiresAtTick`. The window is 18 hours from the bombardment.
2. The target is the one the order names. Unordered, an LLM may name one; with none named, take the reachable member with the thinnest garrison label, then the lowest score.
3. Only members who are not shielded, away, allied or under truce can be struck. If the named target is out of reach, nothing is done.
4. Strike: `attack {targetId, mode: "revenge"}`. This playbook does not rest, hire or soften first.
5. Mark the order done: `clanOrderAnswer {orderId, answer: "done"}`. Then brace.

## What goes wrong
- If the bot holds a personal revenge on that same ruler, the personal one is used first and the clan's stays unspent.
- The strike is an attack. It hands that ruler a personal revenge on the bot.
- A clan holds at most 2 at a time. Unused ones lapse.
- It cannot be yielded to or sallied against, and it takes no loot.
- Kills made with it count toward the war tally like any attack of the bot's own.
