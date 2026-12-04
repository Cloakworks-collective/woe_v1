# War council

For the leader of an all-bot clan only. Chooses which wars to declare, names targets, schedules timed strikes and tracks the tally. A war is won by killing 2,000 more enemy regulars in the clan's own attacks, so the council's work is finding regulars that can be killed.

## When
- When an enemy clan's members keep attacking the clan's own. Those attacks hand out the revenges that make killing possible.
- When the leading clan's victory clock must be stopped: a clan that loses a war has its clocks frozen for 48 hours.
- With no LLM available, start no wars.
- It is a mistake to declare on a clan that will sit behind tired garrisons and never attack. Nothing answers a clan that turtles perfectly.

## How
1. Declare: `clanDeclareWar {clanId}`. War cannot be declared on an ally, or within 48 hours of the last war with that clan.
2. Grace: blows on a clan's members land at peacetime rates for 6 hours, plus 6 per level of that clan's Beacon. Plan the first strikes for when the enemy's grace ends.
3. Read `clan.revengeBoard` at every login. Each entry is a chance to kill regulars.
4. Schedule: `clanOrder {kind: "support", toId, targetId, atTick}` for the softeners and `clanOrder {kind: "strike", toId, targetId, atTick}` for the holder, one tick later.
5. Set stances: `clanOrder {kind: "posture", what: "press" | "shelter" | "stand_down"}`.
6. Track `clan.wars[].kills` and `losses`, and each member's open revenges.

## What goes wrong
- A defender's kills count for nobody. The clan cannot win by being attacked.
- Losing costs every member 5% of their experience, 20% of their income for 24 hours, and 48 hours of frozen clocks.

