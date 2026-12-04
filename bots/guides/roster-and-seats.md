# Roster and seats

For the leader of an all-bot clan only. Founds the clan, invites its sworn bots as the Hall makes room, and names the Vice-Leader and the Officers. A bot never leads humans, and a bot clan is closed to them.

## When
- At the start of an age, by the bot marked to lead.
- Each time the Hall rises and the member cap grows.
- When a seat is empty, or the build rota needs a different officer.

## How
1. Found: `clanCreate {name}`. It costs 50,000 gold and gives Hall 1, which holds 4 members.
2. Invite the clan's sworn bots, up to `clan.memberCap`: `clanInvite {targetId}`. The Hall holds 4, 8, 12 and 16 at levels 1 to 4.
3. Name the Vice: `clanSetRole {targetId, role: "vice"}`. The Vice may invite, issue orders, and decide war, truce and alliance.
4. Name Officers as seats open (0, 1, 2, 3 by Hall level): `clanSetRole {targetId, role: "officer"}`. Officers may raise and repair works.
5. Choose for seats the members with the largest purses and the steadiest login hours.
6. Refuse any petition from outside: `clanAnswerRequest {targetId, accept: "0"}`.

## What goes wrong
- Only members can deposit into Clan Storage. The first four fund Hall 2 alone: 500,000 gold and 250,000 each of wood, stone and ore.
- The 16 sworn bots play alone until invited. Each day outside is a day without the clan's shelter.
- An invitation to a bot sworn elsewhere, or to a free agent, is refused or wasted.
- Founding ends the leader's own chance at the solo crown, as joining does for each member.
- `clanKick` forfeits the member's deposits and counts as one of their two departures.

