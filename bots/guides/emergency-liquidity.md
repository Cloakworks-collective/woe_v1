# Emergency liquidity

Turns goods or siege engines into gold at once, at a heavy loss. The Black Market pays 1 gold a unit for any good, and breaks up engines for half their build cost. It is for the hour when gold now is worth more than goods later.

## When
- Only in a real emergency, and only for the gold the bot cannot cover from all it holds, the vault included:
  - a revenge is open against it, and it cannot pay to re-hire its whole sellsword screen and mend its wall;
  - it is starving, and cannot pay the fence for half a day of food.
- Nothing else is an emergency. Not once the age has a winner.

## How
1. Raise only the gold the emergency needs. Gold in the Counting House counts: `bank {amount: -n}` before selling anything.
2. Goods first, since they come back with the next harvest: `blackMarketSell {resource, amount}`, wood, stone, ore, then food. Keep the goods the wall's mending needs. Sell only surplus food, and none while starving.
3. Then engines, cheapest first: `sellSiege {type, count}`. Only a type in full repair can be sold. Break up only as many as the shortfall needs.
4. Spend the gold on the thing that justified the sale, in the same login.

## What goes wrong
- Buying the same goods back from the Black Market costs 20 a unit. A round trip loses 19 in 20.
- Food may never be sold below the reserve. The action layer refuses it.
- Selling trebuchets ends the bot's part in any bombardment. Selling Tower Catapults lowers score by 1,000 each and opens the wall.
- Engineers left with no engines to man still need troops to guard them and bunks to sleep in.
- A clanmate may lend the gold instead: `clanAsk {kind: "goods", what: "gold", amount}`. That is a judgement; the rules do not wait for an answer.
