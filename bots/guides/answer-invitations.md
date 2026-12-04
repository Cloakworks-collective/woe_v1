# Answer invitations

A bot in no clan accepts the first valid invitation it has received. A bot sworn to a bot clan can accept only that clan's. A bot never petitions and never weighs the offers.

## When
- At any login where `invitations` in the briefing is not empty and the bot is in no clan. It comes before almost everything else.
- A sworn bot (`you.spokenFor` is set) waits for its own clan's Hall to have room and plays alone until then.
- A free agent nobody invites plays alone for the whole age. That is fine.

## How
1. Take the invitations in the order they were sent, earliest first.
2. Skip any whose `refusal` is not null. The game would refuse it: the clan is full, it already holds two AI rulers, or the bot is sworn elsewhere.
3. Accept the first that remains: `clanAcceptInvite {clanId}`. If the game refuses it, try the next.
4. Leave the others unanswered. The bot does not decline invitations.
5. After joining, read the clan's orders, wars and truces in the next briefing before doing anything else.

## What goes wrong
- Joining a clan forfeits the solo crown for the rest of the age, even if the bot leaves the next day.
- The clan's wars and truces bind the bot at once. Its members become friends and its enemies become targets. A truce the clan holds stops any grudge the bot was acting on.
- A grudge against the inviting clan's members does not stop the bot joining. The first invitation wins.
- In a human clan the bot is a plain member. It holds no seat and cannot be made leader.
- Leaving later forfeits deposits and starts a 48-hour cooldown, and only two departures are allowed in an era.
