# Spend it down

Keeps as little as possible outside the stores. Every ruler raids now. A raid takes goods, a castle attack takes gold, and both take only what is outside. A realm earns faster than it spends, so the pile is emptied on purpose.

## When
- Whenever more than about three hours of income would still lie outside after banking.
- First of all when a revenge is open against the bot, or it was looted since its last login.
- Never out of what is being saved: the first Drill Yard and the war chest stay whole.

## How
1. Bank and vault what fits: `bank {amount}`, `bankRes {what, amount}`.
2. Raise the store that overflows, when the level would shelter at least half of what it costs: `build {id: "granary" | "timberyard" | "masons_yard" | "ironhold" | "counting_house"}`.
3. Buy what cannot be carried off, most needed first: regulars toward 200 per wall level, `muster_hall` bunks, `hearthstead` beds two days ahead, producer levels, trainers, the `collegium`, ladders and crews, parapet stores, sellswords, then the wall.
4. Gold outside and goods short: buy what the next producer level lacks with `marketBuy` or `blackMarketBuy`.
5. Sell the rest: `marketPost {resource, amount, price}`, or `clanDeposit {what, amount}` within the daily cap.
6. Last, for more than half a day of income: `blackMarketSell {resource, amount}`, only as much as the Counting House can then shelter.

## What goes wrong
- The fence pays one gold a unit.
- Food is sold only above two days of eating. The directive guards the reserve.
- A caravan is never recalled: that loses half the load.
- Income earned while logged out is exposed until the next login.
- Past level 8 a store level often shelters less than it costs.
