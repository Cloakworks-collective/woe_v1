# Settler growth

Raises what draws settlers each day: the garrison's share of civilians and the manned wall. More settlers mean more tax, more workers and 20 score each.

## When
- Only while the daily intake is under 100.
- First when the guard is under 35% of civilians and the bot has a Drill Yard and can pay for a footman.
- With no Drill Yard yet, only when the yard can be finished now. While saving for it, the wall waits.
- Otherwise when the wall is damaged or worth raising.

## How
1. Read the parts. Base 10. Garrison: +4 at 20% of civilians, +8 at 25%, +10 at 30%; sellswords count. Producers: +1 per level of the four, up to +40. Wall: +4 per level, scaled by integrity and by manning, up to +40. The total is capped at 100 and by free beds.
2. The Drill Yard first. Once the four producers stand at level 2, buy the wood and stone it lacks (`marketBuy` or `blackMarketBuy`) if that costs at most 60% of the gold, priced at 20 a unit, and leaves the yard's gold and the reserve. Then `build {id: "drill_yard"}`.
3. Train the garrison to 35% of civilians, which leaves room for a day's arrivals: `trainTroops {type: "footman", tier: "light", count}`. With too few idle, take hands off the works with `recallWorkers {role, count}`: scholars first, then the trade with most hands. Never farmers.
4. Mend the wall: `repairWalls`.
5. Raise the wall one level, `build {id: "walls"}`, if it is the first, or the present one is at least half manned (200 troops a level), and it leaves the savings.
6. Producers and beds are raised by their own playbooks, not here.

## What goes wrong
- Stone ahead of the garrison draws nobody. A level 6 wall needs 1,200 troops to count in full.
- Soldiers pay no tax and do no work.
- A bombardment cuts the wall's share at once.
