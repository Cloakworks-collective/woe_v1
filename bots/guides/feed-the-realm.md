# Feed the realm

Done at every login. Keeps a full day of food in hand by putting peasants on the farm or buying food. Starvation is the first emergency: a starving realm makes no goods, gold or research, gains no settlers, recovers no stamina and cannot attack.

## When
- When the realm is starving, or the food stock would run out within 144 turns (a day) at the present rate. Otherwise it does nothing.
- It is a mistake to fix a shortage by buying food every day. Purchases cover the gap until the farms catch up.

## How
1. Work out food made less food eaten. Everyone eats 0.1 a turn; every assigned worker eats 5 more. A farmer makes 10 × Grange level × (1 − tax rate).
2. No Grange: `build {id: "grange"}`.
3. If a farmer grows no more than 1 food beyond the 5 he eats, more farmers feed nobody. Raise the Grange first, up to 2 levels.
4. Farmers needed: the deficit plus 15% of what is eaten, divided by what each farmer grows beyond his own 5. With no farmers at all, at least 10.
5. Send idle peasants first: `assignWorkers {role: "farmers", count}`.
6. If too few are idle, `recallWorkers {role, count}` and assign them as farmers. Take merchants first, then researchers, lumberjacks, quarrymen, miners.
7. Only if the realm is starving or holds under half a day of food: buy up to a full day of eating. Draw gold from the Counting House if needed (`bank` with a negative amount), then `marketBuy {resource: "food", amount}`, or `blackMarketBuy` at 20 gold a unit if the Bazaar has none.

## What goes wrong
- At a level 1 Grange and 50% tax a farmer makes 5 and eats 5. A war-chest tax can starve the realm.
- Bought food lands outside the Granary and can be raided. The shelter step vaults it.
- The directive refuses to recall farmers who feed the realm.
