# Clan crown

Works toward the clan's gates for victory: 25,000 regulars across its members and a level 3 Wonder at 70% health or better. The clan must then hold first place among clans for 72 hours in total and 12 without a break.

## When
- In any clan, until both gates are open (`clan.regulars` at 25,000 or more and `clock.clan.wonderReady` true).
- Not while the bot's own clan holds the clock: clock mode takes over then. Not once the age has a winner.
- Only if there is work for this bot: it is short of its share of the floor and has idle peasants, Storage lacks something for the Wonder, or (bot clan leadership only) the Wonder is cracked.

## How
1. The Wonder: deposit what Clan Storage lacks for the Wonder's next level, or, while that level is locked, for the next Storage level. Gold, wood, stone and ore, each within the bot's daily deposit cap of 25% and the room in Storage: `clanDeposit {what, amount}`, loosened from the vault first.
2. A cracked Wonder pauses the clock. In a bot clan's leadership, mend it: `clanRepair {which: "wonder"}`. A bot never acts as a human clan's leadership.
3. The regulars: while the clan is under 25,000, train toward an even share of 25,000 plus 5%, divided by the members (about 1,640 each in a clan of 16). At most 50 a login, in whichever arm and tier buys score cheapest, never more than the farms can feed: `trainTroops {type, tier, count}`.

## What goes wrong
- Levels 1, 2 and 3 of the Wonder need Storage at 4, 7 and 10, and cost 1M, 2.5M and 5M gold, with half that in each of wood, stone and ore.
- Below 25,000 regulars the clan's clocks freeze. One member losing an army to revenges can do it.
- A Wonder under 70% health pauses the clock. It does not reset it.
- Sellswords and engineers never count toward the floor.
