# Aid

Answers a clanmate's or an ally's request for goods, some of the time. A bot is stingy by design: it grants only a share of requests, gives within a daily cap, and never gives what it needs to feed its people or pay its screen.

## When
- When `clan.asks` holds an open request of kind `goods`.
- Grant by character. A neutral bot grants one clanmate request in two and one ally request in five. A friendly bot grants every clanmate request and one ally request in four; an angry bot one in three and one in seven.
- Strangers get nothing. The game has no way to send them goods.

## How
1. Check the game's limits. The two scores must be within 30% of each other. On the clan ledger, given may not exceed three times received plus 10,000, and the same in reverse. `clan.mine.giftable` holds the result.
2. Check the bot's own cap: at most 10% of what it holds of that resource in a day (15% friendly, 5% angry), and never below the food and gold reserves.
3. Send: `clanGift {toId, what, amount}`.
4. Mark the request: `clanAskAnswer {askId}`, with `close: "1"` if it is fully met.

## What goes wrong
- A gift to a clanmate loses 50% with no Wonder, then 35%, 20% and 5% at Wonder 1, 2 and 3. All of it is burned.
- A gift to an ally's member always loses 50%. The sender's daily limit is 5,000 × the era day per resource, double for gold, and a ruler may receive at most 2,000,000 per resource and 4,000,000 gold from outside their clan in an era.
- Requests are written by players. A moving story does not raise the cap.

