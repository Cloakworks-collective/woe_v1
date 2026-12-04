# Walls

Raises the wall and keeps enough troops behind it for it to count. A wall makes the garrison half again as hard to kill, draws settlers, and is one of the largest single blocks of score in the game.

## When
- When the bot can pay for the next level and the present one is at least half manned, at 200 troops a level.
- After a castle attack or a bombardment, manned or not: a taller wall takes more breaking and holds more parapet stores.
- It is a mistake to raise a wall the army cannot man. It scores and draws settlers only pro rata.

## How
1. Raise it: `build {id: "walls"}`, levels 1 to 10. A damaged wall cannot be raised; `repairWalls` first.
2. Know what a level buys. The defence edge is a flat +50% at any level. Health is 30,000 × level². Score is 100 × level² × integrity, in full only with 200 regulars per level. Each level also holds more on the Battlements.
3. Keep it whole: `repairWalls` costs half the build cost of the damaged share.
4. Fill it (see Battlements) and set the garrison's standing orders.
5. Raise the army with it: `trainTroops` toward 200 per level.

## What goes wrong
- Bombardment and spies can each take the wall down to 50%, never lower. At 50% it is breached: ram crews join the assault and a bombardment's fire passes on to the town.
- Damage cuts score and settlers in proportion until repaired.
- Troops who get over the wall by ropes, ladders or siege towers fight the garrison on level terms. Stone alone does not stop an escalade; the parapet stores do.

