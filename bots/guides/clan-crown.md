# Clan crown

Works toward the clan's victory: first place among clans for 72 hours in total and 12 without a break, behind two gates. The clan needs 25,000 regulars across its members and a level 3 Wonder at 70% health or better.

## When
- When the bot's clan is first or within reach, or `clock.clan.mine` is true.
- From mid-age for any clan that means to win: the Wonder needs Storage 10 and takes weeks of deposits.

## How
1. Regulars: read `clan.regulars` against 25,000. Train toward the bot's share: `trainTroops {type, tier, count}`, with Muster Halls to hold them. In a full clan of 16 that is about 1,560 each.
2. The Wonder: deposit toward it as ordered (`clanDeposit {what, amount}`). Levels 1, 2 and 3 need Storage at 4, 7 and 10 and cost 1M, 2.5M and 5M gold, with half that in each of wood, stone and ore.
3. Clan score is the sum of members' scores plus work points: Storage 500, Beacon 750, Hall 2,000 and Wonder 10,000 per level, each times its integrity. Raise the bot's own score (see the ranking push).
4. Keep `clock.clan.wonderReady` true. If the Wonder is damaged, press for `clanRepair {which: "wonder"}`.
5. Protect the bot's regulars: screen, wall, no careless attacks.

## What goes wrong
- Below 25,000 regulars the clan's clocks freeze. One member losing an army to revenges can do it.
- A Wonder under 70% health pauses the clock. It does not reset it.
- A lost war freezes the clocks for 48 hours.
- Sellswords and engineers never count toward the floor.
- A member on vacation still counts, but cannot deposit or defend the works.

