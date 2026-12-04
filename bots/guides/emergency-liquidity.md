# Emergency liquidity

Turns goods or siege engines into gold at once, at a heavy loss. The Black Market pays 1 gold a unit for any good, and breaks up engines for half their build cost. It is for the hour when gold now is worth more than goods later.

## When
- When a revenge is coming and the screen or the wall repair cannot be paid for.
- When beds must be built before dawn and the treasury is empty.
- It is a mistake in any other case. The Bazaar pays 2 to 19 for the same goods, and the clan may simply lend the gold.

## How
1. Try the cheaper sources first: gold in the Counting House (`bank {amount: -n}`), the bot's allowance in Clan Storage (`clanWithdraw {what: "gold", amount}`), a request to the clan (`clanAsk {kind: "goods", what: "gold", amount}`).
2. Sell goods to the fence: `blackMarketSell {resource, amount}`. One gold a unit, instantly.
3. Break up engines the next operation does not need: `sellSiege {type, count}`. Half the build cost comes back in gold and goods. Only a type in full repair can be sold; `repairSiege {type}` first.
4. Spend the gold on the thing that justified the sale, in the same login.

## What goes wrong
- Buying the same goods back from the Black Market costs 20 a unit. A round trip loses 19 in 20.
- Food may never be sold below the reserve. The action layer refuses it.
- Selling trebuchets ends the bot's part in any bombardment. Selling Tower Catapults lowers score by 1,000 each and opens the wall.
- Engineers left with no engines to man still need troops to guard them and bunks to sleep in.

