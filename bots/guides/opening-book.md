# Opening book

The first moves of an age: sit the Collegium examination for its endowment, raise the four producers, put the first peasants to work, and raise a Drill Yard and the Walls. The Drill Yard should stand within about three days.

## When
- At the first logins of an age, until every opening building stands and the examination is sealed.
- The opening 5 days are at peace, so nothing here needs defending yet.

## How
1. The realm starts with 5,000 gold, 2,000 of each resource, 80 idle peasants, 20 light footmen, 15 Hearthsteads, 2 Muster Halls and level 1 stores.
2. Sit the examination first, because it pays for the rest: `examAnswer {index, choice}` for each of the 25 questions in order. Passing (15 right) pays 100,000 gold and 20,000 of each resource, once an age.
3. Build in this order: `build {id: "grange"}`, `sawyers_mill`, `masons_quarry`, `deepvein_mine`, `drill_yard`, `walls`.
4. Assign workers as each producer appears: about 30% of peasants as farmers, 25% lumberjacks, 20% quarrymen, 15% miners, with `assignWorkers {role, count}`.
5. The Drill Yard costs 120,000 gold, 66,000 wood and 54,000 stone. Once the producers stand at level 2, save for it: nothing else takes wood or stone, and the tax drops to 10%.
6. When 60% of the gold would buy what is still lacking, buy it and build: `marketBuy` or `blackMarketBuy {resource, amount}`.

## What goes wrong
- Workers at a level 1 producer and 50% tax eat as much food as a farmer makes. Raise the Grange early.
- With no Drill Yard the 20 founding footmen fall under a fifth of the civilians, and up to 10 settlers a day are lost.
- `examAnswer` is refused out of order. Answer from the question the server expects.

