# Theft and arson

Spies burn a target's stores, or carry off goods, gold or a level of research. The same patience rule applies as for sabotage: triple the minimum turns and nobody is caught.

## When
- Against, in this order: a ruler whose grudge has passed the retaliation mark, an enemy member in a clan war, or a victim the bot lives off.
- Not the same mission on the same ruler twice within 6 hours.
- Never against clanmates, allies, a ruler sworn to the same banner, or anyone under truce.

## How
1. One command: `covert {targetId, op, agents, turns}`.
2. Pick the first that is worth it, reading a report up to a day old (no report counts as worth trying):
   - `steal_gold` (Guild 3), unless a survey shows no gold within reach.
   - `steal_resources` (Guild 2), unless a survey shows no goods outside.
   - `torch_stores` (Guild 1), never against a victim: the next raid carries those goods home.
3. `steal_research` (Guild 10) only by deliberate choice: each spy has a 5% chance of one level at Guild 10.
4. Offer triple the minimum turns: spies sent × 0.5 × mission level, times 3. Send as many spies as the turns allow, keeping 20 spy turns back.
5. Bank and vault what comes home.

## What goes wrong
- What lies outside the stores and the vault goes first. The inside is touched only once the outside is empty.
- What one spy does rises steeply with the Guild. Tradecraft adds 20% a level.
- A watch set to guard the stores doubles the spies needed. A watch set to hunt doubles those caught.
- A caught spy opens a revenge on the bot, exactly as an attack would.
