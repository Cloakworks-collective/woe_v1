# Raid for goods

Sends the field army against a ruler who holds goods outside their stores. A raid is fought in the open, with no wall and no engines, and takes food, wood, stone and ore, never gold. Like every attack it hands the victim a revenge.

## When
- Against a victim, or a new candidate, that a scout report shows with 5,000 goods or more outside the stores.
- After a bombardment has cracked the stores and spilled them.
- An overwhelming raid on a war enemy who holds no revenge yet is a bad trade: no kills, and a war revenge given away.

## How
1. Scout: `covert {targetId, op: "survey_resources", agents, turns}` and `op: "map_army"`.
2. If the bot's host is worth more than 1.4 times theirs, or their stamina is under 40 (30 in war), they lay down arms: half the loot, no deaths. Otherwise it is a real fight. Take it when it is won and costs under 15% of the bot's regulars.
3. For a real fight, `rest {points}` to 100 if stamina is under 80.
4. Strike: `attack {targetId, mode: "raid"}`. It costs 10 action turns.
5. Loot in peace: up to 50% of what is exposed, halved on a surrender. At declared war: 100%, or 50%.
6. `buyMercs` back to the cap before the next blow, then vault the loot.

## What goes wrong
- The wall gives the defender nothing in a raid. It gives the bot nothing when the revenge comes back as a full assault.
- A fought raid drains up to 80 stamina, leaving the bot tired with a revenge open against it.
- It counts toward the day's ceiling, and is refused at four open revenges.

