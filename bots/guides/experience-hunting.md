# Experience hunting

Picks fights with rulers somewhat stronger than the bot, where a win pays double or triple experience. Experience raises the power and health of the whole army, and it has no ceiling. Peacetime only: every hunt hands out a revenge.

## When
- In peacetime, with a rested army, a full screen and no revenges open against the bot.
- Against a ruler whose score is 1.25 to 1.75 times the bot's own, and who will stand and fight.
- Never in a clan war, and never against the weak: under 0.75 times the bot's score the gain shrinks, at 0.5 it is nothing, and below that it is negative.

## How
1. From the shortlist take rulers at 1.25 to 1.75 times the bot's score. Above 1.75 the captains refuse.
2. Scout `map_army` and `map_veterancy`. The target must be above the mercy floor (40 stamina) and must not be outweighed 1.4 to 1, or they yield and nobody is paid.
3. Know the pay. 45 points per enemy soldier killed, and 225 more per enemy veteran regular killed when attacking. Winning as attacker multiplies by 1.2, losing by 0.5. The matchup multiplies by 2 just above 1.25, rising to 3 at 1.75.
4. Rest to full and fill the screen. Strike with `attack {targetId, mode: "raid"}`, which meets no wall.
5. Read the report and brace for the revenge.

## What goes wrong
- One battle pays at most 5% of the points the bot already holds, never under 60,000. Losses have no cap: the share of veterans lost is the share of points lost.
- A stronger ruler's revenge comes back as a full assault that cannot be yielded to.

