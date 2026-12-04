# Disrupt

Three missions that weaken a realm without touching its goods: unrest that cuts tax and production, doubt that halves research, and assassins who kill scouts to blind a watch before other missions go in.

## When
- `assassinate_scouts` first, when a strong watch stands between the bot's spies and a later mission.
- `incite_unrest` or `sow_doubt` against a rival whose victory clock is running, or a ruler the bot holds a grudge against.
- It is a mistake to spend a day of spy turns on doubt against a ruler who is not racing for anything.

## How
1. One command: `covert {targetId, op, agents, turns}`.
2. Missions and the Shadow Guild level each needs: `incite_unrest` (7), `sow_doubt` (8), `assassinate_scouts` (9).
3. Minimum turns: spies sent × 0.5 × mission level. That is 3.5, 4 and 4.5 turns a spy. Offer triple for nobody caught.
4. Effects. Unrest cuts the target's tax and production by 25% while it lasts. Doubt cuts research by 50%. At Guild 10 each spy adds one hour, and at most 24 hours can be outstanding.
5. Assassins: at Guild 10, one scout dies per 6 spies, at most half the target's scouts in one mission. Their own scouts die before hired ones.
6. Follow assassins at once with the mission they opened the way for. The target can retrain scouts at the next login.

## What goes wrong
- These are the dearest missions in turns. Twenty spies at triple turns on `assassinate_scouts` cost 270 turns, more than the pool of 200 holds. Send fewer.
- A watch ordered to guard the people doubles the spies needed for unrest and assassination.
- A caught spy names the bot and opens a revenge.

