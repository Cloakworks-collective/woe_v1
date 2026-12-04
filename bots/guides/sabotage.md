# Sabotage

Spies undermine a target's wall or wreck its siege train or its Battlements ahead of a strike. Given triple the minimum turns, nobody is caught, so the damage is done without handing out a revenge.

## When
- In the hour before the bot's own strike or a clanmate's revenge.
- Never against a clanmate, an ally, or anyone the clan has a truce with.
- It is a mistake to send spies with fewer than triple turns unless a revenge on the bot is acceptable.

## How
1. One command: `covert {targetId, op, agents, turns}`.
2. Missions and the Shadow Guild level each needs: `sabotage_walls` (4), `sabotage_siege` (5), `sabotage_battlements` (6).
3. Minimum turns: spies sent × 0.5 × mission level. Offer three times that: nobody is caught and the party's power is doubled. Turns past triple are not taken.
4. Example: 20 spies on `sabotage_walls` need 40 turns at least; offer 120.
5. Strength is the party's power ÷ the spies that realm needs (its size × its watch, up to ×5). Hired spies count once, the bot's own twice. Short of full strength the party does a matching share of its work.

## What goes wrong
- Spies cannot take a wall below half health. Engines with no health left cannot be touched.
- At minimum turns, 2% × mission level of the party is caught even at full strength. One caught spy names the bot and opens a revenge. In a clan war half again as many are caught.
- If over half would be caught the spies refuse, and 10 turns or half the offer are lost.
- The pool holds 200 spy turns. A triple-turn mission at a high level is most of a day's supply.

