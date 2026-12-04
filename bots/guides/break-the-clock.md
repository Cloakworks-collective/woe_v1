# Break the leader's clock

Stops a rival's victory clock. Three things work: bombarding the leader's wall to cut their score, killing their regulars by revenge to push them under the floor, and beating the leading clan in a war, which freezes its clocks for 48 hours.

## When
- When `clock.overlord` or `clock.clan` shows a holder that is not the bot or its clan, and the hours held are climbing.
- When the bot can afford the revenge each blow hands to a strong ruler.
- Never against an ally or under a truce.

## How
1. Read the clock: who holds it, hours held, and the streak.
2. Cut score by bombardment: `setBombardOrder {order: "counter_engine,wall,springalds,hoardings"}`, then `attack {targetId, mode: "bombard"}`. A wall at half health scores half. Past the breach, housing and producers burn, which stops their growth. If the leader falls to second place the 12-hour streak restarts.
3. Kill regulars by revenge. A lone leader needs 2,400, a clan 25,000. Use any revenge held on them (`revenges.held`, `clan.revengeBoard`) as a planned strike (see the revenge operation).
4. Help whoever holds a revenge on them: scout and share, `sabotage_walls`, `sabotage_battlements`, `assassinate_scouts`.
5. Slow them: `incite_unrest` cuts tax and production by a quarter.
6. Against a leading clan: `clanBombard {clanId, which: "wonder"}` on the leader's order (under 70% the clock pauses), or win the war.

## What goes wrong
- The captains refuse an attack on a ruler above 1.75 times the bot's score, a bombardment included. A revenge is exempt.
- A clock leader is the strongest ruler in the game, and each blow gives them a revenge on the bot.
- The cumulative 72 hours never reset. Breaking the streak buys time and does not undo what is banked.

