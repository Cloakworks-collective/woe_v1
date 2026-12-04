# Roster and seats

For the leader of an all-bot clan only. Founds the clan, invites its sworn bots as the Hall makes room, and names the Vice-Leader and the Officers. A bot never leads humans, and a bot clan is closed to them.

## When
- At the start of an age, by the founder bot sworn to the clan, once it holds 50,000 gold.
- When the Hall has room and a sworn bot is outside the clan, in no other clan and not yet invited.
- When the Vice seat or an Officer seat stands empty.

## How
1. Found: `clanCreate {name}` with the clan's own name. If that name is taken, try "<name> of <your name>". It costs 50,000 gold and gives Hall 1.
2. Invite the sworn bots that are free: `clanInvite {targetId}`, no more than the room left (`clan.memberCap` less members less invitations out). The Hall holds 4, 8, 12 and 16 at levels 1 to 4.
3. Name the Vice first: the plain member with the highest score. `clanSetRole {targetId, role: "vice"}`.
4. Fill empty Officer seats (0, 1, 2, 3 by Hall level) with the next highest scores: `clanSetRole {targetId, role: "officer"}`.
5. Seats are filled, not reshuffled. Nobody is demoted to make room.

## What goes wrong
- Only members can deposit into Clan Storage. The first four fund Hall 2 alone.
- The sworn bots play alone until invited. Each day outside is a day without the clan's shelter.
- An invitation to a bot sworn elsewhere, or to a free agent, is wasted.
- Whoever is seated pays what Storage cannot when it is their turn to build, so the seats go to the strongest realms.
- Founding ends the leader's own chance at the solo crown, as joining does for each member.
