# Revenge operation

The holder of a revenge calls the clan in. Clanmates soften the target at an agreed tick and the holder strikes one tick (ten minutes) later, before the target can log in and re-hire.

## When
- When the bot holds a revenge, has at least one clanmate, has no strike planned on that ruler, and the revenge limits allow the blow.
- On its own judgement, only when revenge triage said "operate": not good enough alone, good enough once the screen is dead and the wall is at the breach.
- Only with time: the softening needs at least 1 hour before the window closes.

## How
1. Pick the softening tick: about 8 hours ahead, so clanmates see the call at their next login, or sooner if the window is closing. The revenge must land at least 3 ticks before it closes.
2. Call it: `clanAsk {kind: "support", targetId, atTick, text}`. Say the target, the tick, and what to soften: wall, Battlements, sellswords.
3. Make the appointment to strike at that tick plus 1 (see revenge strike). At that tick it strikes whether or not anyone came.
4. Do the softening that costs the bot nothing: `covert` with `map_army` and `map_defences`, and share both with `clanShareReport {reportId, with: "clan"}`.
5. Send spies under the wall: `sabotage_walls` with triple turns.
6. Supporters follow the guide on supporting a striker.

## What goes wrong
- A tired target yields to the supporters' attacks: no screen dies, and each supporter has handed out a revenge for nothing. Spies and bombardment still work on a tired target.
- Every supporter's attack, and every caught spy, opens a revenge on that supporter.
- If the holder misses the tick, the target re-hires and mends, and the softening is wasted.
- If two clanmates hold a revenge, the first kills the screen and the second lands on the regulars.
