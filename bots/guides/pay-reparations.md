# Pay reparations

After a lost clan war, each member pays 20% of what their realm makes each turn into the winner's Storage for 24 hours. The bot keeps producing, and does not try to leave or go on vacation until the debt is paid.

## When
- For the 144 turns after the bot's clan loses a war.
- It applies to anyone who was a member within 24 hours before the defeat, wherever they are now.

## How
1. Keep every worker at work. The share is taken from this turn's tax and harvest, or from what the realm made when the war was declared, whichever is more. Idling workers saves nothing and loses the other 80%.
2. Watch food. A fifth of the harvest, net of upkeep, goes too. Add farmers if the margin was thin: `assignWorkers {role: "farmers", count}`.
3. Do not issue `clanLeave` or `vacation {away: true}`. Both are only queued until the last payment.
4. Use the day to rebuild: mend, re-house, retrain, re-hire (see rebuilding after a loss).
5. Bank and vault as usual. Payment is taken from loose goods first, then from the vault, never more than there is.

## What goes wrong
- The loss also cost 5% of the army's experience, shared among the winners.
- The clan's victory clocks are frozen for 48 hours.
- Nobody may join the clan until the debt is paid, and a kick is queued like a leave.
- Two defeats run two separate 24 hours.
- No new war between the two clans for 48 hours, and no alliance for 7 days.
- Grudges earned in the war still stand. Without a truce they may be acted on for up to a week.

