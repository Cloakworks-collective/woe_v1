# Raiding round

How a bot makes its living. It scouts a few victims near it on the ladder, raids them for goods, storms the castle when they yield, and re-hires its sellswords after every blow.

## When
- Every login until the day's attacks are made: friendly 5 to 6, neutral 6 to 10, angry 10 to 15. The first is the goal, the second is never passed. One login makes what is left of the ceiling divided by the logins left (4 a day).
- Never under the peace or its shield, under an order to stand down or shelter, while its side holds the victory clock, once the age has a winner, while starving, or at four open revenges. Then it waits: no `attack`, no `rest`.

## How
1. No Ranger's Lodge, or under 12 scouts before its first raid: `build {id: "rangers_lodge"}`, `trainScouts {count}`, up to 15 a login, calling men off the works if none are idle. No attack this login.
2. Go round its victims and rulers past its retaliation mark, then the best new candidate while it holds under 3 victims. A 4th only when nothing was hit this login and the goal is not met.
3. Each in turn: `survey_resources`, thriftily, inside the 50 scouting turns. Under 5,000 goods outside, skip (3 such looks drop a victim). Then `map_army`, unless its last raid paid. Without Lodge 5, go only if the ladder shows them outnumbered 1.5 to 1.
4. Raid when won at no more than 15% of its regulars, or they yield. Below 80 stamina, `rest` to 100 before a real fight.
5. `attack {targetId, mode: "raid"}`, then `buyMercs` back toward the cap.
6. If they yielded and it has ropes, ladders, towers or rams: `attack {targetId, mode: "siege"}` while they keep yielding and 5,000 gold or more is expected.
7. Each victim once before any twice; then back to those with 5,000 still outside.
8. Vault the loot. Raise the Lodge toward 5 at 3 times its price in hand.

## What goes wrong
- A victim that pays little twice running, or wins the field, is dropped until its revenge lapses.
