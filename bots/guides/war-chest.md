# War chest

Sets aside the gold and goods a known bill will need, so the bot's other spending leaves them alone, and buys what the chest lacks at a fair price.

## When
- When a bill is known. In this order: one the bot names for a planned operation; an open clan order to deposit; a clan order to build a work, where the bot pays what Clan Storage cannot; an appointment that carries a bill.
- Close the chest when the need is gone. Nothing is saved once the age has a winner.

## How
1. Write down the bill. Examples: a trebuchet is 120,000 gold, 20,000 wood and 10,000 ore, plus 5 engineers at 7,000 gold each. Hall 2 is 500,000 gold and 250,000 each of wood, stone and ore.
2. Open the chest for it. From then on selling, buying and spending-down leave that much of each kind alone.
3. For each good the chest lacks, buy at the Bazaar only at 8 gold a unit or less, with gold above the reserve and the chest: `marketBuy {resource, amount}`. Otherwise let production fill it.
4. Keep it sheltered: `bank {amount}`, `bankRes {what, amount}` at every login.
5. For a clan order, deposit as ordered: `clanDeposit {what, amount}`.
6. When the bill is paid or withdrawn, close the chest so the goods go back to ordinary use.

## What goes wrong
- A chest outside the stores is a target for raiders and spies. The Counting House and stores must be large enough to hold it.
- Gold scores nothing. During a victory clock a chest is score not bought.
- Goods in Clan Storage are safe from raiders, but a withdrawal burns 20% (less 2% a Wonder level) and is limited to three times what the bot gave.
