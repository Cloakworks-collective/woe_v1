# Spy watch

Keeps scouts at home and points their standing order at whatever enemy spies are hitting. Scouts are the only defence against spies and against being scouted; nothing else in the realm stops either.

## When
- From the moment the realm has anything worth stealing or wrecking.
- When covert reports show a mission suffered: point the watch at that kind of mission.
- First of all when goods or gold are gone and the report names nobody: the watch is too thin.
- Before a revenge is expected: enemies undermine the wall and wreck the Battlements first, so guard the works.

## How
1. Raise the Ranger's Lodge and train scouts: `build {id: "rangers_lodge"}`, `trainScouts {count}`. The bot's own scouts are capped at 5% of population.
2. The watch multiplies the spies an enemy needs: 1 + 1.75 × scouts ÷ (scouts + 200) × focus, plus 0.025 a Lodge level and 0.05 a Pathfinding level, to a ceiling of 5. A clan Beacon adds 10% a level on top.
3. Set the focus: `setScoutOrder {order}`. It doubles the watch on the missions it names and lowers it by a fifth on the rest.
   - `stores`: torching, stolen goods, stolen gold.
   - `works`: undermined walls, sabotaged siege train and Battlements.
   - `people`: unrest, assassinated scouts.
   - `research`: research doubt, stolen learning.
   - `hunt`: guards nothing harder, and catches twice as many spies.
   - `balanced`: everything evenly.
4. Each caught spy names its sender and opens a revenge on them. Record it in the ledger.

## What goes wrong
- A balanced watch tops out near 3.25. Only a focus reaches 5, and it leaves the other missions easier.
- Triple turns lose an enemy no spies, whatever the watch. It still must send more.

