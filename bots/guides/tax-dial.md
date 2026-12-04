# Tax dial

One setting trades gold against everything the workers make. A high rate fills the treasury and stalls production and research; a low rate does the reverse. The bot moves it by what is piling up and what its next producer level costs.

## When
- When the rate the rules below give differs from the present rate by more than 5 points. Otherwise leave it.

## How
1. Know the trade. Gold is 50 × rate per civilian per turn. A worker, a scholar included, makes 10 × building level × (1 − rate).
2. Saving for the first Drill Yard, with 1.5 times its gold already in hand: `setTax {rate: 0.1}`, so every hand makes wood and stone.
3. Otherwise, a pile is too large when more than 3 hours of the bot's own income of that kind (at least 2,000) would lie outside the stores. Goods piling up and gold not: `setTax {rate: 0.7}`. Gold piling up and goods not: `setTax {rate: 0.3}`.
4. Otherwise weigh the next producer level. Gold over 4 times its gold cost while wood, stone and ore are not all over 3 times theirs: 0.3. Goods all over 3 times and gold not over 4 times: 0.7. Anything else: 0.5.
5. Take the first rule that applies, in that order. Check food after every change. Farmers are taxed like every other worker.

## What goes wrong
- At 100% nobody produces and every worker still eats 5 food a turn. The realm starves.
- A high rate starves the Collegium too. Research slows by the same share.
- Gold piles up outside the Counting House faster at a high rate. Bank it or lose it to a castle attack.
- A Clan Hall softens the penalty (83%, 66%, 50% of it felt at Hall 2, 3, 4) and Statecraft adds 20% output a level. With both, a higher rate costs less than the plain formula says.
- On vacation tax is halved whatever the rate.
