# Disrupt

Three missions that weaken a realm without touching its goods: unrest that cuts tax and production, doubt that halves research, and assassins who kill scouts to blind a watch before other missions go in.

## When
- Against, in this order: the target of a planned strike, a ruler the bot holds a revenge on, a grudge past the retaliation mark, a ruler it helps a clanmate's revenge against, or an enemy member in a clan war. Never against a mere victim or candidate.
- It comes before sabotage: blind the watch first.
- Not the same mission on the same ruler twice within 6 hours.

## How
1. One command: `covert {targetId, op, agents, turns}`.
2. Pick the first that fits:
   - `assassinate_scouts` (Guild 9), when a report up to a day old counts 50 scouts or more on their watch.
   - `incite_unrest` (Guild 7), only against a grudge or a war enemy.
   - `sow_doubt` (Guild 8), only against a grudge or a war enemy.
3. Offer triple the minimum turns: spies sent × 0.5 × mission level, times 3. That is 10.5, 12 and 13.5 turns a spy. Send as many spies as that allows, keeping 20 spy turns back.
4. Effects. Unrest cuts tax and production by 25% while it lasts. Doubt cuts research by 50%. At Guild 10 each spy adds one hour, at most 24 outstanding. Assassins kill one scout per 6 spies at Guild 10, at most half the watch.
5. Follow assassins at once with the mission they opened the way for. The target can retrain scouts at its next login.

## What goes wrong
- These are the dearest missions in turns. Twenty spies on `assassinate_scouts` at triple turns cost 270, more than the pool of 200 holds. Send fewer.
- A watch ordered to guard the people doubles the spies needed for unrest and assassination.
- A caught spy names the bot and opens a revenge.
