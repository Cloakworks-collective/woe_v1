# Downsize

Sends regulars home to the farm when food is running out, and dismisses sellswords when there are not bunks for them. It is a last resort, because regulars sent home take their gear and part of the army's experience with them.

## When
- When the realm is starving, or food is shrinking and would run out within 36 turns, after housekeeping has tried farmers and the market. Only if more farmers would help and someone can safely go home.
- When the army holds more men than bunks and some of them are sellswords.

## How
1. Bunks first. Build the halls the overflow needs: `build {id: "muster_hall", count}`. Whatever the purse cannot house, dismiss: `dismissMercs {type, tier, count}`, lightest rank first, archers before cavalry before footmen.
2. Food next. Send home as many regulars as farmers are needed to stop the granary shrinking: `dischargeTroops {type, tier, count}`. Footmen first, then cavalry, archers last, lightest rank first.
3. Recruits only. Veterans go home only when a thinking brain chooses it; they take half their share of the army's points.
4. Put the men sent home on the farm: `assignWorkers {role: "farmers", count}`.
5. Never below the lines: the guard at 23% of civilians, 20 regulars for every engineer, a free bed for each man.
6. A thinking brain may also name a number to dismiss or send home outright.

## What goes wrong
- A discharge that would drop the guard under 20% of civilians is refused, and names how many may go.
- Discharging regulars lowers the sellsword cap for that arm. The surplus leaves after the next battle.
- Fewer regulars means fewer engineers allowed and a wall that scores pro rata.
- A bot may never discharge so many that its engineers are left unguarded. The action layer refuses it.
- A soldier sent home eats like a peasant. It helps only if he goes to the farm.
