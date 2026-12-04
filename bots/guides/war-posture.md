# War posture

Counts the revenges open against the bot and weighs each new attack against them. When the bot has handed out too many, it stops attacking, stays tired, shelters and screens until the windows close.

## When
- At every login during a clan war.
- Whenever `revenges.against` grows.
- When a clan order of kind `posture` sets a stance.

## How
1. Count `revenges.against`, and how many are marked `atWarWithUs`. Note each expiry.
2. The limits are fixed, with or without an LLM: four revenges open in all, and two held by enemy members. Taking a revenge is itself an attack and counts.
3. Under the limits: keep to rulers who already hold a revenge on the bot, and attack others only where the gain is worth the revenge given away.
4. At four, hide:
   - No `attack`, and no spy mission below triple turns.
   - No `rest`: it is refused. Below 30 stamina in a war the garrison yields to every blow except the revenge.
   - `bank {amount}` and `bankRes {what, amount}` for everything.
   - `buyMercs` to the cap for every arm.
   - `repairWalls`, restock the Battlements, `setScoutOrder {order: "works"}`, `setSortie {enabled: false}`.
5. Keep helping without cost: scout, share reports, send spies with triple turns.

## What goes wrong
- Stamina returns by 1 a turn while there is food. A bot that hid at 25 is above the floor again within the hour.
- A tired army meets the revenge itself at a fraction of its power.
- The bot cannot go on vacation while a revenge is open against it.
- A grudge past its retaliation mark lets the bot attack that one ruler past the limit. That is anger, and it costs regulars.

