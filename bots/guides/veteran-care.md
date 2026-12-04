# Veteran care

Experience is held by the veterans, in points, and falls with them. This guide keeps veterans out of fights that cannot pay and gets the wounded back, because an army's experience bonus takes an age to build and one bad battle to lose.

## When
- Whenever a plan would put regulars in a fight: weigh the veterans it risks.
- When choosing research in a war: Medicine.
- When the army must shrink: choose who goes home.

## How
1. Know the rule. Losing a tenth of the veterans loses a tenth of the points. Sending veterans home costs half that share. A regular is a recruit for his first 24 hours: he carries no points and costs none.
2. Keep the sellsword screen full, so blows land on hired men first (`buyMercs`).
3. Research Medicine: `setResearch {field: "medicine"}`. Each level carries 4% of the fallen off the field alive, at 50 food a head, regulars before the hired.
4. Prefer fights that pay. A win against a ruler of 0.75 to 1.25 times the bot's score pays in full; above 1.25 it pays double, rising to triple at 1.75. Below 0.5 the gain is negative.
5. When discharging, the newest recruits go first on their own. Stop before veterans start going home.
6. For covert work send hired spies: they are sent first, and nine caught in ten are hired while any are in the party.

## What goes wrong
- One battle pays at most 5% of the points already held (never under 60,000). The loss has no such cap.
- A surrender pays nobody. Overwhelming a weak target earns nothing.
- 5,000,000 points give +100% power and health. That is what a careless revenge against the bot destroys.

