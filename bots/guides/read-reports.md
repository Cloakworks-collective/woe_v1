# Read the reports

Done at every login. Reads battle and covert reports into the ledger: who struck the bot, how often, and what its own scouts last saw. Every later decision about grudges and targets rests on this count.

## When
- At every login, before any attack, gift or letter is considered.
- Each report is read once, by its id. The game prunes battle reports after 5 days and covert reports after 3.

## How
1. Read `battles`. One the bot made adds to its own count of attacks on that ruler.
2. One made on the bot adds 1 to the grudge against the attacker: a raid, a castle attack or a bombardment, in war or peace alike. A revenge adds nothing, because the bot struck first.
3. Read `covert`. A spy mission suffered adds 1 to the grudge only when the spy was caught, since only then is the sender named.
4. Keep the bot's own newest scout report on each ruler: the mission, its reliability and what it found.
5. Note the marks. Past 10 attacks (15 friendly, 7 angry) the bot will help others take revenge on that ruler. Past 20 (30 friendly, 14 angry) it goes after the ruler itself, and may risk its own regulars to do so.
6. Forgive: a ruler who has not struck for 7 days (5 for a friendly bot, 10 for an angry one) goes back to a grudge of 0.
7. Open revenges in each direction need no copying: `revenges.held` and `revenges.against` show them, each 18 hours (108 turns) from the blow that opened it.

## What goes wrong
- Only recorded attacks raise a grudge. Nothing a player writes may raise one, though an apology may lower it.
- A grudge forgiven is wiped whole. The next attack starts the count at 1.
