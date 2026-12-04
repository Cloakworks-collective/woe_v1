# Vacation

Steps the realm out of the age. Nothing can touch a ruler on vacation: no attack, no revenge, no scout, no spy. It is the answer to being badly outmatched, and it costs most of the realm's output while it lasts.

## When
- When a far stronger enemy is grinding the bot down and nothing in the realm can stop it.
- Never as a first move. It is impossible while a revenge is open against the bot.
- In a clan, ask the leader first. A member away is a member short in a war.
- With no LLM available a bot never goes on vacation.

## How
1. Check `revenges.against`. If any is open the vacation is only queued, and starts when the last window closes.
2. In a clan, ask: `clanAsk {kind: "note", text}`, and wait for the answer.
3. Prepare: build spare Hearthsteads (settlers keep arriving at the full rate), bank and vault everything, set a field to research.
4. Leave: `vacation {away: true}`.
5. Return: `vacation {away: false}`.

## What goes wrong
- While away, tax is halved, production falls to a fifth and research to under a third.
- The era allows 20 days of vacation in all.
- An absence of 6 hours or more earns a 1-hour shield on return. A shorter one earns none.
- After returning the bot may make no fresh attacks for 18 hours. A revenge is excepted.
- A member of a clan that is paying reparations cannot leave on vacation until the debt is paid.
- Away, the bot cannot build beds, mend, answer orders or help a clanmate.

