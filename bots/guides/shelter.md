# Shelter gold and goods

Done at every login. Moves gold into the Counting House and goods into the storehouses, up to their capacity. Only what sits outside can be looted, so this is what makes a raid on the realm worthless.

## When
- At every login, without exception. It shelters everything that fits, every time.
- Commands that draw on loose stock (`rest`, deposits, gifts, caravans, market buys) take it out again themselves just before they spend it.

## How
1. Bank all loose gold the Counting House has room for: `bank {amount}`. It shelters 50,000 × 1.9^(level − 1), scaled by its integrity.
2. Then vault each good in turn, food, wood, stone, ore: `bankRes {what, amount}`. Each storehouse shelters 20,000 × 1.9^(level − 1), scaled by its integrity.
3. A negative amount withdraws. Builds and training pay from the vault on their own.
4. If something still sits outside, the stores are full. Raising them, buying troops and levels, and selling or depositing the rest belong to the guide on spending it down.
5. The same step also notes any castle attack or bombardment suffered since the last login, so the defence playbooks stay raised for 5 days after it.

## What goes wrong
- A raid takes goods outside the stores. A castle attack takes gold outside the Counting House. In peace a win takes up to 50% of what is exposed; in a declared clan war it takes all of it.
- Spies take what is outside first. What is inside costs them three times the spies, so it is safer and still not safe.
- Income earned while logged out is exposed until the next login. Stores and a Counting House with spare room matter more than the banking itself.
