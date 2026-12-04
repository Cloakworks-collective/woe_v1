# Mend what is broken

Done at every login. Repairs the wall, cracked buildings and battered engines. Damage keeps costing until it is paid for: a cracked building cannot be raised, and a damaged wall draws fewer settlers and scores less.

## When
- At every login, as a reflex, whatever is damaged.
- One exception: in a declared clan war, if a bombardment landed since the last login, the wall is left alone. Whether to mend it between volleys is the guide on answering a bombardment. Buildings and engines are still mended.
- Mend an engine type before selling it. Only engines in full repair can be sold.

## How
1. The wall first: `repairWalls`. It costs half the build cost of the damaged share.
2. Then every damaged building, one after another: `repairBuilding {id}`. Same rule. If the purse runs short, stores, Hearthsteads and Muster Halls matter most.
3. Then every damaged engine type, siege train and Battlements alike: `repairSiege {type}`. It costs a third of the build cost, scaled by the damage.
4. A repair the purse cannot cover is simply skipped until the next login.

## What goes wrong
- A wall at 60% gives 60% of its score and its settlers. Bombardment never takes it below 50%.
- A cracked store shelters less, and the overflow can be raided. A cracked producer makes less. A cracked Collegium slows research.
- Shelled Muster Halls block training at once. Shelled Hearthsteads turn settlers away.
- Hearthsteads and Muster Halls are repaired by the count, so a large town pays a large bill.
- An engine type beaten below 20% health is wreckage and cannot be mended. Rebuilding costs three times a repair.
