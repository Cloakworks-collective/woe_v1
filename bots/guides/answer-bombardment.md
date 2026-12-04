# Answer a bombardment

A bombardment takes the wall down to half, then burns stores, producers and housing to half. This guide decides between mending the wall in the gaps and riding out at the besieger's engines.

## When
- When a bombardment has landed since the last login, and the wall is damaged or the garrison's orders are not yet set against it.
- Mend when the besieger is likely to come again and the wall would soak fire that would otherwise burn the town.
- Sally when the besieger's guard is thin and the bot can afford to risk regulars.

## How
1. Mend the wall, `repairWalls`, when the repair fits within 60% of what the bot holds. It costs half the build cost of the damage. A plan may leave the wall down on purpose, or mend it whatever it costs.
2. Set the orders. `setCatapultOrder {order: "duel"}`: Tower Catapults shoot first. `setSallyOrder {order: "engines"}`.
3. Sortie: `setSortie {enabled: true}` if the besieger's ladder label is None or Weak, or cavalry are 25% of the regulars or more. Off while the army is staying tired. A plan may set it either way.
4. The gates open only if the garrison's foot and horse outweigh the besieger's 1.5 to 1, stamina is 70 or more, and hired foot and horse are at 70% of their cap. Rest for it only by a deliberate choice: `rest {points}`.
5. A sally wrecks engines at ten times its blow and drains no stamina in a bombardment.
6. Buildings and engines are mended at every login by the mending step. More Tower Catapults, and sabotage of the besieger's train, are other playbooks.

## What goes wrong
- A sally is the only way troops die in a bombardment, on both sides.
- A wall mended an hour before the next volley can be gold wasted. A bombardment must take the wall to half again before it can reach the town.
- Shelled housing and Muster Halls stop growth and training until mended.
