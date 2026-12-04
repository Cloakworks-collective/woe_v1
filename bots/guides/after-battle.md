# After the battle

What the bot does once its own attack has resolved: record the outcome against what it expected, mend the engines, bank the loot and re-hire the screen. The victim now holds a revenge, so the hour after a battle is when the bot is most exposed.

## When
- When `battles` shows an attack the bot made that it has not yet reckoned up, whoever ordered it.
- Straight after the attack, in the same login, before the next blow.

## How
1. Read each new entry in `battles`: regulars killed and lost, whether they yielded, the gold taken. Set it beside the forecast and note it on that ruler's ledger row, where the next plan will read it.
2. Mend: `repairSiege {type}` for every engine type below full health. A type below 20% health is lost.
3. Carry the loot indoors: `bank {amount}` for gold, `bankRes {what, amount}` for each good.
4. Re-hire before the next blow: `buyMercs {type, tier: "light", count}` for each arm, back to the cap of 3 for every 7 surviving regulars, from gold above the reserve.
5. Rest only by deliberate decision: `rest {points}`. On its own judgement the bot does not rest here, since a tired garrison yields without loss to all but a revenge. At four revenges open `rest` is refused.

## What goes wrong
- Loot left outside is taken back by the first counter-raid.
- An unmended train fires weaker next time, and attrition compounds.
- Lost regulars lower the sellsword cap, the engineer cap and the wall's manning together.
- A victim that paid little twice running, or won the field, is dropped by itself until its revenge lapses.
- The window against the bot runs 18 hours from this blow. A second attack on the same ruler re-arms it.
