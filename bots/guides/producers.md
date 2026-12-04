# Producer build order

Raises the Grange, Sawyer's Mill, Mason's Quarry and Deepvein Mine. Each level adds 10 to every worker's output before tax and draws one more settler a day, so this is the investment that compounds.

## When
- Whenever the bot can pay for the next level and nothing more urgent (food, beds, the garrison line, a repair) is waiting.
- Early in the age above all. A level bought on day 3 pays for the rest of the age.
- It is a mistake to raise a producer nobody works at, or to push one to a high level while the others sit at 1.

## How
1. Pick the lowest of the four. On a tie take the Grange first.
2. Check the next-level cost in the briefing's buildings list. Buildings cost gold, wood and stone, and each level costs more than the last.
3. `build {id: "grange" | "sawyers_mill" | "masons_quarry" | "deepvein_mine"}`.
4. Raise up to two in one login if the purse allows, then stop and re-check food and beds.
5. Afterwards re-run worker allocation: a higher level makes each worker there worth more.

## What goes wrong
- A cracked producer cannot be raised. Repair it first with `repairBuilding {id}`.
- Producers are bombardment targets, and a damaged one makes less by the share of its damage.
- Spending the last wood and stone on a producer can leave nothing for Hearthsteads before dawn. Beds come first.
- Producer levels score nothing themselves. Their value is the settlers and goods they bring. Late in a victory clock, the same gold buys more score elsewhere.

