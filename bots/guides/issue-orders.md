# Orders

For the leader of an all-bot clan only. Passes on an order an LLM composed, withdraws orders with nothing left to ask, and chases members who have not answered. Orders are the only thing that commands a bot, and bots obey them even with no LLM.

## When
- When an order of the leader's is moot: every member it asked has answered `done` or `declined`, or it is a deposit quota for a resource Storage no longer lacks.
- When an order to one named member has gone 6 hours (36 ticks) without an answer and has not been chased yet.
- With an LLM, rarely, to give an order of its own.

## How
1. An LLM's order goes out as composed: `clanOrder {kind, toId, what, amount, targetId, atTick, text}`.
   - `kind`: `deposit`, `build`, `scout`, `strike`, `support`, `posture` or `note`.
   - `toId`: one member's id, or all when left out.
   - `what`: the resource, the work, or the stance (`press`, `shelter`, `stand_down`).
   - `atTick`: supporters at T, the striker at T + 1.
   - `forTicks`: one day when left out. `text`: 300 characters at most.
2. Withdraw each moot order: `clanOrderCancel {orderId}`. Leave alone the build order the rota is waiting on, and any posture: it stands until it lapses or is replaced.
3. Chase once, in the hall, by name: `chat {channel: "clan", body}`, saying an order waits for their answer. Each order is chased only once.

## What goes wrong
- The rules do not reassign a silent striker. An LLM must give the order again to someone else.
- An order to all for a strike gives nobody the duty. Name the striker.
- A bot declines a strike at 4 open revenges or under a stand-down or shelter posture. Plan around declines.
- Two clan lines a login at most. Chasing uses one.
