# Scout a target

Runs the scouting missions a plan needs, with enough scouts for a report that can be trusted. Scouts are never caught, so this costs only spy turns.

## When
- When a ruler the bot has cause against lacks a report newer than 6 hours. Look in this order: the target of a planned strike, a ruler it holds a revenge on, a grudge past the retaliation mark, a ruler it helps a clanmate's revenge against, war enemies (weakest first), its victims, then the best new candidate while it has room for a victim.
- A strike or a revenge is urgent. The raiding round makes most looks for loot.
- At most 50 covert turns a day go on looks for loot. Looks for a strike, a revenge, a war or a clanmate are not stopped by it.
- Refused against a ruler who is shielded, away, a clanmate, or under the era peace. An ally or a truce does not stop scouts.

## How
1. One command: `covert {targetId, op, agents, turns}`. The Lodge level must reach the mission's level.
2. For loot (a victim or a candidate), in order: `survey_resources`, `survey_gold`, `map_army`. Send them thriftily: the bare minimum of turns and about 80% of the scouts a sure report needs.
3. For anyone else, in order: `map_army`, `map_defences`, `survey_resources`, `survey_gold`, `map_orders`. Send about 25% more scouts than the estimate, with double the minimum turns.
4. If the turns left cannot carry enough scouts for 60% of a sure report, do not send: the party would come back with nothing.
5. If refused for too few turns, the reply names the minimum. Send again with it.

## What goes wrong
- A refusal or a failure costs 5 turns or half the turns offered, whichever is more.
- Scouts and spies share one pool of 200 spy turns. `map_army` on a large realm can take a third of the day's 50.
