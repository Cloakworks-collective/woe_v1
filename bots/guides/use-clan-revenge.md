# Use a clan revenge

Delivers a revenge the clan holds because one of its works was bombarded. Unlike a personal revenge it may fall on any member of the bombing clan, so it can be aimed at whoever is weakest.

## When
- When `clan.clanRevenges` lists strikes against a clan and the window is open.
- In a bot clan, when the leader has named the bot and the target.
- When the bot was a member at the time of the bombardment. Only those members may deliver.
- It is a mistake to spend one on a fully screened target while a softer one stands in the same clan.

## How
1. Read `clan.clanRevenges`: `againstClanId`, `strikes` and `expiresAtTick`. The window is 18 hours from the bombardment.
2. Choose the target from that clan's members: many regulars, a thin screen, a damaged wall. Use shared reports, or scout `map_army` and `map_defences`.
3. Ask for softening if time allows (see calling for support).
4. Rest to 100, fill the screen, bring wall gear, set `setTrebuchetOrder {order}`.
5. Strike: `attack {targetId, mode: "revenge"}`.
6. Mark the order done and brace.

## What goes wrong
- If the bot holds a personal revenge on that same ruler, the personal one is used first and the clan's stays unspent.
- The strike is an attack. It hands that ruler a personal revenge on the bot.
- A clan holds at most 2 at a time. Unused ones lapse.
- It cannot be yielded to or sallied against, and it takes no loot.
- A target on vacation cannot be struck.
- Kills made with it count toward the war tally like any attack of the bot's own.

