# Tier up

Raises the Drill Yard, Fletcher's Range and Knight's Stables to open arms and unlock medium and heavy troops, and the Forge and Armoury for their bonuses. Heavier troops pack more power into each Muster Hall bunk.

## When
- When a level fits within a quarter of what the bot holds, leaving what it saves for the first Drill Yard and the war chest.
- The first level of a trainer opens an arm and is worth it at any size.
- Trainer levels 2 and 3, the Forge and the Armoury only once the bot fields 100 regulars. Before that they cost more than the troops they improve.

## How
1. Of the levels allowed, take the cheapest in gold first.
2. A trainer at level 1, 2, 3 unlocks light, medium, heavy for its arm: `build {id: "drill_yard" | "fletchers_range" | "knights_stables"}`. Nothing else gates a tier.
3. `build {id: "forge"}` adds 5% attack a level for the whole army. `build {id: "armoury"}` adds 5% defence a level.
4. Raise one level a login by default, at most 3.
5. The muster then trains the heaviest rank the budget covers: `trainTroops {type, tier: "medium" | "heavy", count}`. Medium costs twice a light, heavy four times. A heavy has roughly 2.3 to 2.8 times a light's power and health, in one bunk.

## What goes wrong
- Casualties take the lightest rank first, hired and raised alike. Light regulars standing in front of heavy ones die first, unless light sellswords stand beside them.
- Per point of power, heavy troops cost more than light ones. What they save is bunks.
- The wall's score and settlers count heads (200 troops per wall level). The victory floors count heads too. Fewer, heavier troops can fall short.
- Trainers, Forge and Armoury cannot be bombarded, so the investment is safe. The troops are not.
