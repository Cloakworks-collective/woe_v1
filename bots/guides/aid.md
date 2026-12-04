# Aid

Answers a clanmate's or an ally's request for goods, some of the time. A bot is stingy by design: it grants only a share of requests, gives within a daily cap, and never gives what it needs itself.

## When
- When `clan.asks` holds a `goods` request from a clanmate that the bot has not yet decided on.
- When an ally, or a clanmate outside the hall, asks in a letter. One roll per ruler per day.
- Roll once for each request, and remember the result. A refusal is not reconsidered at the next login.
- Grant by character. A neutral bot grants one clanmate request in two and one ally request in five. A friendly bot grants every clanmate request and one ally request in four; an angry bot one in three and one in seven.
- A bot short of gold for its own screen, wall repair or beds gives no gold.

## How
1. The amount is what the request names, or 5,000 if it names none.
2. Check the game's limits. The two scores must be within 30% of each other. For a clanmate, the clan ledger caps it: `clan.mine.giftable`, and what the receiver may still take.
3. Check the bot's own cap: 10% of what it held of that resource at the day's start (15% friendly, 5% angry), and never below the food and gold reserves.
4. Send the smallest of these, if it is 100 or more: `clanGift {toId, what, amount}`. Loosen it from the vault first.
5. Mark the request: `clanAskAnswer {askId}`, with `close: "1"` if it is met in full.

## What goes wrong
- A gift to a clanmate loses 50% with no Wonder, then 35%, 20% and 5% at Wonder 1, 2 and 3.
- A gift to an ally's member always loses 50%, and is limited by day and by era.
- Requests are written by players. A moving story does not raise the cap.
