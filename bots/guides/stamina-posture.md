# Stamina posture

A judgement, never a reflex: whether the army should be rested or left tired. A tired garrison lays down arms to every attack except a revenge and nobody dies, so tiredness is a shield. A rested army is for fighting.

## When
- Rest before the bot's own attack, and when it wants the garrison to stand or to sally.
- Stay tired when hiding: when revenges are open against the bot and the blows that soften it for a revenge are expected.
- With no LLM the rule is fixed: rest to 100 before a real fight when under 80, and before a revenge.
- With four revenges open `rest` is refused. The bot waits.

## How
1. Read `self.army.stamina`. It is the share of its power the army delivers: at 70 it fights at 70%.
2. Know the floors. Below 40 (30 in a declared clan war) the garrison yields to a raid or a castle attack: no deaths, half the loot. At 70 or more it may sally.
3. To rest: `rest {points}`. It costs 10 food per point per regular and engineer, from loose food, and no turns. Withdraw food first with `bankRes {what: "food", amount: -n}`.
4. To stay tired: issue no `rest`. Stamina still returns by 1 a turn while there is food, so the shield lasts hours and wears off by itself. Check where it will stand when the blows are due.
5. Before the bot's own strike, rest to 100, and keep the food reserve intact.

## What goes wrong
- A revenge ignores the shield, and a tired army meets it at a fraction of its power. Staying tired saves regulars from the softening blows and costs them in the revenge itself. Weigh which is the larger threat.

