# Siege train and engineers

Raises the Engine Yard, buys ladders for the bot's own castle attacks and the engines an operation needs, and trains guarded crews. Engines without engineers cannot be fielded, and engineers without an army die three times as fast.

## When
- As soon as the bot has a Drill Yard and 100 regulars: a castle attack takes the gold a raid cannot, and needs gear to get over the wall.
- Before a bombardment or a clanmate's strike. Buy heavy engines for a named operation only.

## How
1. Raise the yard: `build {id: "war_foundry"}`. It unlocks ropes at 1, ladders at 3, rams at 5, ballistae and siege towers at 7, trebuchets at 9.
2. Ladders first: 500 gold and 2,000 wood, 30 troops over the wall each. Buy one for every 30 of the host, plus two spares per wall level of a likely victim, since each Fork Pole throws one back.
3. Buy: `buySiegeGear {type: "ropes" | "ladders" | "rams" | "ballistae" | "siege_towers" | "trebuchets", count}`. Crews per engine: 1, 1, 2, 3, 4, 5.
4. Train crews: `trainEngineers {count}`, 7,000 gold each and a Muster Hall bunk. The bot may raise one engineer for every 20 regulars, and hire more with `buyMercs {type: "engineer", tier: "light", count}` at 3 for every 7 of its own.
5. Keep at least 10 troops for every engineer.
6. The bot is ready for a castle attack when its crewed tackle carries half the host over.

## What goes wrong
- If a battle takes 10% of one engine kind's health, 10–20% of its crews die. With fewer than 10 troops per engineer that share is tripled.
- Engineers also man the Tower Catapults and Springalds at home. Losing them abroad strips the wall.

