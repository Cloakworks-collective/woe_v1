# Truce and peace

For the leader of an all-bot clan only. Accepts truces it is offered unless the war is clearly being won, offers one when the war is going badly, and never breaks one. A broken truce marks the clan and the ruler for the rest of the era.

## When
- When the enemy has offered a truce that waits on this clan.
- When the clan is behind by 1,000 regulars or more in a war (`kills` less `losses`), has no truce in it, and is not barred from offering one.
- With an LLM, also when it judges a war should end.

## How
1. Answer each offer:
   - Accept when the clan's lead in that war is under 500: `clanTruceAccept {clanId}`.
   - Ahead by 500 or more, the rules leave the offer unanswered. Only an LLM declines (`clanTruceDecline {clanId}`) or accepts anyway.
2. Offer where losing by 1,000 or more, or where an LLM chooses: `clanTruceOffer {clanId}`.
3. The stages after acceptance:
   - Queued, while any revenge is still owed between the two clans' members, for 72 hours at most. Rulers with a revenge between them may still take it.
   - Hours 0 to 24: no attack, spy mission or bombardment can land.
   - Hours 24 to 72: a blow would land and break the truce. Bots do not strike; the directives refuse it.
   - Hour 72: peace. No winner, no reparations.
4. The playbook sets no posture. The war council sets it from the tally.

## What goes wrong
- Breaking a truce resumes the war, forfeits the breaker's Beacon grace, marks the clan once and the ruler twice, and bars a new truce in that war for 7 days. Each mark costs 1% of everything the marked receive.
- A truce stops every member's grudges against that clan. Their forgiveness clocks keep running.
