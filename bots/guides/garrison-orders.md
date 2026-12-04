# Garrison standing orders

Sets, ahead of time, how the garrison fights when attacked: whether it sallies, what a sally goes for, where the Tower Catapults aim and which parapet jobs come first. Orders stand until changed, and are set from the attacks since the last login.

## When
- With a wall, whenever the orders below differ from those standing. Wanted more once the peace is over, most within 5 days of a siege.

## How
1. Sortie: `setSortie {enabled}`. Off while the army is staying tired. Otherwise on if a ruler who bombarded the bot has a thin guard (ladder label None or Weak), or cavalry are 25% of the regulars or more; else off.
2. After a bombardment: `setSallyOrder {order: "engines"}` and `setCatapultOrder {order: "duel"}`.
3. Else, after an assault that killed regulars: `setCatapultOrder {order: "troops"}`.
4. An assault that hurt the wall brought rams: `setFirePotOrder {order: "rams,siege_towers"}`.
5. Else, a castle attack won without touching the wall came over the top: `setParapetOrder {order: "forkpoles,rocks,fire_pots,boiling_oil"}`.
6. A plan may set any of these, or `setFirePotsHeld {held}`, instead.
7. Know the gates: the garrison rides out only if its foot and horse outweigh the attacker's 1.5 to 1, stamina is 70 or more, and hired foot and horse are at 70% of their cap. `duel`, `troops` and `wall` lean catapult fire 70% onto trebuchets, ballistae or siege towers.

## What goes wrong
- A list must name every entry, comma-separated. Anything else restores the default.
- A sally fights the cavalry and footmen steps again, and both sides bleed. Its blows land at double, and regulars die in it.
- A revenge is never met with a sortie, whatever the order says.
- The battle report does not say which engines came, only what the attack cost. Read it for that.
- An enemy scout's Map Standing Orders mission reads all of this.
