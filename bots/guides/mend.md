# Mend what is broken

Done at every login. Repairs the wall, cracked buildings and battered engines. Damage keeps costing until it is paid for: a cracked building cannot be raised, and a damaged wall draws fewer settlers and scores less.

## When
- At every login in peacetime, as a reflex.
- In wartime it is a judgement. If a bombardment landed since the last login and the besieger can come again, read the guide on answering a bombardment before paying for the wall.
- Mend an engine type before selling it. Only engines in full repair can be sold.

## How
1. The wall: `repairWalls`. It costs half the build cost of the damaged share.
2. Each damaged building: `repairBuilding {id}`. Same rule. Stores first (they shelter the loot), then Hearthsteads and Muster Halls, then producers, the Collegium and the Market Square.
3. Each damaged engine type, siege train or Battlements: `repairSiege {type}`. It costs a third of the build cost, scaled by the damage.

## What goes wrong
- A wall at 60% gives 60% of its score and its settlers. Bombardment never takes it below 50%.
- A cracked store shelters less, and the overflow can be raided. A cracked producer makes less. A cracked Collegium slows research.
- Shelled Muster Halls block training at once. Shelled Hearthsteads turn settlers away.
- Hearthsteads and Muster Halls are repaired by the count, so a large town pays a large bill.
- An engine type beaten below 20% health is wreckage and cannot be mended. Rebuilding costs three times a repair.
- A wall mended an hour before the next volley is gold thrown away, unless the wall soaks fire that would have burnt the stores.

