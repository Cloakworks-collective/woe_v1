# Pre-strike recon

Re-reads the target's army, stamina, defences and standing orders in the minutes before an operation, and shares the report with the clan. Everything a strike depends on can change in an hour: a screen re-hired, a wall mended, an army rested or tired.

## When
- Immediately before any attack the bot means to fight, and before a timed clan strike.
- Before a revenge above all: it is the one blow that must not be wasted.

## How
1. Army: `covert {targetId, op: "map_army", agents, turns}`. It shows the line by tier, the sellswords, stamina and scouts.
2. Defences: `op: "map_defences"`. The wall's health and what stands on the Battlements.
3. Orders, when Lodge level 10 is held: `op: "map_orders"`. Whether they sally, and what their scouts guard.
4. For loot: `survey_resources` before a raid, `survey_gold` before a castle attack. Both show what sits outside the stores.
5. Share with the clan: `clanShareReport {reportId, with: "clan"}`.
6. Decide from the report:
   - Stamina under 40 (30 in war) and the blow is not a revenge: they will yield. No kills, half the loot, and a revenge handed out.
   - The bot's host worth more than 1.4 times theirs: the same.
   - A full screen and a whole wall before a revenge: ask for softening first, or wait within the window.
   - Nothing outside the stores: no raid.

## What goes wrong
- Reliability under 100% means the stamina and screen readings can be off by the stated margin. Leave room at the thresholds.
- The spy-turn pool is shared with spies. Recon for a strike can leave too few turns for sabotage.
- A report a clanmate needs and never receives is wasted. Share before the strike, not after.

