# Set the dawn hour

Moves the hour at which the realm's daily settlers arrive. It can be done once an era. Set it just after one of the bot's own logins, so the bot is there to build beds and to see what the night did.

## When
- Once, early in the age, when `self.recruitHourChanged` is false.
- It is a mistake to spend it before the bot's waking window is settled, since it cannot be moved again.

## How
1. Pick the hour about one hour after the bot's first login of its day.
2. Convert it to ticks after the age's own dawn: 6 ticks an hour, 0 to 143.
3. Issue `setRecruitHour {offset}`.
4. The reply states when the next settlers arrive. The next payout is never sooner than a full day after the last one.

## What goes wrong
- A second attempt is refused for the rest of the era.
- The intake is sampled every turn across the day and paid at dawn. Moving the dawn does not excuse empty beds earlier in the day.
- Peasants scatter at the same daily reckoning if the garrison is under 20% of civilians. A dawn the bot is awake for lets it fix the garrison first.
- A dawn in the middle of the bot's night leaves a full day of settlers and a full day of exposure unattended.

