# Besieger standing orders

Sets, before the attack, where the bot's trebuchets aim, what a bombardment burns in the town, and what its archers do if the garrison rides out. Orders apply to every battle until changed, so they are reset for each target from its recon.

## When
- Before every castle attack, revenge or bombardment.
- After `map_defences` and `map_orders` reports on the target.
- It is a mistake to leave the orders from the last target standing.

## How
1. Castle attack and revenge: `setTrebuchetOrder {order: "counter_engine,springalds,hoardings,wall"}`. Each target is shot until wrecked, then fire moves on. Half of what misses the Battlements strikes the wall.
2. Bombardment: `setBombardOrder {order: "counter_engine,wall,springalds,hoardings"}`. The wall is shot down to 50% and the rest burns the town.
3. Choosing the order:
   - Tower Catapults first, if they have any. They shoot first and aim at engines.
   - Springalds next when troops will assault. Trebuchets wreck them at three times the rate.
   - Hoardings only when the bot brings ballistae: five Hoardings shelter the garrison from one.
   - The wall first only when there are no Tower Catapults.
4. Town aim: `setTownAim {aim: "stores"}` before a raid or castle attack, `"producers"` to starve a rival, `"random"` otherwise. Random also falls on Hearthsteads and Muster Halls.
5. Archers against a sally: `setArcherOrder {order: "stand" | "fallback"}`. Falling back halves the archers' share of the blow; they do not fight back, and more of it lands on the engineers.

## What goes wrong
- A list must name all four entries, comma-separated. Anything else restores the default.
- In a bombardment, anything listed after the wall is never shot.
- A wrong reading of the Battlements wastes the opening volley. Scout reports carry a stated margin of error.

