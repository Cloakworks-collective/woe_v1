# Leave a clan

A judgement, and rare: the bot walks out of a human clan that drains it. Leaving forfeits everything the bot deposited and starts a cooldown, so it is the last answer to a clan that uses the bot as a purse.

## When
- Only with an LLM to make the call. Without one, `clanLeave` is refused.
- Only from a human clan. Never from a bot clan, and never by a bot sworn to a bot clan (`you.spokenFor` set).
- Only when the clan drains the bot: all it has deposited, gold and goods added together, is more than 2 times all it still holds.
- Never while the clan owes reparations.
- Never if the bot has already left or been kicked once this era. The era allows two departures, and the bot keeps the second in hand.
- Even then it is offered only weakly. Stay unless the drain is plain and the clan gives nothing back.

## How
1. Check the record: what the bot has deposited (`clan.members[].deposited`) against what it holds now, and how its requests were answered.
2. Decide. The playbook acts only on an explicit yes.
3. Leave: `clanLeave`. Nothing is drawn back first. What the bot gave stays with the clan.
4. Accept no invitation until the cooldown ends (`you.clanJoinableAtTick`).

## What goes wrong
- Deposits are forfeit. Shared reports go with the bot.
- A 48-hour cooldown follows, and an era allows only two departures, kicks included.
- Leaving does not restore the solo crown. One day of membership disqualifies for the age.
- A member who leaves within 24 hours before a lost war still pays the reparations.
- While the clan pays reparations a departure is only queued.
- Alone, the bot loses the clan's Beacon watch, its allies and its help against revenges.
