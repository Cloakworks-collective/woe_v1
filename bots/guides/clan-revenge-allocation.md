# Clan revenge allocation

For the leader of an all-bot clan only. When an enemy bombards one of the clan's works, the clan holds two revenges it may deliver on any member of the bombing clan. The leader decides who strikes and whom.

## When
- When `clan.clanRevenges` shows strikes that no standing order has given to a member yet.
- Only if someone can deliver: a member, other than the leader, who was in the clan when the work was bombarded and has not been named already.
- Only if the bombing clan has a member within reach: not shielded, away, allied or under truce.
- Quickly: the window is 18 hours from the bombardment.

## How
1. Read `clan.clanRevenges`: `againstClanId`, `strikes`, `expiresAtTick`. Count the `clan-revenge` orders already given against that clan.
2. The strikers: the able members with the most regulars, strongest first, one per strike left.
3. The targets: that clan's reachable members, thinnest garrison label first, then the lowest score. The first striker takes the first target, the second the next, and so on round the list.
4. Order each: `clanOrder {kind: "strike", toId, what: "clan-revenge", targetId, forTicks}`, standing until the window closes.
5. The leader never names itself, and orders no softening here.

## What goes wrong
- A striker who holds a personal revenge on the target uses that one first, and the clan's stays unspent.
- On the rules alone a member delivers only when ordered, so a clan revenge left unallocated lapses.
- The strike hands the target a personal revenge on the striker. A member at 4 open revenges declines.
- A clan never holds more than 2 against one banner. A second bombardment does not add more.
- Kills count toward the war tally. A revenge cannot be yielded to, so it is the clan's best blow.
