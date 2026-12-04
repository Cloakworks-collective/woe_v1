# Truce and peace

For the leader of an all-bot clan only. Offers and accepts truces to end wars that cannot be won, and never breaks one. A broken truce marks the clan and the ruler for the rest of the era.

## When
- Offer when the clan is behind on the tally and falling further, or when its own victory clock needs protecting from a defeat.
- Accept when the enemy offers and the clan is not close to winning.
- Decline when the clan leads and the 2,000 margin is in reach.

## How
1. Offer: `clanTruceOffer {clanId}`. Answer theirs: `clanTruceAccept {clanId}` or `clanTruceDecline {clanId}`.
2. The stages after acceptance:
   - Queued, while any revenge is still owed between the two clans' members, for 72 hours at most. No new fight; rulers with a revenge between them may still take it.
   - Hours 0–24: no attack, spy mission or bombardment can land.
   - Hours 24–72: a blow would land and break the truce. Bots do not strike.
   - Hour 72: peace. No winner, no reparations, nothing on either record.
3. Tell the clan: `clanOrder {kind: "posture", what: "stand_down"}`.
4. Keep members sheltered through the soft stage. The other side may break it.

## What goes wrong
- Breaking a truce resumes the war, forfeits the breaker's Beacon grace, gives the other side fresh grace, marks the clan once and the ruler twice, and bars a new truce in that war for 7 days. Each mark costs 1% of everything the marked receive.
- A truce stops the 72-hour stale clock and every member's grudges against that clan. Their forgiveness clocks keep running.
- After peace: no new war between the two for 48 hours and no alliance for 7 days.

