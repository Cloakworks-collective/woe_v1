# Feed the realm

Done at every login. Keeps a full day of food in hand by putting peasants on the farm or buying food. Starvation is the first emergency: a starving realm makes no goods, gold or research, gains no settlers, recovers no stamina and cannot attack.

## When
- At every login, before anything else.
- When the realm is starving, or the food stock would run out within 144 turns at the present rate.
- It is a mistake to fix a shortage by buying food every day. Purchases cover the gap until the farms catch up.

## How
1. Work out food made less food eaten. Everyone eats 0.1 a turn; every assigned worker eats 5 more. A farmer makes 10 × Grange level × (1 − tax rate).
2. If there is no Grange, `build {id: "grange"}`.
3. Send idle peasants to the farm: `assignWorkers {role: "farmers", count}`.
4. If there are too few idle, move workers with `recallWorkers {role, count}` and assign them as farmers. Take merchants first, then researchers, lumberjacks, quarrymen, miners.
5. If the realm is starving or holds under half a day of food, buy the gap: `marketBuy {resource: "food", amount}`. If the Bazaar has no food, `blackMarketBuy {resource: "food", amount}` at 20 gold a unit.
6. Aim for a harvest about a tenth above what is eaten.

## What goes wrong
- A farmer at a level 1 Grange and 50% tax makes 5 and eats 5. More farmers there fix nothing. Raise the Grange or lower the tax.
- At a high tax rate nobody produces but every worker still eats. A war-chest tax can starve the realm.
- Bought food lands outside the Granary and can be raided. Vault it with `bankRes {what: "food", amount}`.

