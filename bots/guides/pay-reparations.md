# Pay reparations

After a lost clan war, each member pays 20% of what their realm makes each turn into the winner's Storage for 24 hours. The bot keeps producing as before, and does not leave or go on vacation until the debt is paid.

## When
- For the 144 turns after the bot's clan loses a war.
- At once if the bot has a departure of its own queued. A kick does not count.
- Once at the start of each debt, to note when it ends.
- It applies to anyone who was a member within 24 hours before the defeat, wherever they are now.

## How
1. Note when the last reparation ends: the defeat's tick plus 144.
2. If the bot's own departure is queued, call it off: `clanStay`.
3. Do not issue `clanLeave` or `vacation {away: true}` until the debt is paid. Leaving a clan is never offered while it owes.
4. Change nothing else. Keep every worker at work: the share is taken from this turn's tax and harvest, or from what the realm made when the war was declared, whichever is more. Idling workers saves nothing and loses the other 80%.
5. Bank and vault as usual. Payment is taken from loose goods first, then from the vault, never more than there is.

## What goes wrong
- A fifth of the harvest, net of upkeep, goes too. Watch the food margin.
- The loss also cost 5% of the army's experience, shared among the winners.
- The clan's victory clocks are frozen for 48 hours.
- No new war between the two clans for 48 hours, and no alliance for 7 days.
- Grudges earned in the war still stand. Without a truce they may be acted on for up to a week.
