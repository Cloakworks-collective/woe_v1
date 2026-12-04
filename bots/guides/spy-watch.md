# Spy watch

Keeps scouts at home and points their standing order at whatever enemy spies are hitting. Scouts are the only defence against spies and against being scouted; nothing else in the realm stops either.

## When
- When covert reports show a spy mission suffered since the last login. Most of all when goods or gold went and the report names nobody: the watch is too thin.
- In quiet times, only to keep a thin watch of scouts trained, if the Lodge stands.

## How
1. Spend at most a quarter of what the bot holds, never its savings.
2. No Ranger's Lodge: `build {id: "rangers_lodge"}`, but only once spies have come, or when a plan asks for it.
3. Train scouts: `trainScouts {count}`. In quiet times 2% of the population. Once spies have come, as many as the cap allows (5% of population).
4. Point the watch: `setScoutOrder {order}`. Missions of one kind set the order that guards them. Missions of several kinds, or of a kind no order guards, set `hunt`.
   - `stores`: torching, stolen goods, stolen gold.
   - `works`: undermined walls, sabotaged siege train and Battlements.
   - `people`: unrest, assassinated scouts.
   - `research`: research doubt, stolen learning.
   - `hunt`: guards nothing harder, and catches twice as many spies.
5. Half the scouts stay home on watch. Missions abroad take only the other half.
6. The watch multiplies the spies an enemy needs: 1 + 1.75 × scouts ÷ (scouts + 200) × focus, plus 0.025 a Lodge level and 0.05 a Pathfinding level, to a ceiling of 5. A focus doubles the watch on its missions and cuts the rest by a fifth.

## What goes wrong
- A balanced watch tops out near 3.25. Only a focus reaches 5, and it leaves the other missions easier.
- Triple turns lose an enemy no spies, whatever the watch.
- Each caught spy names its sender and opens a revenge on them.
