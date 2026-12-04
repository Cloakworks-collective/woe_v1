# Sabotage

Spies undermine a target's wall or wreck its siege train or its Battlements ahead of a strike. Given triple the minimum turns, nobody is caught, so the damage is done without handing out a revenge.

## When
- Against, in this order: the target of the bot's own planned strike, a ruler it holds a revenge on, a ruler whose grudge has passed its retaliation mark, or a ruler past its help mark on whom a clanmate holds a revenge.
- Never against a clanmate, an ally, a ruler sworn to the same banner, or anyone the clan has a truce with.
- Not the same mission on the same ruler twice within 6 hours.

## How
1. One command: `covert {targetId, op, agents, turns}`. The Shadow Guild level must reach the mission's.
2. Pick the first that is worth it, reading a report up to a day old:
   - `sabotage_walls` (Guild 4), unless the wall is already at about 52% or lower.
   - `sabotage_battlements` (Guild 6), unless the report shows none.
   - `sabotage_siege` (Guild 5), only against a grudge: his train matters only if he keeps attacking.
3. Offer triple the minimum turns. Minimum: spies sent × 0.5 × mission level. Nobody is caught and the party's power is doubled. Turns past triple are not taken.
4. Send as many spies as the turns allow, keeping 20 spy turns back so a scout can still ride before the strike.

## What goes wrong
- Spies cannot take a wall below half health. Engines with no health left cannot be touched.
- At fewer than triple turns some spies are caught. One caught spy names the bot and opens a revenge.
- If over half would be caught the spies refuse, and 10 turns or half the offer are lost.
- The pool holds 200 spy turns. A triple-turn mission at a high level is most of a day's supply.
