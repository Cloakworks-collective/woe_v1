# Revenge triage

Decides, for each revenge the bot holds, whether to take it alone, take it with the clan's help, or let it lapse. Revenges are what kill regulars, in both directions, so this is the bot's attack discipline.

## When
- When `revenges.held` lists a ruler the army can reach, with no strike planned on them and no verdict in the last 3 hours. A new attack from that ruler calls for a new verdict.
- Take the revenge closing soonest first.

## How
1. Scout each: `covert` with `map_army` and `map_defences`, full parties.
2. Lapse it if the revenge limits would forbid the blow: four open against the bot, or two war revenges against an enemy member. A ruler past the retaliation mark is exempt.
3. Take it alone if the forecast wins the field and kills at least 2 regulars, and at least 2 for each 1 lost. With no count, the bot's regulars must be 2 times the most their label can mean.
4. If not, and the bot has clanmates and at least 1 hour before the window closes, forecast it again with their screen dead and the wall at the breach. If that passes, run a revenge operation.
5. Otherwise let it lapse.
6. On its own judgement it acts on the verdict at once: a revenge strike, or a revenge operation.

## What goes wrong
- An unused revenge is lost at 18 hours. So is the chance to kill regulars that had no other way to die.
- Every attack the bot makes opens a revenge on it. Count `revenges.against`, and those marked `atWarWithUs`, before planning more.
- Several enemies each holding a revenge can soften the bot in turn and strike in sequence.
- A grudge past its retaliation mark is the one case where the limit does not stop an attack on that ruler.
