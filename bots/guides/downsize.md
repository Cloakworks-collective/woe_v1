# Downsize

Discharges troops or dismisses sellswords when the realm cannot house or feed them, or needs the bunks for something better. It is a last resort, because regulars sent home take their gear and part of the army's experience with them.

## When
- When Muster Hall bunks are needed for a stronger tier, engineers or a screen, and no more halls can be built.
- When food cannot be fixed by farmers or the market.
- It is a mistake as a response to a food shortage alone. Sellswords eat nothing and a regular eats 0.1 a turn; the farm is nearly always the cheaper fix.

## How
1. Sellswords first. They cost no wage and no food, so dismissing them frees only bunks: `dismissMercs {type, tier, count}`. They can be hired back for gold.
2. Then surplus specialists: `dischargeEngineers {count}`, `dischargeSpies {count}`, `dischargeScouts {count}`.
3. Regulars last: `dischargeTroops {type, tier, count}`. Each needs a free Hearthstead bed. Gear is lost. The newest recruits go first and cost no experience.
4. Stop before veterans go home: they take half their share of the army's points.
5. Check the lines after each step: troops at 20% of civilians or more, 10 troops per engineer, and the victory floor if a clock is in play.

## What goes wrong
- A discharge that would drop the guard under 20% of civilians is refused, and names how many may go.
- Discharging regulars lowers the sellsword cap for that arm. The surplus leaves after the next battle.
- Fewer regulars means fewer engineers allowed and a wall that scores pro rata.
- A bot may never discharge so many that its engineers are left unguarded. The action layer refuses it.
