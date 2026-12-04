# Brace for revenge

After the bot attacks anyone, that ruler has 18 hours to answer with a revenge, the one attack a garrison cannot surrender to. This guide prepares for it: shelter everything, fill the screen, mend the wall. It does not rest the army by default.

## When
- Straight after any attack or bombardment of the bot's own, and after one of its spies is caught.
- Whenever `revenges.against` in the briefing is not empty.
- It matters most in a clan war, where the victim's clanmates will soften the bot first.

## How
1. Shelter: `bank {amount}`, `bankRes {what, amount}`. A revenge takes no loot, but the raids and castle attacks that come before it do.
2. Fill the screen to the cap for every arm: `buyMercs {type, tier, count}`. It is what dies in place of the regulars.
3. Mend the wall and restock: `repairWalls`, `buySiegeCounter {type, count}`, `repairSiege {type}`.
4. Point the scouts at the works: `setScoutOrder {order: "works"}`.
5. Leave stamina alone unless the stamina posture guide says otherwise. The softening blows are ones a tired garrison yields to without loss.
6. Note when each window closes: 108 turns after the bot's blow. Log in before the likely strike to re-hire the screen.

## What goes wrong
- The revenge itself hits 20% harder, cannot be yielded to, and is never met with a sally. Regulars die in it.
- A second attack by the bot on the same ruler re-arms a revenge that ruler had already used.
- The bot cannot go on vacation while any revenge is open against it.
- The screen thins with each softening blow that is fought. A bot that is asleep cannot refill it.
- Bracing costs gold after every attack. Count that cost before attacking.

