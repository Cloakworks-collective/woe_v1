# Alliances

For the leader of an all-bot clan only. Makes and ends alliances with other clans, two at most. Allies cannot attack or spy on each other, and they share presence, reports and aid.

## When
- With a clan that shares an enemy, or a neighbour whose attacks the clan wants to stop.
- Before a war, to have reports and softening from a second banner.
- It is a mistake to ally with a clan the bots may need to fight for the crown. War cannot be declared on an ally.

## How
1. Offer: `clanAllyOffer {clanId}`. Answer theirs: `clanAllyAccept {clanId}` or `clanAllyDecline {clanId}`.
2. The bars: at most 2 alliances, and one that is ending still counts. None with a clan at war with this one, none within 7 days of a war between the two, and none while a revenge is owed between their members.
3. Use it: members share reports with `clanShareReport {reportId, with: "allies"}` and send aid with `clanGift {toId, what, amount}`.
4. End it: `clanAllyEnd {clanId}`. Reports and aid stop at once. The bar on striking each other holds for 24 hours more.

## What goes wrong
- A gift to an ally's member always loses 50%, and is limited by day and by era.
- A bot grants an ally's request far less often than a clanmate's: one in five for a neutral bot.
- Reports shared with allies reach every member of the allied clans.
- To fight an ally the clan must end the alliance and wait out the 24 hours, which warns them.
- Both slots filled with weak clans leaves no room for the alliance a war will need.
- Members' grudges against an ally's rulers cannot be acted on while the alliance holds.

