# Set the dawn hour

Moves the hour at which the realm's daily settlers arrive. It can be done once an era. Set it an hour after the bot wakes, so the bot is there to build beds and to see what the night did.

## When
- Once, at the first chance in the age, while `self.recruitHourChanged` is false. The bot's waking hours are fixed when it is founded, so there is nothing to wait for.
- Never again once it has been moved.

## How
1. Find when the bot wakes: its night is 7 hours long, and it wakes at the end of it.
2. Pick the hour one hour after that.
3. Convert it to ticks after the age's own dawn: 6 ticks an hour, 0 to 143.
4. Issue `setRecruitHour {offset}`.
5. The reply states when the next settlers arrive. The next payout is never sooner than a full day after the last one.

## What goes wrong
- A second attempt is refused for the rest of the era.
- The intake is sampled every turn across the day and paid at dawn. Moving the dawn does not excuse empty beds earlier in the day.
- Peasants scatter at the same daily reckoning if the garrison is under 20% of civilians. A dawn the bot is awake for lets it fix the garrison first.
- A dawn in the middle of the bot's night leaves a full day of settlers and a full day of exposure unattended.
