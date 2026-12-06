# Opening book

The first moves of an age: sit the Collegium examination for its endowment, raise the four producers, put the first peasants to work, and raise a Drill Yard and the Walls.

## When
- At every login until each opening building stands at level 1 and the examination is sealed.
- The bot is under its 72-hour newcomer shield, so nothing here needs defending yet.

## How
1. The realm starts with 5,000 gold, 2,000 of each resource, 80 idle peasants, 20 light footmen, 15 Hearthsteads, 2 Muster Halls and level 1 stores.
2. Sit the examination first, because it pays for the rest: `examAnswer {index, choice}` for each question in order, from the one the server expects. Passing (15 right) pays 100,000 gold and 20,000 of each resource, once an age. Read the purse again afterwards.
3. Then, in this order, raise each building still at level 0: `build {id: "grange"}`, `sawyers_mill`, `masons_quarry`, `deepvein_mine`, `drill_yard`, `walls`.
4. As each producer stands, if nobody works it yet, assign a share of the peasants idle at the start: 30% farmers, 25% lumberjacks, 20% quarrymen, 15% miners, with `assignWorkers {role, count}`.
5. If the Drill Yard cannot be paid for, buy the wood and stone it lacks with `marketBuy` or `blackMarketBuy {resource, amount}`, then build it. Only once all four producers stand at level 2, only when the purchase, priced at 20 gold a unit, is at most 60% of the gold, and only if the yard's own gold and the gold reserve are left.

## What goes wrong
- Workers at a level 1 producer and 50% tax eat as much food as a farmer makes. Raise the Grange early.
- With no Drill Yard the 20 founding footmen fall under a fifth of the civilians, and up to 10 settlers a day are lost.
- Once the producers stand at level 2, every other build that takes wood or stone waits until the Drill Yard is paid for.
