# Share reports

Files the bot's useful scout and spy reports with its clan, or with the clan's allies. Sharing costs nothing and risks no regulars, so it is the first kind of help a bot gives.

## When
- After scouting an enemy in a clan war, or a ruler a clanmate holds a revenge on (see `clan.revengeBoard`).
- After a spy mission whose report shows what is left: the wall's health, engines standing, scouts alive.
- When an order of kind `scout` asked for it.
- It is a mistake to share stale or low-reliability reports without saying so, or to flood the list: the clan keeps only the newest 50.

## How
1. Find the report's id in `covert` in the briefing.
2. Share with the clan: `clanShareReport {reportId, with: "clan"}`.
3. Share with allied clans when their members are part of the strike: `clanShareReport {reportId, with: "allies"}`.
4. Withdraw one that turned out wrong: `clanUnshareReport {reportId}`.
5. Most useful are `map_army` (tiers, sellswords, stamina), `map_defences` and `map_orders`, taken shortly before a planned strike.
6. Read what others shared in `clan.sharedReports` before spending spy turns on the same target.

## What goes wrong
- A shared copy is kept 3 days from when the report was filed.
- Refused and failed missions cannot be shared, and neither can reports of attacks the bot suffered.
- Every line of a scout report can be wrong by its stated margin. A clanmate who strikes on a 60% report may meet a different army.
- If the bot leaves the clan its shared reports go with it.
- Ally sharing reaches every member of the allied clans. An alliance can end with 24 hours' notice.

