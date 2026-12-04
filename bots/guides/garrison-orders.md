# Garrison standing orders

Sets, ahead of time, how the garrison fights when attacked: whether it sallies, what a sally goes for, where the Tower Catapults aim and which parapet jobs are manned first. Orders apply to every battle until changed, and they are set from what attackers have been bringing.

## When
- After reading battle reports that show what besiegers bring. A castle lost with the wall unhurt came over the top.
- When the bot's own posture changes: hiding, or standing to fight.
- Before logging out in a war. Nobody can change orders while the blow lands.

## How
1. The sortie: `setSortie {enabled: true | false}`. The garrison rides out only if its footmen and cavalry outweigh the attacker's by 1.5 to 1, stamina is 70 or more, and hired foot and horse are at 70% of their cap. Turn it off when hiding or when regulars must not be risked.
2. The sally's target: `setSallyOrder {order: "both" | "engines" | "archers"}`. Use `engines` against a bombardment.
3. The Tower Catapults: `setCatapultOrder {order: "duel" | "troops" | "wall"}`. These lean the fire 70% onto trebuchets, ballistae or siege towers in turn. `duel` against bombardment, `troops` against ballistae, `wall` against towers.
4. Fire Pots: `setFirePotOrder {order: "siege_towers,rams"}` or the reverse; `setFirePotsHeld {held: true}` throws none.
5. The parapet: `setParapetOrder {order: "fire_pots,boiling_oil,forkpoles,rocks"}`. Against an escalade: `"forkpoles,rocks,fire_pots,boiling_oil"`.

## What goes wrong
- A list must name every entry, comma-separated. Anything else restores the default.
- A sally fights the cavalry and footmen steps again, and both sides bleed. Its blows land at double, and regulars die in it.
- A revenge is never met with a sortie, whatever the order says.
- An enemy scout's Map Standing Orders mission reads all of this.

