# Besieger standing orders

Sets where the bot's trebuchets aim, what a bombardment burns in the town, and what its archers do if the garrison rides out. Orders apply to every battle until changed, so they are reset for each target from its recon.

## When
- When the bot has trebuchets and a target in view: a campaign under way, or a planned strike.
- When the standing orders differ from what that target's Battlements call for.
- Raids, castle attacks, bombardments and revenges set these orders themselves just before they strike.

## How
1. Read a `map_defences` report up to a day old. With none, scout `map_defences` and `map_orders` first.
2. Castle attack and revenge: `setTrebuchetOrder {order}`. First the Battlements they hold, in the order Tower Catapults (`counter_engine`), `springalds`, `hoardings`; then `wall`; then the Battlements they lack.
3. Bombardment: `setBombardOrder {order}`. Tower Catapults first if they have any, then `wall`, then their other Battlements, then the ones they lack.
4. Town aim: `setTownAim {aim: "stores"}`, unless a plan asks for `"producers"` or `"random"`. Random also falls on Hearthsteads and Muster Halls.
5. Archers: `setArcherOrder {order: "fallback"}` only when `map_orders` shows they sally and the bot's regulars are under 1.5 times their regulars and sellswords together. Otherwise `"stand"`.

## What goes wrong
- A list must name all four entries, comma-separated. Anything else restores the default.
- In a bombardment, anything listed after the wall is never shot.
- Falling back halves the archers' share of a sally's blow; they do not fight back, and more of it lands on the engineers.
- A wrong reading of the Battlements wastes the opening volley. Scout reports carry a stated margin of error.
