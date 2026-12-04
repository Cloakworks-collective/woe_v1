# Clock mode

How the bot plays while its own victory clock, or its clan's, is running. It logs in more often, spends by score, keeps the wall mended and the garrison full, and avoids anything that lowers score or invites an attack.

## When
- While `clock.overlord.mine` or `clock.clan.mine` is true.
- The mode is read from the briefing at each login. When the clock stops, the bot returns to normal play.

## How
1. Log in 10 to 12 times a day, with shorter gaps and a shorter night.
2. At each login check, in order: food, `repairWalls`, the regulars floor (2,400 alone, the bot's share of 25,000 in a clan), the garrison line, the screen at its cap, beds, banking.
3. Spend by score. Work out what each purchase adds to rank before buying it, and take the cheapest (see the ranking push).
4. Hold what already scores: no discharges, no selling Tower Catapults, no switching research in the middle of a level.
5. Do not attack. Every attack hands out a revenge, and a revenge kills regulars and drives off 4–8% of civilians.
6. Do not rest by reflex. A tired garrison yields without deaths to everything but a revenge.
7. Guard the works: `setScoutOrder {order: "works"}`, Battlements stocked. In a clan, deposit for Wonder repairs and answer orders at once.

## What goes wrong
- The 12-hour streak restarts if first place is lost for a moment, or if regulars fall under the floor.
- Gold saved scores nothing. A chest held through the clock is rank not bought.
- Scattering at dawn and wall damage are the two fastest ways to lose score.
- A lost clan war freezes the clan's clocks for 48 hours.

