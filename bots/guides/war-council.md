# War council

For the leader of an all-bot clan only. Declares wars, names timed strikes and works to shell, sets the clan's posture from the tally, and names an enemy for scouting. A war is won by killing 2,000 more enemy regulars in the clan's own attacks.

## When
- With no war, only with an LLM, and rarely: starting a war is a judgement. On the rules alone no war is declared.
- In a war: when the tally calls for a posture the clan does not have, when an enemy member should be scouted, or when an LLM has a strike to order.

## How
1. Judgements, only with an LLM:
   - Declare: `clanDeclareWar {clanId}`. Not on an ally, nor within 48 hours of the last war with that clan.
   - A timed strike: `clanOrder {kind: "strike", toId, targetId, atTick}`. With no `toId` it goes to all.
   - Shelling a work: `clanOrder {kind: "strike", toId, what, targetId}`, where `what` is the work. Each shelling hands that clan 2 revenges on any member.
2. Set the posture from the tally (`kills` less `losses` in each war), for a day:
   - Behind by 1,000 or more in any war: `shelter`.
   - Otherwise, ahead by 500 or more in a war past its grace with no truce: `press`.
   - Cancel the standing posture (`clanOrderCancel {orderId}`), then `clanOrder {kind: "posture", toId: "all", what, forTicks: 144}`.
   - The council never orders `stand_down`; a posture stands until it lapses or is replaced.
3. Name a scout target: outside the opening peace, and only when no scouting order stands, the enemy member with the thinnest garrison label, then the lowest score, in a war with no truce: `clanOrder {kind: "scout", toId: "all", targetId, forTicks: 144}`.

## What goes wrong
- Grace: blows land at peacetime rates for 6 hours plus 6 per level of the enemy's Beacon.
- A defender's kills count for nobody. The clan cannot win by being attacked.
- Losing costs every member 5% of their experience, 20% of their income for 24 hours, and 48 hours of frozen clocks.
