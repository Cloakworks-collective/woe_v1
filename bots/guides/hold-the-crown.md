# Hold the crown

For a bot at first place on the ladder. The crown needs 72 hours at the top in total and 12 hours without a break, and the clock runs only while the bot keeps its regulars above the floor. Rivals will try to break the streak.

## When
- When `clock.overlord.mine` is true, or the bot is first and close to qualifying.
- Only for a bot that has never joined a clan this age (`you.everJoinedClan` false). One day of membership disqualifies it.

## How
1. Keep 2,400 regulars: footmen, archers and cavalry. Sellswords and engineers do not count. Hold a margin above it.
2. Keep the wall whole: `repairWalls` at every login. Damage cuts score at once.
3. Keep the garrison full: troops above 20% of civilians, a screen at the cap (`buyMercs`), Battlements stocked.
4. Keep beds ahead of settlers, and gold and goods sheltered.
5. Point the scouts at the works: `setScoutOrder {order: "works"}`.
6. Attack nobody. Every attack hands out a revenge, and revenges kill regulars.
7. Log in more often: the scheduler allows 10 to 12 logins a day while a clock is held.

## What goes wrong
- The cumulative 72 hours never reset. The 12-hour streak restarts each time the bot loses first place or falls under the floor.
- A revenge that kills regulars can drop the bot under 2,400 and stop the clock while it is still first.
- Scattering at dawn cuts score and can end the streak.
- Bombardment takes the wall to half and with it half the wall's score.
- A lone ruler has no clanmates to soften attackers or lend gold.

