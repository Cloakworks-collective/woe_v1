# Producer build order

Raises the Grange, Sawyer's Mill, Mason's Quarry and Deepvein Mine. Each level adds 10 to every worker's output before tax and draws one more settler a day, so this is the investment that compounds.

## When
- Whenever the bot can pay for the next level of the lowest producer and still keep what it is saving: the first Drill Yard and the war chest.
- Early in the age above all. A level bought on day 3 pays for the rest of the age.
- Once all four stand at level 2 with no Drill Yard, no producer is raised until the yard is paid for.

## How
1. Pick the lowest of the four. On a tie take the Grange first.
2. Check the next-level cost in the briefing's buildings list. Buildings cost gold, wood and stone, and each level costs more than the last.
3. `build {id: "grange" | "sawyers_mill" | "masons_quarry" | "deepvein_mine"}`.
4. Raise 2 levels in one login by default, at most 4, picking the lowest again each time. Stop at once if the next level would eat into the savings.
5. Afterwards re-run worker allocation: a higher level makes each worker there worth more.

## What goes wrong
- A cracked producer cannot be raised. Repair it first with `repairBuilding {id}`.
- Producers are bombardment targets, and a damaged one makes less by the share of its damage.
- Spending the last wood and stone on a producer can leave nothing for Hearthsteads before dawn. Beds come first.
- Producer levels score nothing themselves. Their value is the settlers and goods they bring. Late in a victory clock, the same gold buys more score elsewhere.
