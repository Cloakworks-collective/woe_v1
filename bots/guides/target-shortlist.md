# Target shortlist

Builds the list of rulers worth striking from the public ladder, so that scouts and turns go only on real candidates.

## When
- When the saved list is older than about 12 hours. It feeds new victims, bombardments and experience hunts.
- Never under the era peace. Not while the bot keeps its own shield, unless its clan is at war.

## How
1. Start from `ladder`. Drop the bot itself, clanmates, allies' members, anyone under a truce with its clan, any bot with the same `spokenFor`, and rulers `shielded` or `onVacation`.
2. Drop anyone at 1.75 times the bot's score or more: the captains refuse. A ruler it holds a revenge on (`iHoldRevenge`) stays, wherever they rank.
3. Keep only rulers the bot has cause against, plus new candidates. Cause is: an enemy member in a clan war, a held revenge, a victim it already lives off, or a grudge past its help mark (10 attacks for a neutral bot).
4. New candidates come from 1 to 20 ranks below. Skip its victims, a victim it dropped, anyone struck in the last 20 turns, any army label two bands above its own, and any realm under a quarter of its population. Only if nobody below is left, look 1 to 5 ranks above. Among candidates, the weaker label comes first, then the larger population.
5. Rank the list. An enemy member weighs most, then a held revenge, then a grudge past the retaliation mark, then a victim, then a lesser grudge. A weaker army label and a better candidate place add a little.
6. Keep the best 6.

## What goes wrong
- The ladder shows a rank and a label, no numbers. Scout before the first blow.
- A victim the bot dropped stays off the list until its revenge has lapsed.
