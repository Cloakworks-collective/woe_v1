# Hold the garrison line

Done at every login. Keeps troops above 20% of civilians. Below that share, peasants walk away at dawn, which costs score, tax and workers in one stroke.

## When
- At every login, once the realm holds 500 people or more. Smaller realms are exempt.
- Whenever the guard is under 23% of civilians: after a battle with losses (dead regulars also send away the sellswords they commanded), or after a large intake of settlers.
- The line is a floor. Do not sit exactly on it.

## How
1. Count the guard (regulars and sellswords both count) against civilians. The target is 23%, so one bad night does not drop the realm under 20%.
2. No Drill Yard: `build {id: "drill_yard"}`.
3. Train the whole shortfall as light footmen and nothing else: `trainTroops {type: "footman", tier: "light", count}`. A light footman costs 100 gold, 20 wood and 90 ore.
4. Bunks first if they are short, 10 to a Muster Hall: `build {id: "muster_hall", count}`.
5. If the purse cannot cover them all, train half as many, and halve again until it can.
6. Each peasant trained leaves the civilians and joins the guard, so the ratio moves from both sides.
7. This step hires no sellswords. The screen is its own playbook.

## What goes wrong
- Training needs idle peasants. With none idle the line is not met this login.
- Scattering is checked at dawn. An attack just before dawn can kill enough troops to trigger it.
- A civilian scores 20 and a light footman about 13. During a victory clock, hold the line and no more than the plan needs.
- Discharging troops is refused when it would drop the guard under the line.
