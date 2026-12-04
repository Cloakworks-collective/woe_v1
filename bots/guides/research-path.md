# Research path

Founds the Collegium, seats the first scholars and chooses the next field. Every level earned makes the next level dearer in every field, so the order is the strategy.

## When
- With no Collegium, when the bot can pay for one and still keep its savings: the first Drill Yard and the war chest.
- When no field is being studied, or the current field has reached level 5.
- Never switch in the middle of a level. Switching forfeits half the progress banked toward it.

## How
1. Found the Collegium: `build {id: "collegium"}`. This playbook raises it only to level 1. Higher levels are bought when spending down a surplus.
2. If nobody studies, seat a fifth of the idle peasants, at least 1: `assignWorkers {role: "researchers", count}`. Worker allocation seats the rest.
3. Know the price. The Nth level overall costs 1,000 × 1.2^(N − 1) points, whichever field it is in. Each field has 5 levels worth 20% of its effect each.
4. Choose with `setResearch {field}`: the field with the lowest level, ties broken in this order: `crop_rotation`, `forestry`, `masonry`, `deep_smelting`, `statecraft`, `shieldcraft`, `scholarship`, `art_of_war`, `medicine`, `granarycraft`, `free_companies`, `kings_roads`, `pathfinding`, `tradecraft`, `siegecraft`, `merchants_charter`.
5. A plan may name another field: `siegecraft` before bombarding, `tradecraft` before spying, `medicine` before a war. It is taken only if nothing is banked toward the current level.

## What goes wrong
- Scholarship cuts the switching loss by 10 points a level, to nothing at level 5. Until then a switch costs half.
- A high tax rate slows research by the same share as production. A starving realm studies nothing.
- A bombarded Collegium slows every scholar.
- Only ranked fields score (1,000 a level). The covert and trade fields score nothing.
