# Answer a bombardment

A bombardment takes the wall down to half, then burns stores, producers and housing to half. This guide decides between mending in the gaps and riding out at the besieger's engines. A besieger pays for every volley; a defender who mends pays a fraction of that.

## When
- When a bombardment has landed since the last login.
- Mend when the besieger is likely to come again and the wall would soak fire that would otherwise burn the town.
- Sally when the besieger's guard is thin and the bot can afford to risk regulars.
- Do neither blindly in a war. A wall mended an hour before the next volley can be gold wasted.

## How
1. Read the battle report: how many trebuchets, how many troops stood guard.
2. Mend. `repairWalls` and `repairBuilding {id}` cost half the build cost of the damage; `repairSiege {type}` a third. A bombardment must take the wall to half again before it can reach the town.
3. Duel: Tower Catapults shoot first. `buySiegeCounter {type: "counter_engine", count}`, and `setCatapultOrder {order: "duel"}`.
4. Sally: `setSortie {enabled: true}` and `setSallyOrder {order: "engines"}`. The gates open only if the garrison's footmen and cavalry outweigh the besieger's by 1.5 to 1, stamina is 70 or more, and hired foot and horse are at 70% of their cap. A sally wrecks engines at ten times its blow and drains no stamina in a bombardment.
5. Strike the train from the shadows: `covert {targetId, op: "sabotage_siege", agents, turns}`.

## What goes wrong
- A sally is the only way troops die in a bombardment, on both sides.
- Shelled housing and Muster Halls stop growth and training until mended.

