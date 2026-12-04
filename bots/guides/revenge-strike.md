# Revenge strike

The one attack a defender cannot surrender to and cannot sally against. For 18 hours after a ruler attacks, bombards or is caught spying on the bot, the bot may answer once. This is how regulars are killed: every other attack can be yielded to.

## When
- When `revenges.held` lists the ruler and the window has not closed.
- When their regulars are exposed: a thin or dead screen, a damaged wall, wrecked Battlements, low stamina.
- Let it lapse when the bot would lose more regulars than it kills, or when taking it would leave too many revenges open against the bot.

## How
1. Recon just before: `covert {targetId, op: "map_army", agents, turns}` and `op: "map_defences"`.
2. Rest to full: `rest {points}`. The bot's own stamina sets the power it delivers.
3. Fill the screen (`buyMercs`) and bring wall gear (`buySiegeGear`): this is a full assault on the walls.
4. Set `setTrebuchetOrder {order}` from the recon.
5. Strike: `attack {targetId, mode: "revenge"}`. 10 action turns.
6. Afterwards mend, re-hire and brace: the strike is itself an attack.

## What goes wrong
- A revenge takes no loot. The field still pays salvage: ore for 70% of the dead regulars' gear, gold for 40% of the dead sellswords' price.
- The attacker hits 20% harder. The defender still has the wall, the Battlements and a screen.
- A revenge can be used once. It is re-armed only if that ruler strikes the bot again.
- It opens, or re-arms, that ruler's revenge on the bot.
- It is exempt from the 1.75 score refusal, so a far stronger ruler can be struck. Check the odds.
- Sellswords die first. A revenge against a full screen kills hired men and few regulars.

