# Walls

Raises the wall and keeps enough troops behind it for it to count. A wall makes the garrison half again as hard to kill, draws settlers, and is one of the largest single blocks of score in the game.

## When
- When the next level fits within 40% of what the bot holds, leaving its savings, and the wall is new, or the present one is at least half manned (200 troops a level).
- Manned or not, while a revenge is open against the bot, or within 5 days of a castle attack or bombardment: a taller wall takes more breaking.
- Also when the wall is damaged, or short of men while peasants are idle.

## How
1. Mend first: `repairWalls`, half the build cost of the damaged share. In a clan war, with a bombardment since the last login, leave that to the guide on answering a bombardment.
2. Men before stone: train toward 200 regulars per wall level, never taking civilians below 60% of the people. The muster rules apply: the mix, the cover for archers, half the purse at most.
3. Then raise it: `build {id: "walls"}`, levels 1 to 10, one level a login, at most 3 when a plan asks. A plan may raise an unmanned wall on purpose.
4. Know what a level buys. The defence edge is a flat +50% at any level. Health is 30,000 × level². Score is 100 × level² × integrity, in full only with 200 regulars per level. Each level also holds more on the Battlements.

## What goes wrong
- A damaged wall cannot be raised.
- Bombardment and spies can each take the wall down to 50%, never lower. At 50% it is breached: ram crews join the assault and a bombardment's fire passes on to the town.
- Damage cuts score and settlers in proportion until repaired.
- Troops who come over by ropes, ladders or towers fight on level terms. The parapet stores stop an escalade, not stone.
