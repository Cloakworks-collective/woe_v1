# Hold the garrison line

Done at every login. Keeps troops above 20% of civilians. Below that share, peasants walk away at dawn, which costs score, tax and workers in one stroke.

## When
- At every login, once the realm holds 500 people or more. Smaller realms are exempt.
- After any battle with losses. Dead regulars also send away the sellswords they commanded.
- After a large intake of settlers, since civilians grow and the ratio falls.
- The line is a floor. Do not sit exactly on it.

## How
1. Count troops (regulars and sellswords both count) against civilians. Hold about 23%, so one bad night does not drop the realm under 20%.
2. Check for a free bunk. Each Muster Hall holds 10: `build {id: "muster_hall", count}`.
3. Train the shortfall: `trainTroops {type: "footman", tier: "light", count}`. This needs a Drill Yard (`build {id: "drill_yard"}`). A light footman costs 100 gold, 20 wood and 90 ore.
4. Each peasant trained leaves the civilians and joins the guard, so the ratio moves from both sides.
5. If there is gold and no peasants or ore to spare, `buyMercs {type, tier, count}` raises the guard too, up to 3 sellswords for every 7 regulars of that arm.

## What goes wrong
- Scattering is checked at dawn. An attack just before dawn can kill enough troops to trigger it.
- A civilian scores 20 and a light footman about 13. Training past the line lowers score slightly. During a victory clock, hold the line and no more than the plan needs.
- Troops need bunks and regulars need food. A garrison the realm cannot house or feed is not a fix.
- Discharging troops is refused when it would drop the guard under the line.

