# Castle attack for gold

A full assault on the walls, for the gold a ruler holds outside the Counting House. It is the only attack that takes gold, and it needs the gear to get over the wall or through it.

## When
- Under the same stand-downs and the same share of the day as a raid, and from the same rulers: victims, rulers past the retaliation mark, and the best new candidates. Skip anyone it holds a revenge on.
- A wall is never stormed blind: both a `map_army` and a `survey_gold` report newer than 6 hours, with 20,000 gold or more within reach.
- After a raid the victim yielded to, the raiding round follows with castle attacks itself.

## How
1. Scout: `survey_gold`, `map_army`, and `map_defences` so the engines can be aimed.
2. Judge it as a raid: a surrender is welcome, except from a war enemy who holds no revenge on the bot; a real fight must be won at no more than 15% of the bot's regulars.
3. With trebuchets and a defences report, set the orders from it (see besieger standing orders): the Battlements it holds first, then the wall, `setTownAim {aim: "stores"}`, and `setArcherOrder {order: "fallback"}` only if they sally and outnumber the bot's guard.
4. For a real fight, `rest {points}` to 100 if stamina is under 80.
5. Strike: `attack {targetId, mode: "siege"}`. 10 action turns.
6. Re-hire the screen: `buyMercs` toward the cap, with up to half the bot's gold.

## What goes wrong
- Ropes carry 10 troops over the wall, ladders 30, siege towers 100. Rams break it and need 6 troops each. Troops with no tackle climb bare stone.
- The wall makes the garrison 50% harder to kill, less the share of the host that got over.
- Tower Catapults shoot first. Fire Pots burn towers and rams; Fork Poles and Rocks answer ladders and ropes.
- The garrison may sally if rested, screened and outweighing the bot's foot and horse by 1.5 to 1.
