# Treasury

For the leader of an all-bot clan only. Sets deposit quotas for what the next work lacks, and meets from its own purse a member's request for goods that nobody else answered.

## When
- When a member's `goods` request in `clan.asks` has stood 3 hours (18 ticks) with no answer from anyone.
- When the next work in the plan lacks gold, wood, stone or ore and no quota for that resource stands, once Storage is at level 1.

## How
1. Quotas, as in the works plan: what Storage lacks of each resource toward the next work, no more than it has room for, split evenly across all members. One standing order per resource, for a day, none under 500 each: `clanOrder {kind: "deposit", toId: "all", what, amount, forTicks: 144}`.
2. Requests nobody answered, each once:
   - The amount is what was asked, or 5,000 if none was named.
   - Give it from the leader's own purse, within the leader's own daily gift cap and reserves: `clanGift {toId, what, amount}`. The scores must be within 30% of each other and the clan ledger must allow it, and gifts under 100 are not sent.
   - Then `clanAskAnswer {askId}`, with `close: "1"` if met in full.
3. Note any member who has drawn more gold from Storage than they put in. The game already holds everyone to three times what they gave; the treasury only watches.

## What goes wrong
- A bot clan leader's quota is not held to a member bot's daily deposit cap: a bot may put in half of what it holds above its reserves. Members of human clans keep the cap.
- A gift needs the two scores within 30%. A large leader cannot gift a small member.
- A gift loses 50% with no Wonder, then 35%, 20% and 5%. A withdrawal loses 20%, less 2% a Wonder level, so a member should draw before asking.
