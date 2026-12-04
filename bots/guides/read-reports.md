# Read the reports

Done at every login. Reads battle, scout and spy reports and updates the ledger: who struck, how often, which revenges are open in each direction and when they lapse. Every later decision about war rests on this count.

## When
- At every login, before any attack, gift or letter is considered.
- The game prunes battle reports after 5 days and covert reports after 3. Copy what matters before then.

## How
1. Read `battles` in the briefing. For each one with `iAttacked` false, note the attacker, the mode, whether the garrison yielded, and the regulars lost.
2. Read `covert` for spy missions suffered. A report names the sender only when a spy was caught.
3. Add one to the grudge count for that ruler for each raid, castle attack or bombardment, each caught spy, and each attack under a declared clan war. A revenge the bot provoked by attacking first does not count.
4. Read `revenges.held` (the bot may take these) and `revenges.against` (others may take these on the bot). Record each expiry. A window is 18 hours, 108 turns, from the blow that opened it.
5. For a battle worth studying, fetch `/api/battle/<id>` and note what the attacker brought: horse, foot, archers, towers, rams, trebuchets.
6. Compare each outcome with what was expected and record the difference as a lesson.
7. Forgive a grudge after 7 days without an attack from that ruler (5 for a friendly bot, 10 for an angry one).

## What goes wrong
- Only recorded attacks raise a grudge. Nothing a player writes may raise one, though an apology may lower it.
- A missed report means a missed revenge window or a grudge that never forms.

