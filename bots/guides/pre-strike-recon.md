# Pre-strike recon

Re-reads the target's army, stamina, defences and standing orders in the minutes before an operation, and shares the report with the clan. Everything a strike depends on can change in an hour: a screen re-hired, a wall mended, an army rested or tired.

## When
- When the bot has woken for a strike appointment, or one of its planned strikes is due within 2 hours.
- Only if scouts can reach the target and the bot can mount `map_army`.
- Ordinary raids do not need it: the raiding round makes its own looks.

## How
1. Army first, since it decides the strike: `covert {targetId, op: "map_army", agents, turns}`. It shows the line by tier, the sellswords, stamina and scouts.
2. Then the wall: `op: "map_defences"`. Its health and what stands on the Battlements.
3. Then the orders, when Lodge level 10 is held: `op: "map_orders"`. Whether they sally.
4. Re-read any of the three older than 1 hour. Send full parties: about 25% more scouts than the estimate, double the minimum turns.
5. Share every new report: `clanShareReport {reportId, with: "clan"}`.
6. Read it for the strike:
   - Stamina under 40 (30 in war), or the bot's host worth more than 1.4 times theirs: they will yield to anything but a revenge. No kills.
   - A full screen and a whole wall before a revenge: the screen dies first. Ask for softening, or wait within the window.

## What goes wrong
- Reliability under 100% means the stamina and screen readings can be off by the stated margin. Leave room at the thresholds.
- The spy-turn pool is shared with spies. Recon for a strike can leave too few turns for sabotage.
- A report a clanmate needs and never receives is wasted. Share before the strike, not after.
