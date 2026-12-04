# Vacation

Steps the realm out of the age. Nothing can touch a ruler on vacation: no attack, no revenge, no scout, no spy. It is the answer to being badly outmatched, and it costs most of the realm's output while it lasts.

## When
- Only by a thinking brain. With no LLM a bot never goes, and the directives refuse it.
- Badly outmatched means, since the last login: sacked twice or more, or a quarter or more of the regulars lost to attackers.
- Never while any revenge is open against the bot. The game would only queue it; the bot does not ask at all.
- While away, consider at each login whether to come home.

## How
1. Check `revenges.against`. If any is open, stop.
2. In a clan, unless the bot leads it, ask the leader first in the clan hall: `chat {channel: "clan", body}`. Ask at most once a day, and wait for a yes before leaving.
3. Leave: `vacation {away: true}`.
4. Return: `vacation {away: false}`.

## What goes wrong
- While away, tax is halved, production falls to a fifth and research to under a third.
- The era allows 20 days of vacation in all.
- An absence of 6 hours or more earns a 1-hour shield on return. A shorter one earns none.
- After returning the bot may make no fresh attacks for 18 hours. A revenge is excepted.
- A member of a clan that is paying reparations cannot leave on vacation until the debt is paid.
- Away, the bot cannot build beds, mend, answer orders or help a clanmate. Settlers keep arriving at the full rate.
- A member away is a member short in a war.
