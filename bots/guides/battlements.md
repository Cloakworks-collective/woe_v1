# Battlements

Buys the engines, works and stores that let a wall fight back, and restocks what each attack spends.

## When
- Only with a wall, a trainer for at least one arm, and the opening peace and the bot's shield over. Before that nothing can reach the wall.
- After every attack: the stores are spent when used. Above all for 5 days after a castle attack or bombardment.

## How
1. Spend at most a quarter of what the bot holds, never its savings for the first Drill Yard or the war chest.
2. Raise the Engine Yard to 3 for the parapet: `build {id: "war_foundry"}`. Higher only for a plan. Unlocks: Rocks 1, Fork Poles 2, Boiling Oil 3, Hoardings 4, Fire Pots 6, Springalds 8, Tower Catapults 10.
3. Buy in this order: Rocks, Fork Poles, Boiling Oil, Hoardings, Fire Pots, Springalds, Tower Catapults, with `buySiegeCounter {type, count}`. `counter_engine` is the Tower Catapult.
4. Stock 3 attacks' worth: 60 Rocks and 15 Fire Pots per wall level, Boiling Oil to the wall's room (3 a level). Fork Poles to the wall's room, Hoardings to half of it.
5. Wall engines only as far as engineers already trained are free to man them: 3 per Springald, 5 per Tower Catapult. This playbook trains no engineers.
6. Tower Catapults shoot engines and score 1,000 each when manned. Springalds shoot troops. Fork Poles push ladders off, Rocks kill rope-climbers, Fire Pots burn towers and rams, Boiling Oil scalds ram crews, Hoardings shelter from ballistae.

## What goes wrong
- Springalds with no Tower Catapults in front are wrecked by trebuchets three times as fast.
- Unmanned wall engines neither shoot nor score. Mend them with `repairSiege {type}`.
- The parapet jobs are worked by footmen and cavalry. A garrison with few of either cannot use what it stores.
- Enemy spies can wreck the Battlements before a strike. Scouts guarding the works are the answer.
