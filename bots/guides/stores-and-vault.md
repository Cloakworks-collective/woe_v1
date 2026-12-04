# Storehouses and vault

Raises the Granary, Timberyard, Mason's Yard, Ironhold and Counting House when the bot holds more than they shelter. Capacity is the only thing that keeps income earned overnight from being loot.

## When
- When loose goods of one kind exceed a quarter of that store's capacity after vaulting, or loose gold does the same against the Counting House.
- And only when the level would newly shelter at least half of what it costs, unit for unit. What the bill itself takes from that pile counts as sheltered, so a level can be worth it even when it shelters less than it costs.
- Never out of what is saved for the first Drill Yard or a war chest.

## How
1. Capacities: a storehouse shelters 20,000 × 1.9^(level − 1) of its good; the Counting House shelters 50,000 × 1.9^(level − 1) gold. Both are scaled by the building's integrity.
2. Look at each in turn: gold, food, wood, stone, ore. Raise each one that passes both tests by one level a login: `build {id: "counting_house"}` for gold, `granary` for food, `timberyard` for wood, `masons_yard` for stone, `ironhold` for ore.
3. What was outside is vaulted at the next shelter step: `bank {amount}`, `bankRes {what, amount}`.
4. If the level is out of reach or not worth it, shrink the pile: see the guide on spending it down.

## What goes wrong
- Stores are a bombardment's favourite target in the town. A cracked store shelters less and spills the rest outside for the raid that follows. Mend it before raising it.
- A cracked building cannot be raised until repaired.
- Each level nearly doubles capacity and costs more than the last. The top levels are for realms saving toward a high wall or a clan work.
- Goods in the vault are still within reach of spies, at three times the spies.
