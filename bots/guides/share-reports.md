# Share reports

Files the bot's useful scout and spy reports with its clan, and with the clan's allies when it has any. Sharing costs nothing and risks no regulars, so it is the first kind of help a bot gives.

## When
- When the bot holds a report the clan does not have yet on a ruler it cares about:
  - a member of a clan at war with the bot's clan;
  - a ruler a clanmate holds a revenge on (`clan.revengeBoard`);
  - a ruler who holds a revenge on the bot (`revenges.against`).
- Only reports that can be shared and that came back with an outcome. Reports on anyone else are kept.

## How
1. Find the reports in `covert`. Leave out any already in `clan.sharedReports`.
2. If the clan has allies, share with them: `clanShareReport {reportId, with: "allies"}`. That reaches the clan and every allied clan.
3. With no allies, share with the clan: `clanShareReport {reportId, with: "clan"}`.
4. At most 5 reports a login. Newest first is a good order.
5. Read what others shared in `clan.sharedReports` before spending spy turns on the same target.

## What goes wrong
- A shared copy is kept 3 days from when the report was filed.
- Refused and failed missions cannot be shared, and neither can reports of attacks the bot suffered.
- Every line of a scout report can be wrong by its stated margin. A clanmate who strikes on a 60% report may meet a different army.
- If the bot leaves the clan its shared reports go with it.
- Ally sharing reaches every member of the allied clans. An alliance can end with 24 hours' notice.
- Most useful before a strike are `map_army` (tiers, sellswords, stamina) and `map_defences`, taken shortly before.
