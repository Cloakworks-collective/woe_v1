# Raiding round

How a bot makes its living. Every bot raids; character only sets how often. The round scouts a few victims near the bot on the ladder, raids them for goods, storms the castle when they yield, and re-hires its sellswords after every blow.

## When
- Every login, until the day's attacks are made: friendly 5 to 6 a day, neutral 6 to 10, angry 10 to 15. The first number is the goal. The second is never passed.
- Never under the opening peace or the bot's own shield, under an order to stand down or shelter, or while its own side holds the victory clock.
- Never with four revenges open. It waits: no `attack`, no `rest`.

## How
1. No Ranger's Lodge or scouts: `build {id: "rangers_lodge"}`, `trainScouts {count}`. No attack this login.
2. Go round the victims already held: three by choice, never more than four.
3. For a new victim, look 1 to 20 ranks below. Skip anyone struck in the last 20 turns, or with an army label two bands above the bot's. With nobody below, look 1 to 5 above.
4. Scout: `survey_resources`, then `map_army`. At most 50 spy turns a day.
5. Below 80 stamina, `rest` to 100 before a real fight.
6. `attack {targetId, mode: "raid"}`, then `buyMercs` back to the cap.
7. If they yielded and the bot has ropes, ladders, towers or rams: `attack {targetId, mode: "siege"}` for the gold, while turns and ceiling allow.
8. Vault the loot.

## What goes wrong
- A victim that pays little twice running, or wins the field, is dropped until its revenge lapses.
- One login makes a quarter of the day's attacks.
- In a clan war, two revenges held by enemy members is the most.
