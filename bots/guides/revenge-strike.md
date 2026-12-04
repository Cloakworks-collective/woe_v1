# Revenge strike

The one attack a defender cannot surrender to and cannot sally against. For 18 hours after a ruler attacks, bombards or is caught spying on the bot, the bot may answer once. This is how regulars are killed.

## When
- When `revenges.held` lists the ruler, the window is open, action turns are in hand and no strike is already planned on them.
- On its own judgement, when revenge triage has said take it. At the time a clan operation set, it strikes whatever the odds: the clan timed its softening to this blow.
- Not when the revenge limits forbid it. The day's ceiling does not stop a revenge, though it is counted.

## How
1. Have a fresh `map_army` and `map_defences` (triage scouts them).
2. Judge it. It must win the field, and kill at least 2 regulars and at least 2 for every 1 it loses. With no count of their army, go only if the bot's regulars are 2 times the most their ladder label can mean. A grudge past the retaliation mark needs only a win.
3. Aim the engines from the report: `setTrebuchetOrder {order}`, Battlements they hold first, then the wall.
4. `rest {points}` to 100 if stamina is under 80. The bot's own stamina sets the power it delivers.
5. Strike: `attack {targetId, mode: "revenge"}`. 10 action turns.
6. Close the appointment and answer the clan's request: `clanAskAnswer {askId}`.

## What goes wrong
- A revenge takes no loot. The field still pays salvage.
- The attacker hits 20% harder. The defender still has the wall, the Battlements and a screen.
- Sellswords die first. A revenge against a full screen kills hired men and few regulars.
- It opens, or re-arms, that ruler's revenge on the bot.
- It is exempt from the 1.75 score refusal, so a far stronger ruler can be struck. Check the odds.
