# Rebuild after a loss

After being sacked, the bot repairs, then retrains to the garrison line, in that order. Each step makes the next possible, and a second attack usually follows the first.

## When
- At the first login after a battle at home that the attacker won and the garrison did not yield. A surrender is not a sacking.
- If the attacker can strike again within hours, read the guides on bracing and on answering a bombardment too.
- It is a mistake to retrain before the Muster Halls are mended. Training is refused without bunks.

## How
1. Mend the wall: `repairWalls`.
2. Then every damaged building: `repairBuilding {id}`. Stores, Hearthsteads and Muster Halls matter most.
3. Retrain to the garrison line, 23% of civilians, as light footmen: `trainTroops {type: "footman", tier: "light", count}`. New regulars are recruits for 24 hours and carry no experience to lose.
4. That is all this playbook does. Beds come from the beds step, the screen from the sellsword screen, the tax from the tax dial. Each runs on its own.
5. If gold is the limit, ask the clan (see the guide on asking for help).
6. The attacker handed the bot a revenge. Decide whether to use it within 18 hours (see revenge triage).

## What goes wrong
- Every successful attack also drives off civilians: 1–3% for a raid, 3–6% for a castle attack, 4–8% for a revenge, 1–2% for a bombardment.
- Losses can drop the garrison under 20% of civilians, and more peasants leave at dawn.
- Sellswords left when the regulars who commanded them fell. The screen needs hiring back before the next blow.
- Resting is not part of rebuilding. A tired garrison yields without deaths to anything but a revenge.
