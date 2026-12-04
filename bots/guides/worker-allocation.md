# Worker allocation

Puts idle peasants to work, and takes farmers off the land when the realm grows far more food than it eats. A granary that overflows is only loot.

## When
- When more than 5 peasants are idle beyond those the garrison line needs.
- When food grown passes 1.5 times food eaten with two days of eating in the granary, or 1.8 times while it holds less.

## How
1. Surplus farmers first: the farmers beyond those the margin below needs come off the land with `recallWorkers {role: "farmers", count}`, only if 5 or more, and are placed with the rest.
2. Keep back the idle peasants the garrison line needs.
3. Food: `assignWorkers {role: "farmers", count}` until the harvest is 1.25 times what is eaten, or 1.5 times while the granary holds under two days. Count the food the new workers will eat.
4. Scholars, once a Collegium stands: `researchers` up to a tenth of civilians, or three tenths when no good is short.
5. The rest to `lumberjacks`, `quarrymen` and `miners`, by how many workers it takes to fill each good's shortfall for the next purchases: the Drill Yard being saved for, the next producer and wall level, arms for the troops still to train, and a day of beds. Every standing trade gets at least a tenth of the weight. With nothing short, weigh by the whole list.
6. Leftovers from rounding go to the trade most wanted. With no goods producer standing, to the farm.
7. Never merchants. They are set by the market playbooks.

## What goes wrong
- A role needs its building at level 1 or the assignment is refused.
- Every worker eats 5 food a turn, and at a level 1 producer and 50% tax makes 5.
- A light footman costs 90 ore. A realm with no miners cannot arm its garrison.
- The directive refuses to recall farmers who feed the realm.
