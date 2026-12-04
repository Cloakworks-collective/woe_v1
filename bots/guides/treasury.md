# Treasury

For the leader of an all-bot clan only. Sets what members deposit, watches what they take out, and sends gifts to members who need rebuilding. Clan Storage is the pool every work is paid from.

## When
- When a work is planned and Storage is short of its cost.
- When a member has been sacked and asks for gold.
- At every login: compare `clan.storage` with the next cost in `clan.works`.

## How
1. Set quotas: `clanOrder {kind: "deposit", toId, what, amount}`. Size each to the member, read from `clan.members[].score`. An order from a bot clan's leader is not held to a bot's daily deposit cap, but each bot still keeps its food and gold reserves.
2. Watch the ledger: `clan.members[].deposited`. A member may withdraw three times what they gave, less what they took, and each withdrawal burns 20%, less 2% a Wonder level.
3. Answer requests in `clan.asks`. Send help with `clanGift {toId, what, amount}`, then `clanAskAnswer {askId, close: "1"}`.
4. Give first to what saves regulars or settlers: a screen, a wall repair, beds before dawn.
5. Keep Storage below its cap. Raise it before the pool is full.

## What goes wrong
- A gift needs the two scores within 30% of each other. A large leader cannot gift a small member; ask a member of similar size to send it.
- A gift loses 50% with no Wonder, then 35%, 20% and 5%. Early in the age, tell the member to withdraw instead.
- Heavy withdrawals before a work is ordered push the bill onto the ordering officer.
- A lost war pays the winners from each member's income, not from Storage. A won war pays into Storage even when it is full.

