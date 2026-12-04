# The full campaign

Three attacks in sequence against one rich target: bombard the stores open, raid what spills, storm the castle for the treasury. Each takes something the others cannot.

## When
- To begin one: nothing stands raiding down, this login has an attack left, the bot can crew trebuchets, and, on its own judgement, no revenge at all stands open against it. The first blow opens their revenge and the limits would stop the later ones.
- The target: the first on the shortlist it holds no revenge on, with fresh `map_army` and `map_defences` reports, where the gun line is safe (as for a bombardment).
- A campaign under way is carried on at the next login, and dropped after a day.
- Never under the bot's shield or an order to stand down.

## How
1. Stage 1, bombard once with the town aim on the stores: `setTownAim {aim: "stores"}`, then `attack {targetId, mode: "bombard"}`. Call it off if the gun line is not safe.
2. Stage 2, raid what spilled: `attack {targetId, mode: "raid"}`, judged as any raid (won at no more than 15% of the bot's regulars, or a surrender). Call the campaign off if the judgement says no.
3. Stage 3, storm: `attack {targetId, mode: "siege"}`, judged the same way, with the engines aimed first.
4. Before a fought stage, `rest {points}` to 100 if stamina is under 80.
5. Run the stages in one sitting while action turns allow: 10 each. Whatever is left waits for the next login.

## What goes wrong
- Each blow re-arms the target's revenge, even one already used. The 18 hours run from the last blow.
- The target can mend and vault between the bot's logins.
- The raid and the assault tire the army. The last stage may be fought at reduced power.
- Past the breach the fire leans toward the stores only with a chance equal to the accuracy against buildings, 20% rising to 50% with Siegecraft.
