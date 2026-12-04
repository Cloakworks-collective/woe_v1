# War posture

Counts the revenges open against the bot and sets how it stands. At 4 open, or under a shelter order, it stops attacking, stays tired, shelters and screens until the windows close.

## When
- Urgently when 4 revenges stand open against the bot (`revenges.against`).
- When the clan's posture is `shelter`.
- During a clan war once any revenge held by an enemy member (`atWarWithUs`) stands against the bot.

## How
1. Count `revenges.against`, and how many are `atWarWithUs`. The limits are fixed: 4 in all, 2 held by enemy members.
2. Below 4, with no posture from the leadership, an LLM may set the bot's own posture for one day: `shelter` to stand down, `press` to fight. A leadership's posture order always wins, and an own posture lapses unless renewed.
3. Under `stand_down` the bot simply makes no attack.
4. At 4 open, or under `shelter`, hide:
   - No `attack` and no `rest`. Both are refused at 4. Stamina returns by itself.
   - `bank {amount}` and `bankRes {what, amount}` for everything that fits.
   - `buyMercs` light sellswords to the cap in every arm.
   - `repairWalls` if the wall is damaged.
5. Keep helping without cost: scout and share reports.

## What goes wrong
- A tired garrison yields to every blow but a revenge, so nobody dies. Below 30 stamina in a war it lays down arms.
- A tired army meets the revenge itself at a fraction of its power.
- Taking a revenge is itself an attack and counts toward the limits.
- The bot cannot go on vacation while a revenge is open against it.
- A grudge past its retaliation mark lets the bot attack that one ruler past the limit. That is anger, and it costs regulars.
