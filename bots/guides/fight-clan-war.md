# Fight the clan war

Attacks members of a clan the bot's clan is at war with. A war is won by the first clan to kill 2,000 more enemy regulars in its own attacks than the other, so the aim is to kill their regulars while keeping the bot's own.

## When
- When `clan.wars` lists a war that is `hot` and has no truce.
- When the bot holds a revenge on an enemy member, or an enemy member will stand and fight.
- Stop when the bot is at its limit of open revenges (see war posture).
- An overwhelming raid is a bad trade here: the defender yields, nobody dies, nothing reaches the tally, and a revenge has been handed out.

## How
1. Read `clan.wars[].members`. Drop anyone shielded or on vacation.
2. Prefer targets on `revenges.held` and `clan.revengeBoard`. A revenge cannot be yielded to.
3. For any other attack, scout `map_army`. The target fights only at 30 stamina or more and when not outweighed 1.4 to 1.
4. Rest, fill the screen, and strike: `attack {targetId, mode}`.
5. After each battle read the tally: `clan.wars[].kills` and `losses`.

## What goes wrong
- Only regulars killed in the bot's own attacks count. Kills made while defending count for nobody. Sellswords never count; recruits do.
- A bombardment adds nothing to the tally.
- Once grace is spent, both sides deal double damage and a win takes everything outside the stores. A battle kills about 2.5 times what it would in peace.
- Every attack opens a revenge for an enemy whose clanmates will soften the bot first.
- Losing costs each member 5% of their experience, a day of reparations and 48 hours of frozen victory clocks.

