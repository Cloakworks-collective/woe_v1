# Alliances

For the leader of an all-bot clan only. Answers offers of alliance, and with an LLM makes and ends alliances, two at most. Allies cannot attack or spy on each other, and they share presence, reports and aid.

## When
- When another clan has offered an alliance.
- With an LLM, rarely, to offer or end one: with a clan that shares an enemy, or before a war, to have reports and softening from a second banner.
- It is a mistake to ally with a clan the bots may need to fight for the crown. War cannot be declared on an ally.

## How
1. Answer each offer:
   - On the rules alone, a peaceable bot (a ceiling of 6 attacks a day or less, the friendly default) accepts: `clanAllyAccept {clanId}`. Any other bot leaves the offer standing for an LLM to weigh.
   - An LLM may accept, or decline with `clanAllyDecline {clanId}`.
2. Offer, only with an LLM: `clanAllyOffer {clanId}`.
3. End, only with an LLM: `clanAllyEnd {clanId}`. Reports and aid stop at once. The bar on striking each other holds for 24 hours more.
4. The bars: at most 2 alliances, and one that is ending still counts. None with a clan at war with this one, none within 7 days of a war between the two, and none while a revenge is owed between their members.

## What goes wrong
- Members share with allies through `clanShareReport {reportId, with: "allies"}`, which reaches every member of the allied clans.
- A gift to an ally's member always loses 50%, and is limited by day and by era.
- A bot grants an ally's request far less often than a clanmate's: one in five for a neutral bot.
- Grudges against an ally's rulers cannot be acted on while the alliance holds.
