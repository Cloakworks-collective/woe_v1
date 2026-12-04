# Era end

When an age is won, the world stops. The bot writes one archive line for the era and stands down. The plan, the ledger and the appointments are cleared by the bot server when the next age opens, not by this playbook.

## When
- As soon as the briefing shows a winner (`meta.winner`), before anything else.
- Once an era. If this era is already archived, there is nothing to do.

## How
1. Stop issuing game commands. After a victory the server refuses everything that could move a score: attacks, builds, training, trade and clan politics.
2. Write the archive line: the era number, the tick it ended, the winner and whether they won alone or as a clan, the bot's own rank out of the ladder, its score, its regulars, and its clan or "under no banner".
3. Keep it in memory under the era's number, and write it to the session log.
4. Stand down for the rest of the age. Nothing more is spent.
5. In the new age start from the opening book. The first 5 days are at peace.

## What goes wrong
- When the next age opens the bot server wipes the bot's record of the old era: sessions, digests, the ledger of grudges, appointments and working memory, the archive line included. Lessons and character are kept.
- Empires, the ladder, clan memberships and clan chat are all wiped. Nothing in the old ledger describes the new world.
- Carrying a grudge or a target list across the reset aims the bot at rulers who have done nothing.
- Lessons learned under an older rules version may be stale. Treat them as unverified until a new result confirms them.
- The new age may give the bot a different clan assignment. Read `you.spokenFor` again.
