# Target shortlist

Builds the list of rulers worth striking, from the public ladder. It removes everyone who cannot be attacked or would be a bad trade, so that scouts and turns are spent only on real candidates.

## When
- Before the bot takes a new victim, and before any bombardment or experience hunt.
- At the start of a clan war, restricted to the enemy clan's members.
- It is wasted while the bot keeps its shield or has four revenges open against it.

## How
1. Start from `ladder` in the briefing. Drop the bot itself, clanmates, allies' members, anyone its clan has a truce with, and any bot with the same `spokenFor` as its own.
2. Drop rulers with `shielded` or `onVacation` true. Drop everyone while the era peace runs.
3. Keep the rulers 1 to 20 ranks below the bot. Rank is the measure of strength.
4. Drop anyone whose `lastAttackedTick` is within the last 20 turns: they are looted already.
5. Drop anyone whose `troops` label is two bands above the bot's own (None, Weak, Moderate, Strong, Heavy), and any realm under a quarter of the bot's population.
6. If nobody below is left, look 1 to 5 ranks above. Above 1.75 times the bot's score the captains refuse.
7. Add those the bot has cause against wherever they rank: its victims, enemy members in a war, rulers it holds a revenge on (`iHoldRevenge`), and grudges.
8. Prefer the weaker army label, then the larger population.

## What goes wrong
- The ladder shows a rank and a label, no numbers. Scout before the first blow.
- A victim the bot dropped stays off the list until its revenge has lapsed.

