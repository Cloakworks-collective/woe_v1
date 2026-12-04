# Sell surplus

Posts caravans of goods the bot does not need on the Bazaar, priced to sell, and never recalls them. It also founds the Market Square and seats merchants so caravans can ride.

## When
- When some good has a surplus of at least 200. Never while the bot's side holds the victory clock: goods are worth more as score. Never once the age has a winner.
- Surplus is what is left after keeping back:
  - food: 2 days of eating, and at least twice the granary reserve;
  - wood, stone, ore: 3 levels of the next producer or a day's own output, whichever is more, but no more than the store shelters; plus the wall's mending, the war chest and the first Drill Yard.

## How
1. No Market Square: `build {id: "market_square"}`, but only when the bot could pay 3 times its cost and still keep its savings.
2. Seat merchants as needed, up to 4: `assignWorkers {role: "merchants", count: 1}`, only from idle peasants the garrison line does not need. Each merchant runs one caravan.
3. Largest surplus first. Each caravan carries up to 10,000 × Market Square level.
4. Post: `marketPost {resource, amount, price}`. Ask 1 gold under the cheapest caravan on `market.board`, never under 3. With nothing listed, ask 6.
5. Take the goods out of the vault first: `bankRes {what, amount: -n}`.
6. If more is left than the wagons can carry, raise the Market Square, again only at 3 times its cost in hand.
7. Leave the caravan out until it sells.

## What goes wrong
- Recalling with `marketCancel {orderId}` loses half the remaining load. A bot does not recall.
- A fee of 20% of each sale is burned; the Merchants' Charter cuts it by 4 points a level.
- A caravan takes 66 − 6 × level turns to arrive and cannot be bought until then. Prices can move on the way.
