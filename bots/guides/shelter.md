# Shelter gold and goods

Done at every login. Moves gold into the Counting House and goods into the storehouses, up to their capacity. Only what sits outside can be looted, so this is what makes a raid on the realm worthless.

## When
- At every login, and again as the last act before logging out, since income piles up outside while the bot is away.
- Leave food loose only for a `rest` about to be ordered, and goods loose only for a deposit, gift or caravan about to be sent. All of those draw on loose stock.

## How
1. Bank gold: `bank {amount}`. The Counting House shelters 50,000 × 1.9^(level − 1), scaled by its integrity.
2. Vault each good: `bankRes {what: "food" | "wood" | "stone" | "ore", amount}`. Each storehouse shelters 20,000 × 1.9^(level − 1), scaled by its integrity.
3. A negative amount withdraws. Builds and training pay from the vault on their own.
4. If something still sits outside, follow the guide on spending it down: raise the store, buy troops and levels, sell or deposit the rest.

## What goes wrong
- A raid takes goods outside the stores. A castle attack takes gold outside the Counting House. In peace a win takes up to 50% of what is exposed; in a declared clan war it takes all of it.
- Spies take what is outside first. What is inside costs them three times the spies, so it is safer and still not safe.
- Income earned while logged out is exposed until the next login. Stores and a Counting House with spare room matter more than the banking itself.

