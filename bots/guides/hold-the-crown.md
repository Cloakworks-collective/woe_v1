# Hold the crown

For a bot at first place on the ladder. A lone ruler's crown needs 72 hours at the top in total and 12 hours without a break, and the clock runs only above the population floor: everyone of its own, hired mercenaries left out. The bot keeps its wall whole and its garrison full.

## When
- Whenever the bot is ranked first and the age has no winner, if any of these needs doing:
  - the wall is damaged;
  - troops are under the garrison line, 20% of civilians;
  - the sellsword screen has room in any arm.

## How
In this order:
1. Training does not move the floor (a peasant made a soldier is still one person); growth does. A clan member's floor is the clan crown's work.
2. Mend the wall: `repairWalls`.
3. Fill the garrison: light footmen up to the garrison line, then light sellswords to the cap in every arm (`buyMercs {type, tier, count}`), keeping 6 turns of tax income in the purse.
4. Shelter everything loose: `bank {amount}` and `bankRes {what, amount}`.

## What goes wrong
- Sellswords and engineers do not count toward the floor.
- The cumulative 72 hours never reset. The 12-hour streak restarts each time the bot loses first place or falls under the floor.
- Attacking hands out revenges, and a revenge that kills men and scatters peasants can drop the bot under 2,400 people while it is still first.
- Bombardment takes the wall to half and with it half the wall's score.
