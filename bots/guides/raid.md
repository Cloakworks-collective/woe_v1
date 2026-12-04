# Raid for goods

Sends the field army against a ruler who holds goods outside their stores. A raid meets no wall and takes goods, never gold. It hands the victim a revenge.

## When
- When this login still has an attack in its share of the day (see the raiding round) and nothing stands raiding down: the peace, the bot's shield, an order to stand down or shelter, its side's victory clock, a winner, starvation, or four open revenges.
- Look first at its victims, then rulers past its retaliation mark, then, while it has room for a victim, the best 3 new candidates. Skip anyone it holds a revenge on: the revenge is the better blow.
- Only when a scout report shows 5,000 goods or more outside, or a victim's last raid paid, and either the army is counted or the ladder shows them outnumbered.

## How
1. Scout: `covert {targetId, op: "survey_resources", agents, turns}`, then `op: "map_army"`.
2. Judge it. A surrender is welcome: half the loot, no deaths. A real fight is taken when it is won and costs at most 15% of the bot's regulars. With no count of their army, go only if the bot's regulars are 1.5 times what their ladder label most likely means.
3. Never take a surrender from a war enemy who holds no revenge on the bot yet: no kills for the tally, and a war revenge given away.
4. For a real fight, `rest {points}` to 100 if stamina is under 80. Nobody rests to accept a surrender.
5. Strike: `attack {targetId, mode: "raid"}`. It costs 10 action turns.
6. Re-hire the screen at once: `buyMercs` toward the cap, with up to half the bot's gold.

## What goes wrong
- Loot in peace is up to 50% of what is exposed, halved on a surrender. In a declared war it is 100%, or 50%.
- A fought raid drains up to 80 stamina, leaving the bot tired with a revenge open against it.
