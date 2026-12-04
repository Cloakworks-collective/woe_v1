# Support a striker

Helps a clanmate who holds a revenge, so that their blow lands on a weakened target. The bot scouts now and softens at the agreed tick: spies first, a bombardment only when no spy mission can go. Help that costs no regulars comes first.

## When
- When `clan.asks` holds a `support` request from a clanmate that the bot has not taken up, or a `support` order named it (follow orders books the appointment).
- At the appointment itself, a tick before the holder strikes.
- Less urgently: a ruler past the bot's grudge help mark (15 attacks friendly, 10 neutral, 7 angry), if it has a Shadow Guild and at least 3 spies. Once a day per ruler.

## How
1. Take up the request: `clanAskAnswer {askId}`. Note its `atTick`; the holder strikes at `atTick` + 1.
2. Now, scout and share, unless the target was scouted in the last 6 hours: up to 25 scouts, `map_defences` first, then `clanShareReport {reportId, with: "clan"}`.
3. At `atTick`, soften with spies at triple the minimum turns, so none is caught, 3 to 40 of them: `sabotage_walls`, then `sabotage_battlements`, then `assassinate_scouts`.
4. Only if no spy mission could go, bombard: `attack {targetId, mode: "bombard"}`. It needs crewed trebuchets, 10 action turns and fewer than 4 revenges open against the bot.
5. For a grudge target: `sabotage_walls` only, at triple turns.
6. This playbook never raids or storms the target. Fighting the screen is not its work.

## What goes wrong
- A bombardment hands the target a revenge on the helper. So does a spy who is caught, which triple turns prevents.
- Nothing is sent at someone shielded, away, allied or under truce.
- Help that lands hours early is undone: the target mends, re-hires and retrains scouts.
- If the holder misses the tick, the softening was given for nothing.
