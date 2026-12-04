# Theft and arson

Spies burn a target's stores, or carry off goods, gold or a level of research. The same patience rule applies as for sabotage: triple the minimum turns and nobody is caught.

## When
- Against the bot's own victims: steal their gold or goods whenever it has a Shadow Guild and spy turns to spare.
- Against a ruler the bot holds a grudge against, as the first form of retaliation.
- To weaken an enemy's war chest before a clan strike.
- Never burn a victim's stores: the next raid carries them home.

## How
1. One command: `covert {targetId, op, agents, turns}`.
2. Missions and the Shadow Guild level each needs: `torch_stores` (1), `steal_resources` (2), `steal_gold` (3), `steal_research` (10).
3. Minimum turns: spies sent × 0.5 × mission level. Offer three times that for nobody caught.
4. What one spy does rises steeply with the Guild. At Guild 10 a spy burns 7,500 goods, carries 4,500 goods or 15,000 gold. Tradecraft adds 20% a level.
5. Scout first: `survey_resources` or `survey_gold`.
6. Keep 20 spy turns back. Bank and vault what comes home.

## What goes wrong
- What lies outside the stores and the vault goes first. The inside is touched only once the outside is empty.
- `steal_research` gives each spy a 5% chance (at Guild 10) of one level, one a mission at most. Stolen levels may be at most 10% of the levels the bot holds.
- A watch set to guard the stores doubles the spies needed. A watch set to hunt doubles those caught.
- A caught spy opens a revenge on the bot, exactly as an attack would.
- Theft is barred against clanmates and allies, and a bot does not spy on anyone under truce.

