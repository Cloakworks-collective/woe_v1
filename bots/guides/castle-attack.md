# Castle attack for gold

A full assault on the walls, for the gold a ruler holds outside the Counting House. It is the only attack that takes gold, and it needs the gear to get over the wall or through it.

## When
- Straight after a raid the victim yielded to. That garrison yields to the castle attack too, so the gold costs no regulars. Repeat while turns and the day's ceiling allow.
- When a scout report shows 20,000 gold or more outside the vault.
- After a bombardment has taken the wall to the breach and silenced the Tower Catapults.
- It is a mistake against a whole wall with full Battlements and no siege train of the bot's own.

## How
1. Scout: `survey_gold`, `map_army`, `map_defences`, and `map_orders` if the Lodge allows.
2. Bring the gear (`buySiegeGear`). Ropes carry 10 troops over the wall, ladders 30, siege towers 100. Rams break the wall and need 6 troops each to push. Ballistae shoot the garrison. Trebuchets shoot the Battlements and the wall.
3. Set the besieger's orders: `setTrebuchetOrder {order: "counter_engine,springalds,hoardings,wall"}`, `setArcherOrder {order}`.
4. Rest to full, fill the screen, and keep 10 troops for every engineer.
5. Strike: `attack {targetId, mode: "siege"}`. 10 action turns.
6. `buyMercs` back to the cap. Bank the gold: `bank {amount}`. Mend engines: `repairSiege {type}`.

## What goes wrong
- The wall makes the garrison 50% harder to kill, less the share of the bot's host that got over. Troops with no tackle climb bare stone.
- Tower Catapults shoot first. Springalds shoot the host. Fire Pots burn towers and rams; Fork Poles and Rocks answer ladders and ropes.
- The garrison may sally if it is rested, screened and outweighs the bot's foot and horse by 1.5 to 1.

