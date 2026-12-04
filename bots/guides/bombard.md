# Bombard

Trebuchets shell a realm from a distance: first the Tower Catapults, then the wall down to the breach, then the town. It takes no loot and costs no stamina. It prepares what follows, and it opens a revenge against the bomber like any attack.

## When
- Before a castle attack or a clanmate's revenge, to break the wall and the Tower Catapults.
- Before a raid, to crack the stores so goods spill outside.
- It is a mistake without an army standing guard, or when the revenge it costs is one too many.

## How
1. Needs: an Engine Yard at 9, trebuchets, 5 engineers a trebuchet, and at least 10 troops per engineer.
2. Scout: `map_defences`, `map_army`.
3. Set the list: `setBombardOrder {order: "counter_engine,wall,springalds,hoardings"}`. Each target is shot until wrecked, then fire moves on. The wall is shot only down to 50%, and everything left burns the town, so anything listed after the wall is never shot.
4. Set the aim: `setTownAim {aim: "stores" | "producers" | "random"}`.
5. Set the archers for a sally: `setArcherOrder {order: "stand" | "fallback"}`.
6. Fire: `attack {targetId, mode: "bombard"}`. 10 action turns. Repeat while turns and the plan allow.

## What goes wrong
- Tower Catapults shoot first, and the trebuchets answer only with what still stands. An even duel goes to the defender.
- The garrison may sally at the gun line if it is rested, screened and outweighs the guard by 1.5 to 1. That is the only way troops die here.
- Accuracy is low without Siegecraft: 30% at walls, 20% at buildings and the Battlements.
- A bombardment kills no regulars and adds nothing to a war tally.

