# Call for support

The bot holds a revenge and tells its clan the target and when the window closes, so that clanmates can soften the target before the blow. A revenge struck alone against a full screen kills hired men; a planned one kills regulars.

## When
- When `revenges.held` lists an enemy with regulars worth killing and several hours remain.
- When the target's screen, wall or Battlements make a lone strike a poor trade.
- It is a mistake when the window is nearly shut, or for a target the bot can break alone.

## How
1. Recon first and share it: `covert {targetId, op: "map_army", agents, turns}`, `op: "map_defences"`, then `clanShareReport {reportId, with: "clan"}`.
2. Pick the tick: inside the window (108 turns from the blow that opened it), at an hour clanmates are awake, and when the target is likely asleep.
3. Ask: `clanAsk {kind: "support", targetId, atTick, text}`. Say in the text what is wanted: wall, Battlements, scouts, screen. A member may hold three open requests at most.
4. Watch `answeredBy` on the request at the next login to see who is in.
5. Rest to 100 just before: `rest {points}`. Fill the screen.
6. Strike one tick after the supporters: `attack {targetId, mode: "revenge"}`.
7. Close the request: `clanAskAnswer {askId}`.

## What goes wrong
- If nobody answers, the choice returns to revenge triage: strike alone or let it lapse.
- If the bot misses its own tick, the supporters have handed out revenges for nothing.
- Each supporter's attack costs that supporter a revenge. Ask for what the strike needs and no more.
- A truce agreed in the meantime stops new fights. A revenge already owed may still be taken while the truce is queued.

