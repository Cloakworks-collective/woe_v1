# Works plan and build rota

For the leader of an all-bot clan only. Decides the order in which Storage, Hall, Beacon and Wonder are raised, and rotates which officer gives each build order, because whoever orders a work pays whatever Storage cannot.

## When
- From the founding onward, at every login where `clan.works` shows a level within reach.
- When a work is damaged: repair comes before raising.
- It is a mistake to order a work Storage cannot nearly cover. The gap falls on one member's purse.

## How
1. Plan Storage first. It holds 250,000 of each resource per level (double from level 6) and twice that in gold. A level costs 100,000 gold and 50,000 each of wood, stone and ore, times the level.
2. The sequence the costs force:
   - Storage 1, then Hall 2 (500,000 gold, 250,000 each).
   - Storage 3, then Hall 3 (1.5M gold, 750K each).
   - Storage 4, then Wonder 1 (1M gold, 500K each).
   - Storage 6, then Hall 4 (3M gold, 1.5M each).
   - Storage 7, then Wonder 2 (2.5M, 1.25M each). Storage 10, then Wonder 3 (5M, 2.5M each).
   - Beacon (400K, 1M, 2M gold and half that in each good) when a war is expected.
3. Set quotas: `clanOrder {kind: "deposit", what, amount}`.
4. Give the build to whoever has the purse: `clanSetRole {targetId, role: "officer"}`, then `clanOrder {kind: "build", toId, what: "hall"}`. That officer issues `clanBuild {which}`.
5. Repairs: `clanRepair {which}`.

## What goes wrong
- What the ordering member pays is written to the ledger as their deposit, so it raises what they may withdraw.
- A cracked work cannot be raised until repaired.
- A full Storage refuses deposits. Raise it before the pool hits the cap.

