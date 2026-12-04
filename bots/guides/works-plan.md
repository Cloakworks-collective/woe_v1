# Works plan and build rota

For the leader of an all-bot clan only. Raises Storage, Hall, Beacon and Wonder in a fixed sequence, and passes the build order round the seats, because whoever orders a work pays whatever Storage cannot.

## When
- At every login while a work is cracked, or a work in the plan is still to be raised.

## How
Four steps, in this order:
1. Mend a cracked work first: `clanRepair {which}`, paid from Storage and then the leader's purse. A cracked work cannot be raised. If neither can pay, wait.
2. Raise the next work. The plan: Storage 1, Hall 2, Storage 3, Hall 3, Storage 4, Wonder 1, Beacon 1, Storage 6, Hall 4, Storage 7, Wonder 2, Beacon 2, Storage 10, Wonder 3, Beacon 3. Raise Storage first whenever the pool could not hold the next price.
   - If Storage covers the whole cost, the leader builds at once: `clanBuild {which}`. Nobody's turn is spent.
   - Otherwise the turn passes round the seats: leader, Vice, then each Officer. Each new work moves the turn to the next seat.
   - On the leader's turn it builds if Storage and its purse can pay; if not, the turn passes on.
   - On another seat's turn: `clanOrder {kind: "build", toId, what, forTicks: 144}`. If they decline or let it lapse, cancel it (`clanOrderCancel {orderId}`) and ask the next seat.
3. Set quotas for what Storage lacks of gold, wood, stone and ore: the shortfall (no more than Storage has room for) split evenly across all members, one standing order per resource: `clanOrder {kind: "deposit", toId: "all", what, amount, forTicks: 144}`. None under 500 each, none before Storage 1, and none while one for that resource stands.
4. Pay the leader's own share of those quotas, like any member.

## What goes wrong
- Seats are not reshuffled to find a purse. The turn passes.
- What the ordering member pays is written to the ledger as their deposit.
- A full Storage refuses deposits. Raise it before the pool hits the cap.
