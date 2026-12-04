# Spy and scout corps

Trains spies and scouts toward their caps and raises the Ranger's Lodge and Shadow Guild, whose levels unlock one mission each. Scouts are also the realm's only watch, so this is defence as much as offence.

## When
- Not while the realm is starving or has under a day of food: gold goes to food first.
- When the Lodge or the Guild can be raised, or either arm is below 60% of its cap.
- Only from spare gold: after the gold reserve, the purse must hold 3 times the price of what is bought.

## How
1. Raise the lower of the two houses first: `build {id: "rangers_lodge"}` or `build {id: "shadow_guild"}`. On its own judgement the bot stops both at level 5. Levels past 5 are for a plan that needs a mission there.
2. Train only once the house stands: `trainScouts {count}` (3,000 gold each), `trainSpies {count}` (5,000 gold each). Aim at 60% of each arm's cap (the caps are 5% of population each, 10% together), at most 2 of each a login.
3. Hands: idle peasants, and men at the works. If nobody is idle, call workers back first: `recallWorkers {role, count}`, scholars first, then the largest crew. Never farmers, and never the men the garrison line needs.
4. Hire on top only in a clan war, or for a plan that needs it: `buyMercs {type: "scout" | "spy", tier: "light", count}`, at most 2 of each a login and 3 for every 7 of the bot's own. They cost six times as much.
5. Research: `setResearch {field: "pathfinding"}` cuts scouting turns; `tradecraft` adds 20% to each spy's work a level.

## What goes wrong
- Agents are civilians. They pay tax, eat and need no bunk, and each takes a peasant.
- Hired spies are sent first and take nine in ten of the caught. Without them the bot's own die.
