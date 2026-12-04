# Contribute to works

Deposits gold, wood, stone and ore into Clan Storage toward the next work the clan is saving for. It is the bot's ordinary share of the clan's building, kept within its daily cap.

## When
- When the clan has Storage at level 1 or more. Before that nothing can go in.
- When the next work in the plan still lacks something Storage has room for, and the bot can put in at least 100 of it.
- Not while the bot is short of gold for its own needs: a sellsword screen or a wall repair when revenges are open or a war is on, or beds for the dawn's settlers.

## How
1. Find the next work. The plan runs Storage 1, Hall 2, Storage 3, Hall 3, Storage 4, Wonder 1, Beacon 1, Storage 6, Hall 4, Storage 7, Wonder 2, Beacon 2, Storage 10, Wonder 3, Beacon 3. Storage goes first whenever the pool could not hold the next price.
2. For each of gold, wood, stone and ore: what that work costs, less what Storage holds (`clan.storage`).
3. Deposit the smallest of: what is lacking, the bot's daily cap, and the room left in Storage. Skip anything under 100.
4. Only loose goods can be deposited. Take them out of the vault first: `bankRes {what, amount: -n}`, `bank {amount: -n}`.
5. Deposit: `clanDeposit {what, amount}`. Measure again after each one.

## What goes wrong
- The daily cap is 25% of what the bot held of a resource at the day's start, and never below the gold reserve.
- Storage holds 250,000 of each good per level (double from level 6) and twice that in gold. A full or cracked Storage refuses deposits.
- A withdrawal burns 20%, less 2% a Wonder level. `clan.mine.withdrawable` shows what may be drawn back: three times what was given, less what was taken.
- Works are paid from Storage first, then from the purse of whoever orders them. Thin deposits push the bill onto one officer.
