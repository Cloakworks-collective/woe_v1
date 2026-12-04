# Battlements

Buys the engines, works and stores that let a wall fight back, and restocks what each attack spends. Tower Catapults shoot first in every duel and score 1,000 each when manned, so they pay twice.

## When
- From the end of the opening peace: every ruler raids, and castle attacks come on ladders.
- Above all for five days after a castle attack or bombardment.
- After every attack: the stores are spent when used.
- Never mount Springalds with no Tower Catapults in front. Trebuchets wreck bolt-throwers three times as fast.

## How
1. Unlocks by Engine Yard level (`build {id: "war_foundry"}`): Rocks 1, Fork Poles 2, Boiling Oil 3, Hoardings 4, Fire Pots 6, Springalds 8, Tower Catapults 10.
2. Buy: `buySiegeCounter {type: "rocks" | "forkpoles" | "boiling_oil" | "hoardings" | "fire_pots" | "springalds" | "counter_engine", count}`. `counter_engine` is the Tower Catapult.
3. The wall holds, per level: 200 Fire Pots, 200 Rocks, 3 Boiling Oil, 10 Hoardings, 2 Fork Poles.
4. Tower Catapults need 5 engineers each and Springalds 3: `trainEngineers {count}`.
5. What each does: Tower Catapults shoot trebuchets, ballistae and siege towers. Springalds shoot the attacking troops. Five Hoardings shelter the garrison from one ballista. Ten Fire Pots burn a siege tower or a ram. Fork Poles push ladders off. Five Rocks kill one rope-climber. Boiling Oil scalds ram crews.
6. Rocks and Fork Poles first: the cheap answer to ropes and ladders.

## What goes wrong
- Unmanned wall engines neither shoot nor score. Mend them with `repairSiege {type}`.
- The parapet jobs are worked by footmen and cavalry. A garrison with few of either cannot use what it stores.
- Enemy spies can wreck the Battlements before a strike. Scouts at home, ordered to guard the works, are the answer.

