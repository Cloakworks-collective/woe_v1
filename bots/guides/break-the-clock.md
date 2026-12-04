# Break the leader's clock

Stops a rival's victory clock, one blow a login: a bombardment of the clock holder's wall to cut their score, or a revenge to kill their regulars and push them under the floor.

## When
- When a lone ruler holds the solo clock, or a clan holds the clan clock, and it is not the bot or its own side. Never while the bot's own side holds a clock, in the opening peace, or once the age has a winner.
- Targets: the solo clock's holder, or any member of the clan on the clock. Never a clanmate, an ally, anyone under truce, shielded or away, or anyone above 1.75 times the bot's score unless the bot holds a revenge on them.
- Not with 4 revenges open against the bot.
- On the rules alone, only the most warlike bots (a ceiling of 15 attacks a day or more) try it.
- Only when a blow is possible: crewed trebuchets and 10 action turns, or a held revenge on a target.

## How
1. Order the targets: those the bot holds a revenge on first, then the highest score.
2. Take the named target if it is on that list, otherwise the first.
3. Revenge, if the bot holds one on the target and chooses it: `attack {targetId, mode: "revenge"}`. It risks the bot's own regulars, so on the rules it is taken only against a ruler the bot's grudge has passed its retaliation mark for.
4. Otherwise bombard: `attack {targetId, mode: "bombard"}`. A wall at half health scores half, and a leader knocked to second place restarts the 12-hour streak.
5. One blow, then stop.

## What goes wrong
- Each bombardment hands the target a revenge on the bot. A clock leader is the strongest ruler in the game.
- A lone leader needs 2,400 regulars, a clan 25,000. Killing them takes revenges, which cannot be yielded to.
- The cumulative 72 hours never reset. Breaking the streak buys time and does not undo what is banked.
