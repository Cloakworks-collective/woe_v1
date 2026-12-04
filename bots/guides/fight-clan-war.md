# Fight the clan war

Attacks members of a clan the bot's clan is at war with, or, when it will not attack, scouts them for the clan. A war is won by the first clan to kill 2,000 more enemy regulars in its own attacks, so the aim is to kill theirs while keeping the bot's own.

## When
- When `clan.wars` lists a war and the era's opening peace is over.
- Attack only when the bot is not standing down: fewer than 4 revenges open, and no stand-down or shelter posture.
- With an LLM, the LLM names the target. On the rules alone the bot attacks only under a `press` posture, and only a member whose garrison label is None or Weak, in a war past its grace with no truce.
- Otherwise scout: needs a Ranger's Lodge and scouts, and an enemy member not scouted in the last 6 hours.

## How
1. Pick a target from `clan.wars[].members`: reachable, not shielded, away, allied or under truce. Under `press`, the thinnest garrison first.
2. Strike: `attack {targetId, mode}`. The mode is `raid` unless the plan calls for `siege` or `bombard`. This playbook does not rest first.
3. If an order asked for the blow, mark it: `clanOrderAnswer {orderId, answer: "done"}`.
4. With no blow to make, scout the enemy member scouted longest ago (lowest score on a tie): best mission the Lodge allows, `map_defences` first, then `clanShareReport {reportId, with: "clan"}`.

## What goes wrong
- An overwhelming raid is a bad trade: the defender yields, nobody dies, nothing reaches the tally, and a war revenge is handed out.
- Only regulars killed in the bot's own attacks count. Sellswords never count.
- A bombardment adds nothing to the tally.
- At most 2 war revenges may stand against the bot. An enemy who already holds one adds none.
- Losing costs each member 5% of their experience, a day of reparations and 48 hours of frozen clocks.
