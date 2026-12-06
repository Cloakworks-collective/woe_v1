# Clock mode

How the bot plays while its own victory clock, or its clan's, is running. It keeps the wall mended and the garrison full, stays above the floor, spends almost everything on score, and does nothing that lowers score or invites an attack.

## When
- While `clock.overlord.mine` or `clock.clan.mine` is true, and the age has no winner. It comes before almost everything else.
- The mode is read from the briefing at each login. When the clock stops, the bot returns to normal play. The scheduler gives it 10 to 12 logins a day meanwhile.

## How
In this order, at every login:
1. Mend the wall: `repairWalls`.
2. Fill the garrison: light footmen up to the garrison line (20% of civilians), then light sellswords to the cap in every arm, keeping 6 turns of tax income in the purse.
3. On the solo clock only: keep the people above 2,520 (the 2,400 floor plus 5%) by growth: beds ahead of settlers and a garrison that keeps them from scattering.
4. Buy score, best points per gold first (see the ranking push): up to 90% of the purse's worth and 20 purchases.
5. Shelter everything loose: `bank {amount}` and `bankRes {what, amount}`.

## What goes wrong
- Do not attack, spy or sell. Each would lower score or hand somebody a revenge, and a revenge kills regulars and drives off civilians.
- Do not rest by reflex. A tired garrison yields without deaths to everything but a revenge.
- Hold what already scores: no discharges, no selling Tower Catapults, no switching research in the middle of a level.
- The 12-hour streak restarts if first place is lost for a moment, or if the people fall under the floor.
- On the clan clock the 25,000 floor is shared. Clock mode does not train toward it; the clan crown does, but only before the clock starts.
