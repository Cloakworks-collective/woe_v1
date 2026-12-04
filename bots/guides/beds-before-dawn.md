# Beds before dawn

Done at every login. Builds Hearthsteads ahead of the day's settlers. Arrivals who find no free bed are lost for good, and settlers are most of what an empire's score and income grow from.

## When
- At every login, whenever free beds are fewer than the settlers due today.
- At once after a bombardment that hit housing.
- It is wasted only when the daily intake is already capped by something else and beds stand empty.

## How
1. Work out settlers per day: 10, plus 4, 8 or 10 for a garrison of 20%, 25% or 30% of civilians, plus 1 per level of the Grange, Mason's Quarry, Deepvein Mine and Sawyer's Mill, plus 4 per wall level scaled by the wall's integrity and manning. The most is 100.
2. Count free beds: 10 per Hearthstead, less the civilians housed.
3. Build the shortfall plus one spare: `build {id: "hearthstead", count}`, where count is the shortfall ÷ 10, rounded up, plus 1.
4. If housing is damaged, mend it first: `repairBuilding {id: "hearthstead"}`.

## What goes wrong
- The intake is sampled every turn and paid as the day's average at dawn. Beds built in the last hour earn almost nothing. They have to stand all day.
- Shelled Hearthsteads lose capacity. Nobody is evicted, and no number on the dashboard moves, but the next dawn's settlers walk on.
- Troops do not use Hearthstead beds. Training peasants frees beds; discharging troops needs them.
- On vacation settlers keep arriving at the full rate, and nobody is there to build. Leave spare beds before stepping out.

