# Ranking push

Buys score at the lowest cost per point. Only some things score, and some purchases lower score, so the bot prices every purchase in points per gold before it spends.

## When
- Not while the bot's own side holds a victory clock: clock mode buys score then. Not once the age has a winner.
- Only when something that raises score is affordable within the bot's means.
- On the rules alone, only when the bot is in the top quarter of the ladder or anyone at all holds a victory clock. With an LLM it may be chosen at other times too.

## How
1. List every purchase that raises score: a building level, mending the wall, regulars of each arm and tier (with the Muster Halls they need), sellswords, spies, scouts, engineers, a wall engine, or the next level of a ranked research field. Try each in batches of 20, or 1 when 20 will not go.
2. Drop any that lowers score, and any that would leave the realm eating more food than it grows.
3. Price each: gold, plus 5 gold for each unit of goods, plus 2 gold for each research point still to earn. Rank by points gained per gold.
4. Buy the best first, while it is within means: at least 6 turns of tax income stay in the purse, and nothing the war chest has claimed is spent.
5. Stop after 6 purchases or 15% of the purse's worth. An LLM may set the share and up to 20 purchases.
6. Research is bought by pointing the scholars (`setResearch {field}`). Never switch fields in the middle of a level.

## What goes wrong
- Civilians score 20 each; regulars their combat power, hired at half; own spies and scouts 60; engineers 30; manned Tower Catapults and Springalds 1,000; ranked research 1,000 a level; Fork Poles and Battlements stores a point per 100 gold of cost; the wall 800 × level² × integrity, in full only with 200 regulars per level.
- A civilian scores 20 and a light footman about 13, so light troops can lower score.
- The siege train, unmanned engines, gold and goods score nothing.
