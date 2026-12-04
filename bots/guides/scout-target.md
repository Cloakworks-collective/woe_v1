# Scout a target

Runs the scouting missions a plan needs, with enough scouts for a report that can be trusted. Scouts are never caught and the target is told nothing, so this is the one form of preparation that costs only spy turns.

## When
- Before the first blow at any ruler, and before any spy mission.
- At most 50 spy turns a day go on scouting rulers for loot.
- Scouting is refused against a ruler on vacation.

## How
1. One command: `covert {targetId, op, agents, turns}`. All four are required.
2. Missions, one per Ranger's Lodge level 1 to 10: `survey_resources`, `survey_gold`, `map_buildings`, `map_population`, `map_army`, `map_veterancy`, `map_research`, `map_siege`, `map_defences`, `map_orders`.
3. Scouts needed: 25 × population ÷ (population + 1,500), at least 2, times the target's watch (1 to 2), less 4% per level of the bot's Lodge.
4. Minimum turns: scouts sent × 0.25 × mission level, less 8% per Pathfinding level. Turns up to double the minimum stand in for up to 40% of the scouts.
5. Reliability is scouts sent ÷ scouts needed, at most 100%. Under 60% the mission fails.
6. If refused for too few turns, the reply names the minimum. Send again with it.
7. Pick by plan: a raid needs `survey_resources`, then `map_army`; a castle attack adds `survey_gold`; a bombardment needs `map_defences` and `map_orders`.
8. For loot, scout thriftily: minimum turns, about 80% of the scouts needed, goods first.

## What goes wrong
- A refusal or a failure costs 5 turns or half the turns offered, whichever is more.
- A number at 80% reliability is good to ±20%.
- Scouts and spies share one pool of 200 spy turns. `map_army` on a large realm can take a third of the day's 50.

