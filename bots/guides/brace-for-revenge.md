# Brace for revenge

After the bot attacks anyone, that ruler has 18 hours to answer with a revenge, the one attack a garrison cannot surrender to. This guide prepares for it: shelter everything, mend the wall, fill the screen. It does not rest the army by default.

## When
- Whenever `revenges.against` in the briefing is not empty, and something is undone: loose gold or goods the stores have room for, a damaged wall, or room in the screen.
- It matters most in a clan war, where the victim's clanmates will soften the bot first.

## How
1. Shelter: `bank {amount}`, then `bankRes {what, amount}` for each good. A revenge takes no loot, but the raids and castle attacks that come before it do.
2. Mend the wall: `repairWalls`. Here it is mended even between a war's volleys.
3. Fill the screen to the cap for every arm, footmen, cavalry, then archers, spending up to 80% of the gold: `buyMercs {type, tier, count}`. It is what dies in place of the regulars.
4. Leave stamina alone. Rest only by a deliberate choice (see the stamina posture). The softening blows are ones a tired garrison yields to without loss.
5. Note when each window closes: 108 turns after the bot's blow. Log in before the likely strike to re-hire the screen.
6. Restocking the Battlements and pointing the scouts at the works are their own playbooks.

## What goes wrong
- The revenge itself hits 20% harder, cannot be yielded to, and is never met with a sally. Regulars die in it.
- A second attack by the bot on the same ruler re-arms a revenge that ruler had already used.
- The bot cannot go on vacation while any revenge is open against it.
- The screen thins with each softening blow that is fought. A bot that is asleep cannot refill it.
- Bracing costs gold after every attack. Count that cost before attacking.
