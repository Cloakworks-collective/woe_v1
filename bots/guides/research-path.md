# Research path

Raises the Collegium, seats scholars and chooses the next field. Every level earned makes the next level dearer in every field, so the order is the strategy.

## When
- When no field is being studied, or the current field has just completed a level.
- When the bot can afford a Collegium level and research is its slowest line.
- Never switch in the middle of a level. Switching forfeits half the progress banked toward it.

## How
1. Found or raise the Collegium: `build {id: "collegium"}`. A scholar makes 10 × Collegium level × (1 − tax rate) points a turn.
2. Seat scholars: `assignWorkers {role: "researchers", count}`.
3. Know the price. The Nth level overall costs 1,000 × 1.2^(N − 1) points, whichever field it is in. Each field has 5 levels worth 20% of its effect each.
4. Choose with `setResearch {field}`. A sound default order: `crop_rotation`, `forestry`, `masonry`, `deep_smelting`, `statecraft`, `shieldcraft`, `scholarship`, `art_of_war`, `medicine`, `granarycraft`, `free_companies`, `kings_roads`, `pathfinding`, `tradecraft`, `siegecraft`, `merchants_charter`. Take the lowest level first, in that order.
5. Move a field up the list when a plan needs it: `siegecraft` before bombarding, `tradecraft` before spying, `medicine` before a war.

## What goes wrong
- Scholarship cuts the switching loss by 10 points a level, to nothing at level 5. Until then a switch costs half.
- A high tax rate slows research by the same share as production. A starving realm studies nothing.
- A bombarded Collegium slows every scholar.
- Only ranked fields score (1,000 a level). The covert and trade fields score nothing.
- Each scholar eats 5 food a turn like any worker.

