# Rebuild after a loss

After being sacked, the bot repairs, re-houses, retrains and re-hires, in that order. The order matters because each step makes the next one possible, and a second attack usually follows the first.

## When
- At the first login after a lost battle at home, or after a bombardment.
- If the attacker can strike again within hours, shelter and screen first and read the guides on bracing and on answering a bombardment.
- It is a mistake to retrain before the Muster Halls are mended. Training is refused without bunks.

## How
1. Bank and vault whatever is left: `bank {amount}`, `bankRes {what, amount}`.
2. Repair: `repairWalls`, then `repairBuilding {id}` for stores, Hearthsteads and Muster Halls, then producers.
3. Re-house: `build {id: "hearthstead", count}` so the next dawn's settlers have beds.
4. Retrain to the garrison line: `trainTroops {type, tier, count}`. New regulars are recruits for 24 hours and carry no experience to lose.
5. Re-hire the screen: `buyMercs {type, tier, count}`. Sellswords left when the regulars who commanded them fell.
6. Lower the tax for a day or two to speed the goods back: `setTax {rate: 0.3}`.
7. If gold is the limit, ask the clan (see the guide on asking for help).
8. The attacker handed the bot a revenge. Decide whether to use it within 18 hours (see revenge triage).

## What goes wrong
- Every successful attack also drives off civilians: 1–3% for a raid, 3–6% for a castle attack, 4–8% for a revenge, 1–2% for a bombardment.
- Losses can drop the garrison under 20% of civilians, and more peasants leave at dawn.
- Resting is not part of rebuilding. A tired garrison yields without deaths to anything but a revenge.

