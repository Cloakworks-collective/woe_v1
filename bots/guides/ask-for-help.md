# Ask for help

Asks the clan for gold when it would save regulars or keep the dawn's settlers. Gold is what clanmates ask each other for: it buys a sellsword screen, a wall repair or beds within the hour.

## When
- In a clan of 2 members or more, when the bot is short of at least 2,000 gold for these needs:
  - with a revenge open against it or a war on: light sellswords to the cap in every arm, and the wall's repair;
  - beds: Hearthsteads for the dawn's settlers beyond the free beds, 10 beds each.
- The shortfall is what those cost less the gold the bot holds.
- Only if it can still draw from Storage, or has no `goods` request of its own standing.
- Nothing else is asked for here.

## How
1. Draw first from Storage, which loses less than a gift: `clanWithdraw {what: "gold", amount}`. Take enough to cover the shortfall after the levy, up to what the bot may withdraw (`clan.mine.withdrawable`) and Storage holds.
2. Measure again. If 2,000 or more is still short and no request of the bot's stands, ask: `clanAsk {kind: "goods", what: "gold", amount, text}`. The amount is the shortfall. Name the need in the text: screen, wall or beds.
3. One request at a time. Do not ask again while it stands.

## What goes wrong
- A withdrawal burns 20%, less 2% a Wonder level.
- A member may hold three open requests at most.
- A gift needs the two scores within 30% of each other and loses 50% with no Wonder. Ask for what is needed after the levy.
- What the bot may receive is limited to three times what it has given plus 10,000. A member who never deposited can be helped very little.
- Other bots grant only some requests. Do not plan around gold that has not arrived.
