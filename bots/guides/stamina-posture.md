# Stamina posture

A judgement, never a reflex: whether the army should be rested or left tired. A tired garrison lays down arms to every attack except a revenge and nobody dies, so tiredness is a shield. A rested army is for fighting.

## When
- Offered only to a thinking brain, when the bot has troops and stamina under 100. Choose `rest` or `stay-tired` and say so.
- Rest before the bot's own attack, and when it wants the garrison to stand or to sally.
- Stay tired when hiding: when revenges are open against the bot and the blows that soften it for a revenge are expected.
- With no LLM this playbook rests only before taking a revenge the bot holds, to 100. The raiding round rests to 100 before a fought blow when under 80.
- With four revenges open `rest` is refused. The bot waits.

## How
1. Know the floors. Below 40 (30 in a declared clan war) the garrison yields to a raid or a castle attack: no deaths, half the loot. At 70 or more it may sally.
2. To rest: `rest {points}`, up to 100. It costs 10 food per point per regular and engineer, from loose food, and no turns. Withdraw the food first with `bankRes {what: "food", amount: -n}`. Rest only as far as the food above the reserve (half a day of eating) pays for. A starving realm cannot rest.
3. To stay tired: issue no `rest`. The choice is remembered, and the garrison's sortie is kept off while it stands. Stamina still returns by 1 a turn while there is food, so the shield wears off by itself.

## What goes wrong
- A revenge ignores the shield, and a tired army meets it at a fraction of its power. Staying tired saves regulars from the softening blows and costs them in the revenge itself. Weigh which is the larger threat.
