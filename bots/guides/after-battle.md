# After the battle

What the bot does once its own attack has resolved: read the report, mend the engines, re-hire the screen, bank the loot, and record the outcome against what it expected. The victim now holds a revenge, so the hour after a battle is when the bot is most exposed.

## When
- Straight after every attack, in the same login.
- At the next login after a battle fought at home.

## How
1. Read the report: `/api/battle/<id>`, with the id from the attack's reply. Note regulars lost and killed, sellswords lost, engine damage, loot, and whether the garrison yielded.
2. Bank: `bank {amount}` for gold, `bankRes {what, amount}` for goods and salvage.
3. Mend: `repairSiege {type}` for each damaged engine type. A third of the build cost, scaled by damage. A type below 20% health is lost.
4. Re-hire before the next blow: `buyMercs {type, tier, count}` back to the cap. Sellswords above 3 for every 7 surviving regulars have left.
5. Check the garrison line and retrain if troops fell under 20% of civilians.
6. Decide stamina by the stamina posture guide. With four revenges open `rest` is refused; a tired garrison yields without loss to all but a revenge.
7. Record the outcome beside what was expected. A victim that paid little twice, or won the field, is dropped.
8. Share anything the clan can use, and brace for the revenge.

## What goes wrong
- Loot left outside is taken back by the first counter-raid.
- An unmended train fires weaker next time, and attrition compounds.
- Lost regulars lower the sellsword cap, the engineer cap and the wall's manning together.
- The window against the bot runs 18 hours from this blow. A second attack on the same ruler re-arms it.

