# Veteran care

Experience is held by the veterans, in points, and falls with them. This guide turns the scholars to Medicine once there are veterans worth saving, and keeps veterans out of fights that cannot pay, because an army's experience bonus takes an age to build and one bad battle to lose.

## When
- When the bot has 50 veterans or more, a Collegium, and Medicine below level 5.
- And only when switching to Medicine loses nothing: no field is being studied, the current one is at level 5, nothing is banked toward its next level, or Scholarship has cut the switching loss to 0.
- Whenever a plan would put regulars in a fight or send them home: weigh the veterans it risks.

## How
1. Switch: `setResearch {field: "medicine"}`. Each level carries 4% of the fallen off the field alive, at 50 food a head, regulars before the hired.
2. Know the rule. Losing a tenth of the veterans loses a tenth of the points. Sending veterans home costs half that share. A regular is a recruit for his first 24 hours: he carries no points and costs none.
3. Keep the sellsword screen full, so blows land on hired men first.
4. When the army must shrink, recruits go home first and veterans only by a deliberate choice (see Downsize).
5. Prefer fights that pay. A win against a ruler of 0.75 to 1.25 times the bot's score pays in full; above 1.25 it pays double, rising to triple at 1.75. Below 0.5 the gain is negative.

## What goes wrong
- One battle pays at most 5% of the points already held (never under 60,000). The loss has no such cap.
- A surrender pays nobody. Overwhelming a weak target earns nothing.
- 5,000,000 points give +100% power and health. That is what a careless revenge against the bot destroys.
- Switching mid-level to reach Medicine forfeits half the progress. Wait for the level to finish.
