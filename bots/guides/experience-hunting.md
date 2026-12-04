# Experience hunting

Picks fights with rulers somewhat stronger than the bot, where a win pays double or triple experience. Experience raises the power and health of the whole army, and it has no ceiling. Peacetime only: every hunt hands out a revenge.

## When
- Never while the bot's clan is at war.
- Under the same stand-downs and the same share of the day's attacks as a raid.
- From the same rulers as a raid: its victims, rulers past its retaliation mark, and the best new candidates. Skip anyone it holds a revenge on.
- Only against a ruler with a fresh `map_army`, whose win would pay at least double: a score above about 1.25 times the bot's own. Above 1.75 the captains refuse.

## How
1. Judge it: they must stand and fight, the bot must win, and it must lose no more than 15% of its regulars. A surrender pays nothing, so a ruler under the mercy floor (40 stamina) or outweighed 1.4 to 1 is no hunt.
2. Know the pay. 45 points per enemy soldier killed, and 225 more per enemy veteran regular killed when attacking. Winning as attacker multiplies by 1.2, losing by 0.5. The matchup multiplies by 2 just above 1.25, rising to 3 at 1.75.
3. `rest {points}` to 100 if stamina is under 80.
4. Strike with `attack {targetId, mode: "raid"}`, which meets no wall.
5. Re-hire the screen: `buyMercs` toward the cap, with up to half the bot's gold.

## What goes wrong
- Under 0.75 times the bot's score the gain shrinks, at 0.5 it is nothing, and below that it is negative.
- One battle pays at most 5% of the points the bot already holds, never under 60,000. Losses have no cap: the share of veterans lost is the share of points lost.
- A stronger ruler's revenge comes back as a full assault that cannot be yielded to.
