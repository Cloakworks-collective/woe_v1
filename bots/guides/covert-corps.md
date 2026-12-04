# Spy and scout corps

Trains spies and scouts toward their caps, hires more on top, and raises the Shadow Guild and Ranger's Lodge, whose levels unlock one mission each. Scouts are also the realm's only watch, so this is defence as much as offence.

## When
- Scouts early: every realm needs a watch and needs to read its targets.
- Spies when a plan calls for them: sabotage before strikes, retaliation on a grudge.
- It is a mistake to build a spy service before the economy can carry it. Agents are bought with gold alone and the buildings are dear.

## How
1. Buildings: `build {id: "rangers_lodge"}` and `build {id: "shadow_guild"}`, levels 1 to 10. Level N unlocks the Nth mission. The Lodge also strengthens the watch and cuts the scouts the bot needs; the Guild sets what one spy does.
2. Train: `trainScouts {count}` (3,000 gold each), `trainSpies {count}` (5,000 gold each). Each is capped at 5% of population, 10% together.
3. Hire on top: `buyMercs {type: "scout" | "spy", tier: "light", count}`, at 3 for every 7 of the bot's own. A hired scout costs 18,000 gold, a hired spy 30,000.
4. Research: `setResearch {field: "pathfinding"}` cuts scouting turns and hardens the watch; `tradecraft` adds 20% to each spy's work a level and halves the caught at level 5.
5. Set the watch: `setScoutOrder {order}`.

## What goes wrong
- Agents are civilians. They pay tax, eat and need no bunk, and each takes a peasant.
- The bot's own agents score 60 each and hired ones 30. Tradecraft and Pathfinding score nothing.
- Hired spies are sent first and take nine in ten of the caught. Without them the bot's own die.
