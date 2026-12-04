# Spend it down

Keeps as little as possible outside the stores, since a raid or a castle attack takes only what is outside. A realm earns faster than it spends, so the pile is emptied on purpose.

## When
- When more than 3 hours of the bot's own income of a kind (at least 2,000) lies outside a store. Wanted more the bigger the pile.
- Most of all when a revenge is open against the bot, or it was looted since its last login.
- Not when the age has a winner. After a run that found nothing to do, not again for 36 turns unless threatened.

## How
Never touch the savings: the first Drill Yard and the war chest. Buy only what draws on a pile that is too large. Stop when every pile is small, or after about 45 commands.
1. Bank and vault what fits: `bank {amount}`, `bankRes {what, amount}`.
2. Raise each overflowing store up to 3 levels, when a level shelters at least half of what it costs.
3. Then, in order: the first Drill Yard; regulars toward 35% of civilians and 200 per wall level, with bunks; `hearthstead` beds 2 days ahead; up to 3 producer levels; up to 3 trainer, Forge or Armoury levels; up to 3 `collegium` levels; ladders and crews; parapet stores; sellswords if gold is piling up (not under peace or shield); then the wall, if manned or the pile is over half a day of income.
4. A producer level short of goods: buy the lack with `marketBuy` or `blackMarketBuy`, if half the loose gold covers it all.
5. Shelter and raise the stores again.
6. Sell goods at the Bazaar by the market's rules (`marketPost`); in a clan, `clanDeposit {what, amount}` within the daily cap.
7. Last, for a pile over half a day of income: `blackMarketSell {resource, amount}`, only as much as the Counting House can then shelter as gold.

## What goes wrong
- The fence pays 1 gold a unit.
- Food is sold only above two days of eating.
- A caravan is never recalled: that loses half the load.
