# Support a striker

Helps a clanmate who holds a revenge, so that their blow lands on a weakened target. The bot scouts, sabotages or bombards before the strike. Help that costs no regulars comes first.

## When
- When `clan.asks` holds a `support` request, an order of kind `support` names the bot, or `clan.revengeBoard` shows a clanmate holding a revenge worth pressing.
- When a ruler outside the clan holds a revenge on someone the bot has a grudge against past its first mark.
- Bombard or attack only if the bot can afford the revenge that costs it.

## How
1. Accept and note the tick: `clanOrderAnswer {orderId, answer: "accepted"}` or `clanAskAnswer {askId}`.
2. Scout and share, at no risk: `covert {targetId, op: "map_army", agents, turns}`, `op: "map_defences"`, then `clanShareReport {reportId, with: "clan"}`.
3. Spies with triple turns, so none is caught: `sabotage_walls`, `sabotage_battlements`, and `assassinate_scouts` to blind the watch first.
4. At the agreed tick, if affordable, bombard: `setBombardOrder {order: "counter_engine,wall,springalds,hoardings"}`, then `attack {targetId, mode: "bombard"}`.
5. A raid or castle attack at that tick kills the target's sellsword screen only if the target stands and fights. Check stamina in the report first.
6. The holder strikes one tick later. Mark the order done, then brace.

## What goes wrong
- A bombardment or any attack hands the target a revenge on the helper. So does a spy who is caught.
- A tired target yields to the helper's raid: no screen dies, and a revenge is given away for nothing.
- Fighting the screen puts the bot's own regulars in the line. That choice is a judgement, never a duty.
- Help that lands hours early is undone: the target mends, re-hires and retrains scouts.

