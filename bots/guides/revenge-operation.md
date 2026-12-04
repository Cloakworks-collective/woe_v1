# Revenge operation

Several clanmates, over several logins, prepare one target so that the holder of a revenge strikes it at its weakest. Supporters land the softening blows at an agreed tick and the holder strikes ten minutes later, before the target can log in and re-hire.

## When
- When a clanmate, or the bot, holds a revenge on an enemy with regulars worth killing.
- When at least one supporter can help and the window has hours left.
- It is a mistake against a target that is online and watching, or when the supporters cannot afford the revenges their attacks hand out.

## How
1. The holder calls it: `clanAsk {kind: "support", targetId, atTick, text}`, or the leader orders it with `clanOrder {kind: "strike", ...}` and `{kind: "support", ...}`. Each creates an appointment at the agreed tick.
2. Earlier logins, quiet work: scout and share (`map_army`, `map_defences`, `clanShareReport`); spies with triple turns on `sabotage_walls`, `sabotage_battlements`, `assassinate_scouts`.
3. At the agreed tick, supporters strike. A bombardment takes the wall to the breach and wrecks Tower Catapults. An attack the target stands and fights kills its sellsword screen, which dies before the regulars, and tires it.
4. One tick later the holder, rested to 100, strikes: `attack {targetId, mode: "revenge"}`.

## What goes wrong
- A tired target yields to the supporters' attacks: no screen dies, and each supporter has handed out a revenge for nothing. Spies and bombardment still do their work on a tired target.
- Every supporter's attack, and every caught spy, opens a revenge on that supporter.
- If the holder misses the tick, the target re-hires and mends, and the softening is wasted.
- If two clanmates hold a revenge, the first kills the screen and the second lands on the regulars.

