# Worker allocation

Puts idle peasants to work, and takes farmers off the land when the realm grows far more food than it eats. A granary that overflows is only loot.

## When
- Whenever more than a handful of peasants are idle.
- When food grown passes 1.5 times food eaten and the granary holds two days of eating. While it holds less, at 1.8 times.
- Do not assign peasants the garrison or a planned muster will need.

## How
1. Keep back the peasants needed to hold the garrison line.
2. Food first, and no more than needed: `assignWorkers {role: "farmers", count}` until the harvest is 1.25 times what is eaten, or 1.5 times while the granary is filling.
3. Farmers beyond that come off the land: `recallWorkers {role: "farmers", count}`, five or more at a time.
4. Scholars next, once a Collegium stands: `assignWorkers {role: "researchers", count}`, to a tenth of civilians, or three tenths when no good is short.
5. The rest go to `lumberjacks`, `quarrymen` and `miners`, by how short the bot is of each good for its next purchases: the Drill Yard, the next producer and wall level, arms and beds. Every trade gets at least a tenth.
6. Merchants only when there are goods to sell.

## What goes wrong
- A role needs its building at level 1 or the assignment is refused.
- Every worker eats 5 food a turn, and at a level 1 producer and 50% tax makes 5.
- A higher tax cuts the harvest too.
- A light footman costs 90 ore. A realm with no miners cannot arm its garrison.
- The directive refuses to recall farmers who feed the realm.
