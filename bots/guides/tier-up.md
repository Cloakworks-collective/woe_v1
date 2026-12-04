# Tier up

Raises the Drill Yard, Fletcher's Range and Knight's Stables to unlock medium and heavy troops, and the Forge and Armoury for their bonuses. Heavier troops pack more power into each Muster Hall bunk.

## When
- When bunks or peasants are the limit and gold and ore are not.
- When the wall is tall enough that its score needs more power behind it.
- It is a mistake early. A trainer level costs far more than the first troops it unlocks, and producers return more for the same gold.

## How
1. A trainer at level 1, 2, 3 unlocks light, medium, heavy for its arm: `build {id: "drill_yard" | "fletchers_range" | "knights_stables"}`. Nothing else gates a tier.
2. `build {id: "forge"}` adds 5% attack a level for the whole army. `build {id: "armoury"}` adds 5% defence a level.
3. Train the new tier: `trainTroops {type, tier: "medium" | "heavy", count}`. Medium costs twice a light, heavy four times. A heavy has roughly 2.3 to 2.8 times a light's power and health, in one bunk.
4. Hire sellswords at ranks at or below the regulars' lowest rank, so the screen keeps dying first (see the sellsword screen).

## What goes wrong
- Casualties take the lightest rank first, hired and raised alike. Light regulars standing in front of heavy ones die first, with no screen at their rank unless light sellswords stand beside them.
- Per point of power, heavy troops cost more than light ones. What they save is bunks.
- The wall's score and settlers count heads (200 troops per wall level). The victory floors count heads too. Fewer, heavier troops can fall short.
- Trainers, Forge and Armoury cannot be bombarded, so the investment is safe. The troops are not.

