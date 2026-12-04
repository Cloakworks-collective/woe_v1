# Muster and train

Builds Muster Halls and trains footmen, archers and cavalry in a balanced line. The balance matters because an army with too little horse and foot lets a charge through to its archers.

## When
- Whenever the army is below its target: 35% of civilians at the least, then 200 troops for each wall level. Every 50 soldiers on the wall draw one more settler a day.
- Never past the point where civilians are under 60% of the people.
- When the victory floor is in reach: 2,400 regulars for a lone ruler, 25,000 across a clan.

## How
1. Bunks first: `build {id: "muster_hall", count}`. Each holds 10 troops, sellswords and engineers included.
2. Trainers: `drill_yard` for footmen, `fletchers_range` for archers, `knights_stables` for cavalry. Level 1 gives light troops.
3. Train: `trainTroops {type: "footman" | "archer" | "cavalry", tier, count}`. It is instant and turns an idle peasant into a soldier. Light costs: footman 100 gold, 20 wood, 90 ore; archer 150, 50, 55; cavalry 240, 30, 100.
4. Keep the line wide. A charge is met by the same arm first (each holds 1.5 attackers), then by the other melee arm (each holds 1). Whatever is left reaches the archers.
5. A workable shape is at least as many footmen and cavalry together as archers.

## What goes wrong
- Archers alone are cut down by the first charge.
- A revenge is aimed at regulars. Keep the sellsword screen full.
- Regulars eat 0.1 food a turn each and pay no tax.
- When regulars die, the sellswords above 3 for every 7 of that arm leave after the battle.
- Engineers are capped at one for every 20 regulars, so the line also sets the size of the siege train.

