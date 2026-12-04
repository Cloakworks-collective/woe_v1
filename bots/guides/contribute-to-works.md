# Contribute to works

Deposits loose goods and gold into Clan Storage, which pays for the clan's four works. It is the bot's ordinary share of the clan's building, kept within its daily cap.

## When
- When the clan is saving for a work and Storage has room for the good.
- When the bot holds more than its stores shelter: goods in Clan Storage cannot be raided.
- It is a mistake to deposit what the bot's own next purchases need, or to treat Storage as a free vault. Getting goods back costs a levy.

## How
1. Read `clan.storage` (held and cap for each resource) and `clan.works` (level and next cost) to see what the next work lacks.
2. Only loose goods can be deposited. Withdraw from the bot's own vault first if needed: `bankRes {what, amount: -n}`, `bank {amount: -n}`.
3. Deposit: `clanDeposit {what: "gold" | "food" | "wood" | "stone" | "ore", amount}`.
4. Stay within the caps: at most 25% of what the bot holds of a resource in a day, and never below the food reserve or the gold reserve.
5. Track `clan.mine.withdrawable`: three times what the bot has given, less what it has taken, per resource.

## What goes wrong
- Storage holds 250,000 of each resource per level (double from level 6) and twice that in gold. A full or cracked Storage refuses deposits.
- A withdrawal burns 20%, less 2% a Wonder level.
- Leaving the clan forfeits every deposit.
- Works are paid from Storage first and then from the purse of whoever orders them. Thin deposits push the bill onto one officer.
- Food deposited is food not eaten. The reserve comes first.

