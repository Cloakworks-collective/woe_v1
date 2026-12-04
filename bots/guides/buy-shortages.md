# Buy shortages

Buys the goods the next purchases lack. The Bazaar sells what other players have posted, cheapest first; the Black Market sells without limit at the worst price in the realm. Gold is plentiful in this game and goods are scarce, so buying is often the fastest way through a bottleneck.

## When
- When one good is all that stands between the bot and a build, a muster or a repair it needs now.
- When food is short (see feeding the realm).
- Use the Black Market only when the need cannot wait: a screen or repair before a revenge, beds before dawn.
- It is a mistake as a habit. Workers at a raised producer make goods far more cheaply than gold buys them.

## How
1. Read `market.board`: the price and the supply for each good.
2. Buy from the Bazaar: `marketBuy {resource: "food" | "wood" | "stone" | "ore", amount}`. The order fills from the cheapest caravans upward, so a large order pays more per unit as it climbs. Prices run from 2 to 19 gold.
3. If the supply is too thin: `blackMarketBuy {resource, amount}`, at 20 gold a unit, instant and unlimited.
4. Goods arrive at once, outside the stores. Spend them or vault them: `bankRes {what, amount}`.
5. Keep the gold reserve. Do not empty the treasury a screen will need.

## What goes wrong
- Only caravans that have arrived can be bought. Supply on the board can vanish between the briefing and the order.
- A big order can clear the cheap end and finish near 19 a unit, close to the Black Market's price.
- The market is anonymous. The bot cannot buy from a particular ruler or favour a clanmate through it.

