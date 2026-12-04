# Muster and train

Builds Muster Halls and trains footmen, archers and cavalry in a balanced line, since too little horse and foot lets a charge through to the archers.

## When
- When the army is below its target, peasants are idle and the bot has a trainer. The target is 35% of civilians at the least, then 200 troops for each wall level. Every 50 soldiers on the wall draw one more settler a day.
- Never past the point where civilians are under 60% of the people.
- Only if a light footman fits within half of what the bot holds. Most wanted when at war or when a revenge is open against the bot.

## How
1. Spend at most half of the gold, wood, stone and ore held, and never what is saved for the first Drill Yard or the war chest.
2. Split the recruits toward 50% footmen, 30% archers, 20% cavalry, over the arms the bot has a trainer for, filling whichever arm is furthest behind.
3. Never more archers than the horse and foot can cover: 1.5 of them for every archer. Archers past that become footmen.
4. Train the cover first, then the archers: `trainTroops {type: "footman" | "cavalry" | "archer", tier, count}`. Use the heaviest rank the trainer allows that the budget covers for the whole batch, else light.
5. Bunks as needed, 10 to a hall: `build {id: "muster_hall", count}`.
6. Trainers: `drill_yard` for footmen, `fletchers_range` for archers, `knights_stables` for cavalry. Light costs: footman 100 gold, 20 wood, 90 ore; archer 150, 50, 55; cavalry 240, 30, 100.

## What goes wrong
- A charge is met by the same arm first (each holds 1.5 attackers), then by the other melee arm. Whatever is left reaches the archers.
- A revenge is aimed at regulars. Keep the sellsword screen full.
- Engineers are capped at one for every 20 regulars, so the line also sets the size of the siege train.
