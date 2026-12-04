# The full campaign

Three attacks in sequence against one rich target: bombard the stores open, raid what spills, storm the castle for the treasury. Each takes something the others cannot, and together they strip a realm that banks well.

## When
- In peacetime, against a wealthy ruler whose stores and Counting House hold most of the wealth.
- When the bot has trebuchets, crews, a rested army and gear for the wall.
- It is a mistake in a clan war where the bot must limit the revenges open against it, or against a ruler with strong friends.

## How
1. Recon: `survey_resources`, `survey_gold`, `map_defences`, `map_army`.
2. Orders: `setBombardOrder {order: "counter_engine,wall,springalds,hoardings"}`, `setTownAim {aim: "stores"}`, `setTrebuchetOrder {order}`.
3. Bombard until the wall is at the breach and the stores are cracked: `attack {targetId, mode: "bombard"}`. A cracked store shelters less and its goods spill outside.
4. Re-scout with `survey_resources` to confirm the spill.
5. Raid: `attack {targetId, mode: "raid"}`. It takes goods outside the stores.
6. Storm: `attack {targetId, mode: "siege"}`. It takes gold outside the Counting House, which the bombardment may have cracked as well.
7. Bank and vault after each step. Mend engines between steps.

## What goes wrong
- Each blow re-arms the target's revenge, even one already used. The 18 hours run from the last blow.
- The target can mend and vault between the bot's logins. Run the steps in one sitting where action turns allow: each costs 10.
- The raid and the assault tire the army. The last step may be fought at reduced power.
- Past the breach the fire leans toward stores only with a chance equal to the accuracy against buildings, 20% rising to 50% with Siegecraft.

