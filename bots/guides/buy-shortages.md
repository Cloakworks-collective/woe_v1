# Buy shortages

Buys the wood, stone and ore the bot's next purchases lack. The Bazaar sells what other players have posted, cheapest first; the Black Market sells without limit at the worst price in the realm.

## When
- When the goods for mending a damaged wall, or for the next producer level, are short. Food is not bought here; see feeding the realm.
- Mending the wall cannot wait when the bot's side holds the victory clock or any revenge is open against it. Everything else can wait.
- A shortage that can wait is bought only at the Bazaar, only at 8 gold a unit or less, and only from gold above the reserve and the war chest.
- Nothing is bought once the age has a winner.

## How
1. Read `market.board`: the price and the supply for each good.
2. Urgent: buy at the Bazaar whatever it asks, `marketBuy {resource, amount}`, then the rest from the fence, `blackMarketBuy {resource, amount}`, at 20 gold a unit.
3. Can wait: `marketBuy` only while the price is 8 or less, spending at most half the spare gold in one login. Otherwise wait for a caravan.
4. The markets take loose gold only. Take out of the vault what the purchase costs: `bank {amount: -n}`. Bank back what is left over, so a dearer caravan cannot take more than was meant.
5. Goods arrive at once, outside the stores. Spend them or vault them: `bankRes {what, amount}`.

## What goes wrong
- Only caravans that have arrived can be bought. Supply on the board can vanish between the briefing and the order.
- A big order can clear the cheap end and finish near 19 a unit, close to the Black Market's price.
- Workers at a raised producer make goods far more cheaply than gold buys them. Buying is a bottleneck tool, not a habit.
