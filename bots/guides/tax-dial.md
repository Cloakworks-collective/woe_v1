# Tax dial

One setting trades gold against everything the workers make. A high rate fills the treasury and stalls production and research; a low rate does the reverse. The bot moves it to match what its next purchases cost.

## When
- When goods pile up outside the stores and gold does not: raise it. When gold piles up outside the vault and goods do not: lower it.
- When the next purchases need gold and goods are plentiful: raise it. The reverse, or after a sacking: lower it.
- Otherwise leave it at half.

## How
1. Know the trade. Gold is 50 × rate per civilian per turn. A worker, a scholar included, makes 10 × building level × (1 − rate).
2. Compare holdings with the cost of the next build or muster. Gold over four times the cost and goods short: `setTax {rate: 0.3}`. Goods over three times the cost and gold short: `setTax {rate: 0.7}`. Otherwise `setTax {rate: 0.5}`.
3. While saving for the first Drill Yard with its gold in hand: `setTax {rate: 0.1}`.
4. Check food after every change. Farmers are taxed like every other worker.

## What goes wrong
- At 100% nobody produces and every worker still eats 5 food a turn. The realm starves.
- A high rate starves the Collegium too. Research slows by the same share.
- Gold piles up outside the Counting House faster at a high rate. Bank it or lose it to a castle attack.
- A Clan Hall softens the penalty (83%, 66%, 50% of it felt at Hall 2, 3, 4) and Statecraft adds 20% output a level. With both, a higher rate costs less than the plain formula says.
- On vacation tax is halved whatever the rate.

