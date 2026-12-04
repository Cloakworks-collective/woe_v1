# Ranking push

Buys score at the lowest cost per point. Only some things score, and some purchases lower score, so the bot works out points per gold before it spends.

## When
- When the bot or its clan is near first place, or holding it.
- While a victory clock runs.
- It is a mistake early in the age, when the same gold in producers buys far more score a week later.

## How
1. Know what scores:
   - Civilians: 20 each.
   - Regular troops: their combat power. Hired troops: half.
   - The bot's own spies and scouts: 60 each. Hired: 30.
   - Engineers: 30 each. Hired: 25.
   - Tower Catapults and Springalds: 1,000 each, only when engineers man them.
   - Hoardings: 200 each, up to 10 per wall level.
   - The wall: 100 × level² × integrity, in full only with 200 regulars per level.
   - Ranked research: 1,000 a level.
2. Read the score per cost in the briefing and take the cheapest first.
3. Usual order: beds for settlers (`build {id: "hearthstead"}`), `repairWalls`, troops to man the wall (`trainTroops`), the next ranked research level, manned wall engines (`buySiegeCounter`, `trainEngineers`), then the wall itself.

## What goes wrong
- A civilian scores 20 and a light footman about 13. Training light troops past what the wall and the floors need lowers score.
- These score nothing: the siege train, unmanned wall engines, Fork Poles, all ammunition, gold, goods, every building but the wall, and the covert and trade research fields.
- Wall score falls with damage and with a thin garrison.
- Peasants scatter at dawn if troops fall under 20% of civilians.
- A high score draws bombardment and spies. Buy the defence with the rank.

