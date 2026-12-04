# Bombard

Trebuchets shell a realm from a distance: first the Tower Catapults, then the wall down to the breach, then the town. It takes no loot and costs no stamina. It opens a revenge against the bomber like any attack.

## When
- Only with trebuchets the bot can crew, action turns in hand, no shield, and no order to stand down.
- On the bot's own judgement, only against an enemy member in a clan war, or a ruler whose grudge has passed the retaliation mark, taken from the shortlist.
- Only when the gun line is safe: a fresh `map_army` shows their stamina under 70, or `map_orders` shows they do not sally, or the bot's regulars are 1.5 times their regulars and sellswords together.
- Never when the revenge limits forbid an attack on that ruler.

## How
1. Needs: an Engine Yard at 9, trebuchets, 5 engineers a trebuchet, and 10 troops per engineer.
2. Scout: `map_army`, `map_defences`, `map_orders`.
3. Set the list from the report: `setBombardOrder {order}`. Tower Catapults first if they have any, then the wall, then the other Battlements they hold, then what they lack. Everything after the wall is never shot: once the wall is at 50% the fire burns the town.
4. Set the aim: `setTownAim {aim: "stores"}`, unless a plan wants `"producers"` or `"random"`.
5. Archers: `setArcherOrder {order: "fallback"}` only if they sally and outnumber the guard; otherwise `"stand"`.
6. Fire: `attack {targetId, mode: "bombard"}`. 10 action turns.

## What goes wrong
- Tower Catapults shoot first, and the trebuchets answer only with what still stands. An even duel goes to the defender.
- A sally at the gun line is the only way troops die here.
- Accuracy is low without Siegecraft: 30% at walls, 20% at buildings and the Battlements.
- A bombardment kills no regulars and adds nothing to a war tally.
