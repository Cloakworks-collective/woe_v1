# Siege train and engineers

Raises the Engine Yard, buys ladders for the bot's own castle attacks and the engines an operation needs, and trains guarded crews. Engines without engineers cannot be fielded, and engineers without an army die three times as fast.

## When
- First, whenever there are fewer than 10 regulars for every engineer: train the escort.
- The standing train, once the bot has a Drill Yard and 100 regulars: a castle attack takes the gold a raid cannot.
- The engines an operation or a plan names. Buy heavy engines for a named operation only.

## How
1. Spend at most half of what the bot holds, never its savings for the first Drill Yard or the war chest.
2. Escort first: light footmen until there are 10 regulars per engineer.
3. Standing train: ladders, one for every 30 of the host (regulars and sellswords), plus 2 per wall level of a likely victim, taken as the bot's own wall less 1, at least 1. Never more than the crews the bot may keep can man.
4. Raise the yard, at most 2 levels a login: `build {id: "war_foundry"}`. Ropes at 1, ladders at 3, rams at 5, ballistae and siege towers at 7, trebuchets at 9.
5. Train crews for every engine on the list the yard can build, owned ones included: `trainEngineers {count}`, 7,000 gold each and a bunk. At most one engineer for every 20 regulars.
6. Buy what is short: `buySiegeGear {type, count}`. Crews per engine: ropes 1, ladders 1, rams 2, ballistae 3, siege towers 4, trebuchets 5. A ladder is 500 gold and 2,000 wood.
7. Ready for a castle attack when crewed tackle at half health or more carries half the host over.

## What goes wrong
- If a battle takes 10% of one engine kind's health, 10–20% of its crews die. With fewer than 10 troops per engineer that share is tripled.
- Engineers also man the wall engines at home. Losing them abroad strips the wall.
