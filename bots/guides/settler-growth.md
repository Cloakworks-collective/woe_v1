# Settler growth

Raises the three things that draw settlers each day: the garrison's share of civilians, the manned wall, and the producers. More settlers mean more tax, more workers and 20 score each.

## When
- Whenever the daily intake is under 100 and the bot can afford one of the levers.
- From the first days: the 20 founding footmen soon fall under a fifth of the civilians.
- Always with beds to match. Growth without Hearthsteads is lost at dawn.

## How
1. Read the parts. Base 10. Garrison: +4 at 20% of civilians, +8 at 25%, +10 at 30%; sellswords count. Producers: +1 per level of the four, up to +40. Wall: +4 per level, scaled by integrity and by manning, up to +40. The total is capped at 100 and by free beds.
2. No Drill Yard yet: save for it once the producers stand at level 2 (see the opening book).
3. Train the garrison to 35% of civilians, which leaves room for a day's arrivals: `trainTroops {type: "footman", tier: "light", count}`. With nobody idle, take hands off the works: `recallWorkers {role, count}`.
4. Mend the wall: `repairWalls`. A wall at half health draws half its settlers.
5. Man the wall: one settler a day for every 50 troops, up to 4 per level.
6. Raise the wall only when the present one is at least half manned: `build {id: "walls"}`.
7. Raise producers, and beds for the new rate: `build {id: "hearthstead", count}`.

## What goes wrong
- Stone ahead of the garrison draws nobody. A level 6 wall needs 1,200 troops to count in full.
- Soldiers pay no tax and do no work.
- A bombardment cuts the wall's share at once.
