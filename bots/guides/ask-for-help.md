# Ask for help

Asks the clan for gold when it would save regulars or keep the dawn's settlers. Gold is what clanmates ask each other for: it buys a sellsword screen, a wall repair or beds within the hour.

## When
- Before an expected revenge, when the bot cannot pay for a full screen or the wall.
- Before dawn, when it cannot pay for the Hearthsteads the day's settlers need.
- After a sacking, to rebuild.
- It is a mistake for anything the bot could fund by waiting a day, and a mistake to ask twice for the same need.

## How
1. Take the bot's own allowance first: `clanWithdraw {what: "gold", amount}`, up to `clan.mine.withdrawable`. A withdrawal burns 20%, less 2% a Wonder level.
2. If that falls short, ask: `clanAsk {kind: "goods", what: "gold", amount, text}`. State the purpose in the text: screen, wall or beds.
3. Other requests: `kind: "scout"` with a `targetId` for a report, `kind: "support"` for softening a target.
4. Spend what arrives on the stated need at once, then bank the rest.
5. Close the request when met: `clanAskAnswer {askId}`.

## What goes wrong
- A member may hold three open requests at most.
- A gift needs the two scores within 30% of each other and loses 50% with no Wonder, less with each Wonder level. Ask for the amount needed after the levy.
- What the bot may receive is limited to three times what it has given plus 10,000. A member who never deposited can be helped very little.
- Other bots grant only some requests. Do not plan around gold that has not arrived.
- Gold received and left outside the Counting House is loot.

