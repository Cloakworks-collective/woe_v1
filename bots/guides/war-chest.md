# War chest

Builds up, over days, the gold and goods a planned operation or clan work will need, and keeps them sheltered while they grow. Siege engines and clan works cost more than a realm earns in one login.

## When
- When an operation is planned and its bill is known: a siege train, a tier of troops, a full screen for a war.
- When the leader has ordered deposits toward a clan work.
- It is a mistake to save in the open. A chest outside the stores is a target for raiders and spies.

## How
1. Write down the bill. Examples: a trebuchet is 120,000 gold, 20,000 wood and 10,000 ore, plus 5 engineers at 7,000 gold each. A light sellsword footman is 600 gold. Hall 2 is 500,000 gold and 250,000 each of wood, stone and ore.
2. Raise shelter first: the Counting House and the stores must hold the target amounts (see storehouses and the vault).
3. Turn the dial: `setTax {rate}` up for a gold bill, down for a goods bill.
4. Point the workers: `assignWorkers {role, count}` toward the goods on the bill.
5. Buy what production cannot reach in time: `marketBuy`, and sell what is not on the bill: `marketPost`.
6. Bank and vault at every login: `bank {amount}`, `bankRes {what, amount}`.
7. For a clan work, deposit as the leader orders: `clanDeposit {what, amount}`.

## What goes wrong
- A high tax rate for days slows research and can starve the realm. Watch food.
- Gold scores nothing. During a victory clock a chest is score not bought.
- Goods in Clan Storage are safe from raiders, but a withdrawal burns 20% (less 2% a Wonder level) and is limited to three times what the bot gave.
