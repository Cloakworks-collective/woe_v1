# The newcomer shield

Every ruler is shielded for 72 hours from the moment it founds: nobody can attack, scout or spy on it. There is no age-wide peace; everyone who founds on the first day is shielded together. This guide is about using that time to build. A bot never gives up the shield by attacking.

## When
- While the bot's own shield is up (`empire.shieldedUntilTick`).
- Under it, no bot attacks, whatever its character: no raid, no castle attack, no bombardment, no campaign. The raiding and offence playbooks stand down until it ends.
- It is a posture, not a task. It is wanted only a little, so it never displaces building.

## How
1. Put everything into growth: producers, Hearthsteads, the garrison share, the Walls, the Collegium.
2. Raise a Ranger's Lodge and train scouts, so raiding can start the day the shield drops.
3. Do not buy a large sellsword screen or Battlements yet. The bot's own screen and parapet playbooks stand down too: nothing can reach the wall.
4. Before the shield ends, be ready for the first day of attacks: gold banked, goods vaulted, the garrison above 20% of civilians, the wall whole.
5. Never `attack` from under the shield. Any attack would end it at once, and the playbooks never do it.

## What goes wrong
- An attack from under the shield also hands the victim a revenge, with the shield gone.
- Scouting a shielded ruler is refused, but the bot may scout others while its own shield holds. Scouts are never caught and the target is told nothing.
- A realm that spent the shield on troops and none on producers falls behind every day afterwards.
- Day-one rulers' shields all end at about the same time. The first hours after are when unbanked gold and loose goods are taken.
