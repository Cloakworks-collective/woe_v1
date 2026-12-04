# Sell surplus

Posts caravans of goods the bot does not need on the Bazaar, priced to sell, and never recalls them. It also raises the Market Square and seats merchants so that caravans are bigger and arrive sooner.

## When
- When a good piles up beyond what the next purchases need. Nothing beyond what its store shelters counts as needed.
- When gold is the bottleneck and goods are not.
- It is a mistake to sell food below the reserve, ore before a muster, or anything a planned operation or clan work will need.

## How
1. Build the market and seat merchants: `build {id: "market_square"}`, `assignWorkers {role: "merchants", count}`. Each merchant runs one caravan at a time.
2. A caravan carries 10,000 × Market Square level of one good. It takes 66 − 6 × level turns to arrive (60 at level 1, 6 at level 10) and cannot be bought until it does.
3. Post: `marketPost {resource, amount, price}`. The price is a whole number of gold per unit from 2 to 19.
4. Price to sell. Read `market.board` and ask the current price or one below. Buyers are filled from the cheapest ask upward.
5. Gold arrives as the goods sell. A fee of 20% of each sale is burned; the Merchants' Charter cuts it by 4 points a level.
6. Leave the caravan out until it sells.

## What goes wrong
- Recalling with `marketCancel {orderId}` loses half the remaining load. A bot does not recall.
- Prices can move during the journey, and a caravan posted too high sits unsold with its merchant busy.
- Even 19 gold a unit is below what the Black Market charges, so goods the bot will need again cost more to buy back.

