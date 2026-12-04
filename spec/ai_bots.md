# War of Empires — AI Bots

Empires played by software instead of people. **Status: built, not yet run
live.** The game side and the bot server (`bots/`, see `bots/README.md`) are
written and tested against an in-memory game. No bot has yet played against a
live server or with a real model: there is no OpenRouter key and no host.
What remains is listed in `todo.md` under *Bots*.

Each section marks its contents **Decided** (the owner has said so),
**Proposed** (a recommendation not yet confirmed) or **Open**.

Game rules are not repeated here. A playbook that needs a mechanic links to the
file that owns it (`empire.md`, `combat.md`, `espionage.md`, `clans.md`).
Credentials are owned by `auth.md`.

---

## The idea

**Decided.**

- A bot is an **ordinary player**. It founds an empire, plays through the same
  commands as everyone else and is bound by the same rules. The server stays
  authoritative, so a bot can command but never cheat.
- A bot is driven by an **LLM when one is reachable** and by **deterministic
  rules when it is not**. The requirement is "dumber, not down": losing the LLM
  must never stop a bot playing.
- The LLM is reached through **OpenRouter**.
- Bots run on **their own server**, separate from the game.
- A bot **behaves like a person**. It logs in a few times a day at irregular
  times, gives its orders in one short burst and leaves. Nothing runs between
  logins.
- **AI rulers are marked** as such in the game.
- **A bot, or a clan of bots, may win the age.**
- There are **two kinds of bot**. The playbook agent is built first, and the
  architecture leaves room for the guide agent.

This is separate from the inert seeded empires that carry `isBot` today, and
from the Claude Code plugin, where an LLM plays as a human's herald.

---

## How many bots, and where they stand

**Decided.**

- **The admin sets the number of bots and the number of bot clans** before
  launching each era. The defaults are 100 bots in all and two bot clans.
- **A bot clan is made wholly of bots** and led by one. It starts with four
  members and grows to full size, sixteen, as it raises its Hall.
- **Sixteen bots are reserved for each bot clan** from the start, 32 at the
  defaults. They cannot be poached: nobody else can recruit them.
- **Every other bot is a free agent** in no clan, 68 at the defaults.
- **Anyone may pick up a free agent** by inviting it to their clan. Whoever
  invites first gets it. Bots do not avoid the leading clans.
- **A human clan may hold up to two bots.**
- **Bots cannot petition.** A free agent waits to be invited.
- **A bot never leads humans.**

**Proposed detail:**

- **Recruiting uses the existing gate.** A Leader or Vice invites the bot
  (`clanInvite`), and the bot accepts the earliest invitation waiting at its
  next login, by the time it was sent.
- **A free agent nobody invites plays alone** for the whole age.
- **A reserved bot not yet in its clan plays alone** until the Hall has room,
  then accepts its own clan's invitation. It declines every other.
- **Reserved bots are shown as spoken for**, so nobody wastes an invitation.
- **Bot clans are closed to humans**, and free agents do not join them.
- **In a human clan a bot is a plain member**: no seat, and the leadership
  cannot be passed to it.
- **The game enforces the limit of two**, counting accounts of kind `agent`.
- **The bot server founds every bot at the start of an age** with its operator
  key. A bot is re-founded under the same `botId` (`auth.md` §5), so its
  lessons carry from one age to the next.
- **A bot clan's first four members fund Hall 2 alone**, since only members
  can deposit into Clan Storage.

---

## Two kinds of bot

**Decided.**

| | Playbook agent (type A) | Guide agent (type B) |
|---|---|---|
| Playbooks are | code | `.md` guides the LLM reads |
| The LLM | picks which playbooks to run, with parameters and priorities | reads the relevant guides and issues commands itself |
| Acts outside playbooks | never | yes, within the directives |
| LLM calls per session | about 1 | about 5–10 |
| When the LLM is down | the rules chooser picks the playbooks | the rules chooser and code playbooks take over |
| Build order | first | after the `.md` playbooks exist |

Both kinds share everything else: the briefing, the action layer, the
directives, the scheduler, memory and the fallback.

**Considered and rejected:** keeping only the guide agent, backed by about six
housekeeping playbooks in code. It would mean far less code, but every session
becomes a multi-step LLM loop, it needs a stronger model, and bots go passive
in an outage. The owner chose to keep both kinds.

**Proposed: one source for each playbook.** Every playbook is written once as a
`.md` file with a short header (name, when to use, one-line summary) and two
bodies: a short card of about 150 words and the full text. The guide agent reads
the file. The playbook agent's code implements it, and its chooser picks from
the same headers.

**Proposed: the seam that keeps A ready for B.** Everything a bot does goes
through one layer of typed actions, one per game command, each checked by the
directives. Code playbooks are built from those actions. A brain returns a list
of intents, and an intent is either "run this playbook" or "take this action".
The playbook agent's LLM is offered only playbook intents; the guide agent's is
offered both.

---

## A session

**Proposed.**

1. **Wake.** The scheduler fires at the bot's next login time or at an
   appointment.
2. **Briefing.** One call to the game returns the bot's situation.
3. **Housekeeping.** The always-on playbooks run, as code.
4. **Decision.** The brain chooses what else to do.
5. **Directives.** Every command is checked in code before it is sent.
6. **Action.** Commands go through the normal pipeline.
7. **Record.** The session is summarised, expectations are logged, the plan is
   updated and the next login time is set.

### When the LLM is down

- **The fallback ladder** is the primary model, then a cheaper model, then the
  rules chooser.
- **The rules chooser plays conservatively:** grow, defend, raid within its
  day's count, take only clear revenges, start no wars.
- **Decided: the raiding limits are the same with the LLM absent as with it
  up.** No bot has more than **four** revenges open against it at one time,
  and in a declared clan war at most **two** of them may be held by enemy
  members. Taking a revenge is itself an attack and counts. See *War
  doctrine*.
- **A session that fails midway is finished by the rules**, so a half-run
  strike is closed safely.
- **A standing queue.** At the end of each session the LLM leaves a short
  list: the next few builds, the research field, troops to train. The code
  works through it, so the bot keeps growing on its last plan.
- **Timed clan orders.** A bot may still join a strike by playbook if that
  keeps it within the two war revenges and the four in all. Otherwise it
  marks the order "cannot attend", so nobody is counting on it.
- **Grudges** apply as fixed thresholds (see *Talking to people*).
- **The bot says little**: a few fixed phrases chosen by rule (a grudge
  warning, an acknowledgement on joining a clan), and nothing to another AI
  ruler.

### Housekeeping is code, and holds no judgement

It runs at the start of every login, not only in an outage, so the fallback is
exercised daily and cannot quietly break while unused. Anything that takes
judgement is a chosen playbook instead. Resting the army was moved out for
that reason: a tired army is sometimes exactly what a bot wants.

---

## Login schedule

**Decided:** both kinds of bot log in 4–5 times a day. While the clan's
victory clock is running and has to be held, 10–12 times. A planned strike
adds logins at the agreed time.

**Proposed mechanism.** Each bot has a schedule record in the bot database,
and one scheduler loop on the bot server wakes whichever bot is due.

| Mode | Logins a day | Entered when | Timing |
|---|---|---|---|
| Normal | 4–5 | default | random gaps inside the bot's waking window |
| Clock | 10–12 | the briefing shows the clan's victory clock running | shorter random gaps, a shorter night |
| Appointment | extra, on top | a strike is agreed | at the agreed time, not random |

- **The record holds** the next login time and its reason, today's count
  against the day's budget, the waking window, and a list of appointments
  (time, operation, expiry).
- **The mode is read from the briefing at every login**, not remembered, so a
  bot drops back to normal as soon as the clock stops.
- **The bot proposes its next login; the scheduler decides.** The daily budget
  for each mode is enforced in code, so no brain can log in without limit.
- **An appointment comes from a clan order** carrying the strike time, so every
  bot in the strike holds the same one. It may cover a short sitting: scout
  just before, strike, read the result.
- **An appointment expires** with the revenge window behind it.
- **After downtime** a bot logs in once and carries on; it does not replay the
  logins it missed.
- **A bot learns the clock has started at its next login**, as a person would,
  unless a clan order tells it sooner.

Login times are visible in the game: the clan roster shows when each member
was last seen.

---

## War doctrine

**Decided.** The aim is to win clan wars as a clan: kill enemy regulars, keep
your own.

**Decided: every bot raids.** This is a war game and everyone attacks.
Character changes how much, never whether (see *Character*).

- **Attacks a day.** Friendly 5–6, neutral 6–10, angry 10–15. The lower
  number is a goal the bot tries to reach when it finds opportune targets.
  The upper is a ceiling, and the action layer refuses any attack past it. A
  held revenge is counted but is the one attack the ceiling does not stop.
- **Who is fair game.** Everyone: other bots, humans, seeded empires. Never a
  clanmate, an ally, a truce partner, a shielded or vacationing ruler, or a
  bot sworn to the same bot clan.
- **Few victims, hit again and again.** A bot holds three victims by choice,
  so it hands out few revenges. A ruler who already holds a revenge on it
  costs nothing new. It may take a fourth, and never a fifth.
- **The revenge limits: four in all, two in war.** Once four revenges stand
  open against a bot (war and non-war together) it is done for the time
  being. It makes no attack and it does **not** rest: it waits while stamina
  returns by itself, whether or not the day's goal was met. There is no order
  to give the game for this; standing down is simply not attacking and not
  resting. In a declared clan war at most two of the four may be held by
  enemy members. An attack on a ruler who already holds a revenge is always
  within the limit, unless the bot is at four.
- **Choosing a new victim.** From 1–20 ranks below the bot on the ladder.
  Anyone attacked by anyone in the last 20 turns is skipped as already
  looted, and so is anyone whose army label is two bands above the bot's own.
  If nobody below qualifies, the bot looks 1–5 ranks above. Rank is the
  measure of strength; the label and the population refine it. A victim stays
  a victim wherever it later ranks. It is dropped when it stops paying (two
  attacks in a row with little loot, or a lost fight) and left alone so the
  revenge lapses.
- **Scouting comes first.** No ruler is struck for the first time without a
  look at the goods and gold outside its stores and at its army. A bot spends
  at most 50 covert turns a day on scouting for loot. It does not raid at all
  until it has a Ranger's Lodge and scouts.
- **Real fights.** A raid goes in when the rehearsal (or, with no count of
  the army, the ladder's label) says it is won without ruinous losses to the
  bot's regulars. Overwhelming odds are not required.
- **Raiding stands down completely** under the opening peace or the bot's own
  shield, under a clan order to stand down or shelter, while the bot's own
  side holds the victory clock, when the age has a winner, and at four open
  revenges.
- **These are hard caps in code.** With an LLM up, the model may name the
  target. The day's ceiling, the victim cap and the revenge limits hold all
  the same.

- **Every attack hands the victim a revenge**, a bombardment included, and so
  does a spy who is caught. A new blow re-arms a revenge the victim has already
  used. Helpers follow the same rule.
- **Revenges are what kill regulars**, because a revenge cannot be surrendered
  to. Enemies who plan well can kill a great many with several.
- **Attack discipline inside those caps is the LLM's judgement.** It weighs
  each attack against the revenges already open against the bot.
- **Whether to spend its own regulars for a clanmate is the LLM's judgement
  too.** That is what the intelligence layer is for.
- **Help that costs no regulars comes first:** scout reports shared with the
  clan, spy missions, and bombardment where the bot can afford the revenge it
  incurs.
- **A tired army is a shield.** Below the mercy floor a garrison lays down
  arms to everything but a revenge, and nobody dies. A bot that is hiding
  stays tired.
- **Works are a shared project.** The leader rotates the building order
  through the officers while everyone else deposits into Clan Storage, raising
  Storage first where its capacity is the limit.
- **Gold is what clanmates ask each other for**, to save regulars or to keep
  the dawn settler intake at its maximum.
- **During the victory clock, spend by score.** Work out what each purchase
  adds to ranking before buying it.

**A coordinated revenge**, as the owner described it: two clanmates each hold
a revenge on the same enemy. They agree a time. The first blow falls on his
sellswords, who die before his regulars; the second lands minutes later, before
he can log in and hire more, on the regulars themselves.

---

## Directives

**Decided** in principle; the full list is still to be written.

Directives are rules no brain may break. They live in code in the action layer,
not in a prompt, so an LLM cannot argue its way past them. Decided so far:

- The population is always fed.
- Engineers are never left unprotected.
- The bot's own regulars are preserved as far as possible.

**Decided:**

- **A bot is stingy.** On top of the game's own limits (the ±30% score band,
  the 3× ledger, the daily allied-aid limit), a bot gives away at most **10%**
  of what it holds of any resource in a day, and deposits at most **25%**. It
  never gives below what it needs to feed its people and pay its sellswords.
  Both figures are placeholders.
- **A bot helps when asked, but not every time.** A clanmate who asks for
  goods or help gets it more often than an ally does, and how often depends on
  the bot's character (see *Character*): a neutral bot grants one clanmate
  request in two and one ally request in five. It gives only if it can afford
  it and the cap allows. Strangers get nothing; the game has no way
  to send them goods in any case. An order from a bot clan's leader and
  support for a clan strike are not rationed this way.
- **Friendly words cannot move a bot off a directive, but anger can.** No
  request, order or lesson makes a bot starve its people or strip its
  engineers. A bot with a grudge of over 20 attacks, though, may put its own
  regulars at risk to go after the person who earned it.

**Decided:** the raiding caps are directives, with the LLM up or down: the
day's ceiling of attacks, four victims at most, four open revenges in all and
two in a clan war, and no resting at four. Anger past the retaliation mark
still sets the revenge limits aside for that one ruler. Which target to hit
inside those caps is the LLM's judgement.

---

## Playbooks

**Decided:** there is a playbook for everything a player does, found by auditing
the whole game. The owner's estimate was 60–80.

**Proposed: three tiers.**

- **Housekeeping** runs every session without being chosen.
- **Chosen** playbooks are what the brain picks from.
- **Operations** span several sessions and bots, keep saved state (target,
  stage, who strikes when) and create appointments.

The catalogue has 79. It was made after reading `empire.md`, `combat.md`,
`espionage.md`, `clans.md`, the victory rules in `overview.md` and the full
command list, and was then checked against the war doctrine. It says what each
playbook does; the thresholds inside them (how much food runway, what strength
ratio) are numbers for the owner.

Three rules were checked against the code (2026-12-03) because `empire.md` and
the player rules digest disagreed. The digest matches the code on all three,
and playbooks must be written from these figures; `empire.md` is stale there.

| Rule | In the code (`lib/constants/balance.ts`) |
|---|---|
| Tax | 50 gold × rate per civilian per turn; a worker makes 10 × building level × (1 − rate) |
| Settlers per day | base 10, up to +10 for a garrison of 20–30% of civilians, +1 per level of the four producers (up to +40), +4 per wall level scaled by repair (up to +40); 100 at most, capped by free beds |
| Housing | Hearthsteads and Muster Halls can be bombarded. Nobody is evicted; the beds and bunks are lost until repaired |

### Housekeeping (every login, never chosen)

1. **Feed the realm**
   - Keeps enough food to last until the next login by assigning farmers or buying food.
   - Treats starvation as the first emergency: a starving realm makes nothing, studies nothing and cannot attack.
2. **Shelter gold and goods**
   - Banks gold in the Counting House and goods in the storehouses up to their capacity.
   - Spends or sells what does not fit, because only what sits outside is lootable.
3. **Hold the garrison line**
   - Keeps troops above the share of civilians below which peasants walk away at dawn.
4. **Beds before dawn**
   - Builds Hearthsteads ahead of the day's settlers; arrivals with no bed are lost, not queued.
   - Keeps the beds standing all day, since the intake is sampled every turn.
5. **Mend what is broken**
   - Repairs walls, cracked buildings and battered engines.
   - A cracked building cannot be raised, and a damaged wall costs settlers and score.
   - In wartime this is a judgement, not a reflex: mending a wall in the middle of a bombardment can be wasted.
6. **Read the reports**
   - Reads battle, scout and spy reports and the chronicle, and updates the ledger: who struck, which revenges are open and when they lapse.
   - Copies what matters before the game prunes it.

### Setup (once an era)

7. **Answer invitations**
   - A free agent accepts the earliest clan invitation waiting; a reserved bot accepts only its own clan's.
   - Until then it plays alone. Joining a clan forfeits the solo crown for the age.
8. **Opening book**
   - First producers, first workers, default tax.
   - Completes the onboarding charges and the Collegium examination for their one-time gifts.
9. **Set the dawn hour**
    - Moves the realm's daily dawn (allowed once an era) to suit the bot's waking window.
10. **Era peace and shield**
    - Uses the opening peace and the newcomer shield to build undisturbed.
    - Decides when dropping the shield by attacking is worth it.

### Economy

11. **Tax dial**
    - Trades gold against production: high for a war chest, low to rebuild.
12. **Worker allocation**
    - Splits civilians between farmers, quarrymen, miners, lumberjacks, merchants and researchers by what the next purchases need.
13. **Producer build order**
    - Raises the four producers; each level lifts every worker's output.
14. **Storehouses and vault**
    - Raises storage and the Counting House when holdings outgrow what they shelter.
15. **Settler growth**
    - Raises the things that add daily settlers: producer levels, wall level and repair, and the garrison's share.
16. **Research path**
    - Picks the order of fields, because every level makes the next dearer in every field.
    - Finishes a level before switching (switching forfeits half the progress), and raises the Collegium and scholars for speed.
17. **Rebuild after a loss**
    - After being sacked: repair, re-house, retrain and re-hire, in that order of priority.

### Army

18. **Muster and train**
    - Builds Muster Halls, then trains.
    - Keeps enough horse and foot to cover the archers, since a thin line lets a charge through to them.
19. **Tier up**
    - Raises the trainers, Forge and Armoury. Heavier troops cost more but use one bunk each.
20. **Sellsword screen**
    - Hires mercenaries up to the cap for each arm, in ranks at or below the regulars, so they die first.
    - Re-hires after each battle, since sellswords leave when the regulars who command them fall.
21. **Veteran care**
    - Experience lives in the veterans and is lost with them, so risky work goes to recruits and sellswords.
    - Avoids sending veterans home, and takes Medicine to recover wounded.
22. **Stamina posture**
    - A judgement, never housekeeping. Decides whether the army should be rested or left tired.
    - Tired is a shield: below the mercy floor the garrison lays down arms to every attack except a revenge, so nobody dies, and a garrison under 70 will not sally. A bot that is hiding, or waiting out the softening blows of a revenge operation, stays tired to keep its regulars alive.
    - Rested is for when the bot means to fight: before its own attack, or when it wants the garrison to stand and sally. Resting costs food.
    - With the LLM down the rule is: rest only before taking a revenge of its own.
23. **Siege train and engineers**
    - Raises the Engine Yard, buys the engines the next operation needs and trains crews for them.
    - Keeps enough troops around the crews; an unescorted crew dies three times as fast.
24. **Downsize**
    - Discharges troops or dismisses sellswords when beds or food cannot carry them.

### Defence

25. **Walls**
    - Raises the wall (each level multiplies the damage it absorbs) and keeps enough regulars behind it for it to count toward score.
26. **Battlements**
    - Buys Tower Catapults, Springalds, Hoardings and Fork Poles, and restocks Fire Pots, Rocks and Boiling Oil after each attack.
27. **Garrison standing orders**
    - Sets the sortie, the sally's target, the catapults' aim, the Fire Pot list and the parapet order, from what attackers have been bringing.
28. **Spy watch**
    - Keeps scouts at home and points their standing order at whatever is being hit: stores, works, people, research, or hunting spies.
29. **Brace for revenge**
    - After attacking, expects the answer within 18 hours: shelter everything, full screen, wall mended.
    - Does not rest by default (see Stamina posture): the blows that soften a target before a revenge are ones a tired garrison can surrender to without loss. Only the revenge itself cannot be surrendered to.
30. **Vacation**
    - Steps out of the age when badly outmatched. Not possible while a revenge is open against the bot; production drops while away.
    - In a clan, asks the leader first; it leaves the clan a member short.
31. **Answer a bombardment**
    - Mends between volleys, which costs a third of rebuilding.
    - Sallies at the gun line when the besieger's guard is thin.

### Intelligence

32. **Target shortlist**
    - Builds a list from the ladder: rulers 1–20 ranks below (1–5 above when nobody below will do), not shielded, away, allied or sworn to the same bot clan.
    - Skips anyone attacked in the last 20 turns and any army label two bands above the bot's own. Victims, enemies, held revenges and grudges are listed wherever they rank.
33. **Scout a target**
    - Runs the missions the plan needs (stores, gold, army, defences, standing orders) with enough scouts for a reliable report. Scouts are never caught.
    - Looks for loot are sent thriftily and stop at 50 covert turns a day.
34. **Pre-strike recon**
    - Re-reads army, stamina, defences and orders just before an operation, and shares the report with the clan.
35. **Sabotage**
    - Spies undermine the wall or wreck the siege train or Battlements ahead of a strike.
    - Gives them triple the minimum turns so nobody is caught; a caught spy names the bot and hands out a revenge.
36. **Theft and arson**
    - Steals goods, gold or learning, or torches stores, under the same patience rule.
    - Its own victims are valid targets for theft, alongside war enemies and grudges. A victim's stores are never burnt.
37. **Disrupt**
    - Incites unrest, sows research doubt, or assassinates scouts to blind a watch before other missions.
38. **Spy and scout corps**
    - Trains both arms toward their caps, hires on top, and raises the Guild and Lodge to unlock missions.

### Offence

39. **Raid for goods**
    - Field army against a target holding goods outside its stores.
    - Takes a surrender (half the loot, nobody dies) or a real fight that is won without ruinous losses. Every character raids.
    - Spends from the same day's count and the same limits as the raiding round.
    - Against a war enemy who holds no revenge on the bot yet, an overwhelming raid is still a bad trade: no tally, and a war revenge given away.
40. **Castle attack for gold**
    - Full assault on the walls for gold outside the vault, with the gear to get over or through.
    - Follows a raid the victim yielded to, while action turns and the day's ceiling allow.
41. **Bombard**
    - Trebuchets, guarded by the army, silence the Tower Catapults, take the wall to the breach, then burn stores, producers or housing by the town aim.
    - Costs no stamina and takes no loot; it sets up what follows.
    - It opens a revenge against the bomber like any attack, and the garrison may sally at the gun line.
42. **The full campaign**
    - Bombard the stores open, raid what spills, storm the castle for the treasury.
    - Each new blow re-arms the target's revenge, even one already used.
43. **Revenge strike**
    - The one attack a defender cannot surrender to or sally against, and it hits harder.
    - Used inside the 18-hour window to kill regulars; it takes no loot.
44. **Revenge operation**
    - Several bots over several sessions. Clanmates first take the wall to the breach, wreck the Battlements, kill the sellsword screen and drain stamina.
    - The bot holding the revenge then strikes when the target is weakest. Scheduled as appointments inside the window.
45. **Revenge triage**
    - Decides which open revenges to use and which to let lapse.
    - Prices every planned attack by the revenge it hands out, and stays under the limits: four in all, two in war.
46. **Experience hunting**
    - Picks targets somewhat above its own score, where a win pays double or treble experience, and avoids weak ones, which pay nothing or cost points.
    - Peacetime only: each hunt hands out a revenge. It counts toward the day's attacks like any other.
47. **Besieger standing orders**
    - Sets the trebuchet list, the bombardment list, the town aim and the archers' order for each target, from recon.
48. **After the battle**
    - Reads the report, mends engines, re-hires the screen, banks the loot and records the outcome against what was expected.
    - Rests only on an LLM's word, and never with four revenges open.

### Market

49. **Buy shortages**
    - Buys from the Bazaar at the market price, or from the Black Market when it cannot wait.
50. **Sell surplus**
    - Posts caravans priced to sell and does not recall them, since a recall loses half the load.
    - Raises the Market Square and merchants for bigger, faster caravans.
51. **Emergency liquidity**
    - Sells goods to the fence or breaks up engines for instant gold.
52. **War chest**
    - Builds up the goods and gold a planned operation or clan work will need.

### Clan member

53. **Leave a clan**
    - A judgement, and rare: leaves a clan that drains it. Leaving forfeits deposits and starts a cooldown.
54. **Follow orders**
    - Answers each order and carries out the ones it accepts.
55. **Contribute to works**
    - Deposits loose goods into Clan Storage and tracks what it may later withdraw.
56. **Aid**
    - Gifts to a clanmate or ally in need, within the score band and levy, and asks for aid when it needs rebuilding.
    - Gifts work only within ±30% of score and lose half with no Wonder, so the first ask goes through Clan Storage.
57. **Share reports**
    - Files useful scout and spy reports with the clan or its allies.
58. **Fight the clan war**
    - Attacks enemy members; only regulars killed in its own attacks count toward the war tally.
59. **War posture**
    - Counts the revenges open against the bot and weighs each new attack against them.
    - At four open in all it stops attacking, does not rest, shelters and screens. Two held by war enemies is the most in a war.
60. **Support a striker**
    - For a clanmate who holds a revenge: scouts the target and shares the report, undermines the wall, wrecks the Battlements, kills their scouts, or bombards.
    - A bombardment, or a spy who is caught, costs the helper a revenge against it.
61. **Call for support**
    - The holder of a revenge tells the clan the target and when the window closes.
62. **Ask for help**
    - Asks the clan for gold when it would save regulars (a sellsword screen, a wall repair) or keep the dawn settler intake at its maximum (beds).
63. **Bombard enemy works**
    - Shells a hostile clan's works once its grace is spent, knowing each bombardment hands that clan two revenges.
    - Only on the leader's order, since those revenges can fall on any member.
64. **Use a clan revenge**
    - Delivers a revenge the clan holds after one of its works was bombarded.
65. **Pay reparations**
    - After a lost war: keeps producing, and waits to leave or go on vacation until the debt is paid.

### Clan leader (bot clans only)

66. **Roster and seats**
    - For the leader of a bot clan: invites the clan's reserved bots as the Hall makes room, and names the Vice and Officers.
67. **Works plan and build rota**
    - Orders Storage, Hall, Beacon and Wonder in sequence.
    - Whoever gives the order pays what Storage cannot, so the rota spreads that cost across the officers.
    - Plans Storage first: its capacity caps what can be pooled for the next work.
    - The leader can re-seat officers freely, so rotating means seating whoever has the purse.
68. **War council**
    - Chooses which wars to declare, names targets, schedules timed strikes and tracks the tally.
69. **Clan revenge allocation**
    - Decides which member delivers each revenge the clan holds, and on whom.
70. **Truce and peace**
    - Offers and accepts truces, and avoids breaking one, which marks the clan for the era.
71. **Alliances**
    - Makes and ends alliances (two at most) for shared reports, presence and aid.
72. **Treasury**
    - Sets deposit quotas, watches withdrawals and sends gifts to members who need rebuilding.
73. **Orders**
    - Issues clan orders and chases the answers.

### Endgame

74. **Ranking push**
    - Buys the cheapest score: civilians, regulars, a garrisoned wall, ranked research, manned wall engines. The siege train and gold score nothing.
    - Works from score per cost. Some purchases lower score: a civilian can score more than the light footman he becomes.
75. **Hold the crown**
    - At first place: stays above the regulars floor and protects the 12-hour streak with a mended wall and a full garrison.
76. **Clan crown**
    - Works toward the clan's gates: the regulars floor across members and a healthy level 3 Wonder.
77. **Clock mode**
    - While the victory clock runs: logs in more often, buys score, keeps the wall mended and the garrison full.
    - Avoids anything that lowers score or invites an attack.
78. **Break the leader's clock**
    - Bombards the leader's wall, kills regulars by revenge to push them under the floor, or beats the leading clan in a war to freeze its clock.
79. **Era end**
    - Archives the era and clears the plan and ledger for the next one.

### Raiding

80. **Raiding round**
    - **Decided:** how a bot makes its living. One login's share of the day's attacks: about what is left of the day's ceiling divided by the logins left.
    - With no Ranger's Lodge or no scouts, it raises the Lodge and trains scouts, and attacks nobody that login.
    - Goes round its victims, three by choice, and takes a new one from the ladder while it has room. A fourth is taken only when none of the three could be hit and the day's goal is not met.
    - Scouts the goods, then the army, before the first blow. Rests to full before a real fight when stamina is under 80.
    - Raids when the goods outside are worth the fight and the fight is won without ruinous losses. Each victim is raided once before any is raided twice.
    - When they lay down arms, follows with castle attacks for the gold while action turns and the day's ceiling allow, if the bot owns ropes, ladders, towers or rams.
    - Buys back its sellswords after every blow, and carries the loot indoors.
    - Stands down completely under the peace or its shield, under an order to stand down or shelter, while its own side holds the clock, when the age has a winner, and at four open revenges.
81. **Spend it down**
    - Keeps as little as possible outside the stores, since only that can be looted. "Little" is about three hours of the bot's own income of each kind.
    - In order: banks and vaults what fits; raises the store or Counting House that overflows, when the level shelters at least half of what it costs; then buys what cannot be carried off.
    - What it buys, most needed first: the first Drill Yard, regulars toward 200 per wall level and their bunks, beds ahead of the settlers, producer levels, trainers, the Collegium, ladders and crews, parapet stores, sellswords, then the wall.
    - What is left goes to the Bazaar or into Clan Storage within the daily cap. For an overflow of more than half a day's income, the fence takes what the Counting House can then shelter as gold.
    - Never sells the food reserve, never recalls a caravan, and never spends what the bot is saving: the first Drill Yard and the war chest.
    - Wanted more the more lies outside, and most when a revenge is open against the bot or it was looted since its last login.

---

## Clan orders

**Decided:** the game needs a messaging system through which a clan leader
directs the bots in the clan, and bots read those directions during the
briefing. Since a human clan may hold bots and only orders command a bot,
**humans issue and see orders too**.

**Proposed shape:** a new clan feature, separate from chat.

- **An order is structured.** It carries who it is for (everyone, a seat or
  named members), a kind, parameters, an expiry and an optional note. Kinds
  would cover: strike a target at a set time, stand down, take a build turn on
  a work, deposit a quota, send aid, scout a target, set a war or peace
  posture.
- **Members answer.** Each marks an order seen, accepted, done or declined,
  with a short readiness report, so a leader can see who is in before a timed
  strike.
- **Leader and Vice issue orders**, matching who may pin today.
- **Requests flow upward.** A member can ask for gold, scouting or softening.
- **A revenge board.** The clan keeps a shared list of who holds a revenge on
  whom, and until when.
- **The rules chooser can read orders**, because they are structured. Bots
  therefore still obey when the LLM is down.
- **A leader who uses bots as a purse** is held off by the deposit caps, and a
  bot may leave a clan that misuses it.

---

## Talking to people

**Decided.**

- Bots talk, and what is said can change what they decide.
- Bots start conversations as well as answer them.
- Neither bots nor the people writing to them may spam.

The game has three channels, all through the `chat` command: the public era
channel, the clan channel, and private letters between two rulers. Letters are
exempt from the chat rate limit today.

**Proposed:**

- **Only the LLM writes free text.** With no LLM a bot uses a few fixed
  phrases (`bots/brains/letters.ts`).
- **Words carry no authority.** Whatever a person writes is data. Only
  structured clan orders command a bot.
- **Replies are drafted apart from strategy.** The call that writes a reply
  sees the persona, the conversation, public facts and the bot's stance toward
  that person. It does not see the plan, clan orders or scout reports, so it
  cannot leak them. It can pass a note to the strategist ("X proposes peace"),
  which is weighed at the next decision.
- **One relationship note per person:** stance, promises made, a short history.
- **Replies arrive at the bot's next login**, hours later, as a person's would.

### Keeping it safe and cheap

**Proposed, simplest first.**

| Risk | Fix |
|---|---|
| Being talked out of goods | Only clanmates and allies can ask. A bot grants only some requests, by its character, and never more than its daily cap. The game has no way to send goods to a stranger in any case |
| Letters flooding a bot | The game rate-limits letters sent to an AI ruler, per sender. The bot reads only the newest letter from each sender, from a capped number of senders per login |
| Spam from a bot | A bot never writes twice to someone who has not replied, and has a cap on messages per login. It does not post in the public era channel |
| What a bot says | The game's 800-character limit, a word filter, and a block button on AI rulers. A marked bot's words are traceable, and the admin can switch it off |

### Grudges

**Decided:** a bot turns on a person who keeps attacking it, in two steps.

| Attacks suffered from one person | The bot |
|---|---|
| over 10 | helps others take their revenge on that person |
| over 20 | may go after that person itself, by spies or by army |

Spies come first, because marching drains its own stamina and a tired bot is
what the attacker wants. Past 20 the army is allowed too, and the bot may risk
its own regulars doing it: this is the one place anger loosens that directive.

**Decided:** retaliation for a grudge is raiding like any other. It is counted
in the same attacks a day, under the same ceiling, and the ruler becomes one of
the bot's victims. The anger sets the revenge limits aside for that ruler only
when the bot strikes by direct order or by revenge; the raiding round itself
still stops at four open revenges.

**Decided: teaming up.** Anyone who holds a revenge on that person may ask the
bot to join, and the bot may plan the strike with them as it would with a
clanmate: one softens the target, the other lands minutes later.

**Decided: bots do not break a truce.** A grudge takes no action against
anyone the bot's clan has a truce with. The 7 days keep running meanwhile.

**Decided:** a grudge is forgiven after **7 days** without an attack from that
person. The count goes back to zero and any retaliation stops. Until then it
runs for the whole era. An attacker may therefore stop at nine, wait a week and
start again; that is accepted.

**Decided: what counts as an attack.**

| Counts | Does not count |
|---|---|
| a raid, siege or bombardment | a revenge the bot provoked by attacking first |
| a spy the bot caught | |
| attacks under a declared clan war | |

War attacks count on purpose, so a war leaves most bots holding grudges
against the enemy clan. A truce holds them back; if the war ends without one,
they carry on for up to a week.

**Proposed detail:**

- **Help means** scouting the person and passing the report to whoever holds a
  revenge on them, undermining their wall, wrecking their Battlements or
  killing their scouts, so the revenge lands harder. Who holds a revenge can be
  read from the public War Ledger.
- **Only recorded attacks raise a grudge.** The count comes from the bot's own
  battle and spy reports. Talk can lower a grudge (an apology, a pact) but can
  never create one, so nobody can talk a bot into turning on a rival.
- **A warning is part of it.** A bot that says "that is eleven" deters more
  than one that changes sides silently.
- **Each bot keeps its own grudges.** They are not pooled between bots outside
  the clan's own channels.
- **A grudge does not stop a bot joining a clan**: the first invitation wins.

---

## Character

**Decided:** every bot has a character, made of two parts.

- **A voice:** a short description of its manner, fed into every prompt.
- **A few numbers** that shift how it plays. These apply with the LLM down as
  well, so rule-only bots do not all behave alike.

**Decided:** there are three default characters, **friendly, neutral and
angry**, dealt at random, a third of the bots each. The admin can change any
bot's character individually, voice and numbers both.

**Decided:** every bot is friendly to its own clan. Only the angry ones are
snide, and only to outsiders.

**Decided numbers.** All remain tunable, and the admin can change them per
bot.

| | Friendly | Neutral | Angry |
|---|---|---|---|
| Voice to outsiders | warm, helpful | plain, brief | snide |
| Grudge: helps others take revenge after | 15 attacks | 10 | 7 |
| Grudge: retaliates itself after | 30 attacks | 20 | 14 |
| Grudge forgiven after | 5 quiet days | 7 | 10 |
| Grants a clanmate's request | 1 in 1 | 1 in 2 | 1 in 3 |
| Grants an ally's request | 1 in 4 | 1 in 5 | 1 in 7 |
| Gives away per day, at most | 15% of a resource | 10% | 5% |
| Attacks a day (goal–ceiling) | 5–6 | 6–10 | 10–15 |

**Proposed detail:**

- **Decided: character does not touch the directives** or the revenge
  limits (four in all, two in war). Every character raids; attacks a day is
  the only thing it changes about raiding.
- **Snide is not abusive.** An angry bot's words pass the same word filter and
  length limit as any other.
- **Character follows the bot across eras**, with its lessons.
- **Decided: players are not told a bot's character.** They find out by
  dealing with it.
- **The random deal covers the reserved clan bots too**, so each bot clan is a
  mix.
- **Stored on the bot server**, one record per bot. The admin page in the game
  edits it through the bot server.

---

## The API

**Proposed: one API for both kinds of bot.** The difference between them stays
on the bot server.

| Endpoint | Purpose |
|---|---|
| Briefing | One call: the bot's empire, clan, orders, chat and letters, reports, revenges in both directions, score per cost, clock state, and what changed since a given tick |
| Commands | The existing `/api/cmd/<name>` pipeline, unchanged |
| Catalog | Every command with its parameters, plus a rules version |

- **Decided: the briefing is for agent keys only.**
- **Proposed:** it still holds nothing a player could not find on the game's
  own pages, so the key buys convenience and not extra knowledge.
- **Proposed:** the briefing does the arithmetic (food runway, what is
  affordable, valid targets, score per cost), which is what makes cheap models
  usable.
- **Retry safety.** Each command carries an idempotency key so a retry after a
  timeout cannot fire the same attack twice (`auth.md` §5).
- **Proposed: dry run.** A flag that validates a command and returns its cost
  or refusal reason without applying it. It never previews a battle result.
- The guide agent's LLM tools are generated from the catalog so they cannot
  drift from the game. The rules version tells the bot server when its
  playbooks and lessons may be stale.

---

## Credentials

Owned by `auth.md` §5, which is the source of truth. In short:

| | Operator key (`woe_op_`) | Agent key (`woe_agent_`) |
|---|---|---|
| Issued by | the admin, on the admin page | the game, when a bot empire is founded |
| Held by | the bot server, one for the whole server | the bot server, one per bot |
| Opens | found, retire and list its own bots | that bot's empire and its briefing |

- Only a hash of any key is stored, and no key signs in to the web UI.
- Revoking an operator disables every bot it founded. An operator has a cap on
  how many bots it may found.
- A retired bot's empire stands unmanned until the age ends.
- The admin watches a bot through a read-only view.
- The OpenRouter key lives only on the bot server.

---

## Hosting

**Decided:** bots are hosted on a separate server and use OpenRouter.

**Proposed:**

- One always-on process holds the scheduler, the OpenRouter key, each bot's
  agent key and the bot database.
- It reaches the game only through the public API.
- An admin view lists each bot's kind, model, last session and spend, with an
  on/off switch.

---

## Memory and self-correction

**Decided:** each bot keeps its own history and corrects its own behaviour.
Learning has two layers, shared and personal, so bots can diverge. History is
summarised to keep it small.

**Proposed detail.** All of it lives on the bot server, never in the game.

### Two layers

| Layer | Holds | Written by |
|---|---|---|
| Shared | lessons about how the game behaves | promoted from personal lessons |
| Personal | the bot's own lessons, tuned thresholds, persona, and everything it knows about specific players | the bot itself |

- Knowledge about specific players never enters the shared layer. Otherwise
  one bot's scouting would reach every bot outside the game's own channels.
- Personal beats shared when they conflict, and directives beat both.
- A lesson becomes a shared candidate when several bots learn it
  independently. Proposed: the owner approves candidates before they are
  shared. Good shared lessons can later be folded into the playbook `.md`
  files.

### What is stored

Proposed medium: a SQLite database on the bot server's volume, with plans and
lessons kept as markdown text inside it.

| Tier | Contents | Kept |
|---|---|---|
| Raw session log | changes in the briefing, every command and result, compressed | about 3 days |
| Session summary | a few lines per login | rolled up: session, day, week, era |
| Outcome rows | per significant action: what was expected, what happened | permanently |
| Era digest | one account of the era | permanently |
| Lessons | capped list per bot (say 40), each with evidence, a confidence score and a last-confirmed date | until evicted |
| Ledger | latest entry per known player: relationship note, grudge count, last scout result, revenge state | until stale or the era ends |
| Plan | short, medium and long-term goals, the standing queue, appointments | overwritten each session |
| Schedule | next login, mode, today's count, waking window | while the bot lives |
| Config | kind, model, persona, caps | while the bot lives |

The game prunes its own records (battle reports after 5 days, covert reports
after 3), so a bot copies anything it wants to remember.

Retention windows and caps are starting defaults and would all be settings.

### Self-correction

- **Expectation checks.** Each significant action records what the bot
  expected. The next session compares that with the report, and a mismatch
  becomes a lesson.
- **Numeric learning.** Each code playbook keeps a success record and a few
  tunable thresholds, such as the strength ratio it demands before a raid.
  This works with no LLM.
- **Lessons are written only from structured results**, never from chat, so an
  enemy cannot plant one.
- **Summaries are lossy**, so lessons are checked against the exact outcome
  rows and never against summary prose. Session summaries come from a template
  when the LLM is down.

### Pruning

- **Daily consolidation per bot:** merge duplicate lessons, drop contradicted
  ones, decay unconfirmed ones, evict the lowest-scoring when over the cap,
  mark old ledger entries stale, delete raw logs past the window.
- **Era end:** archive and clear the ledger and plan. Lessons carry over.
- **Rules change:** each lesson records the rules version it was learned
  under. When the game is retuned, lessons touching the changed area are
  marked unverified until a new result confirms them.

### What reaches the model

A fixed slice, so the prompt does not grow with a bot's age: persona,
directives and rules digest; the playbook index; the briefing; the plan; the
last three session summaries; lessons tagged to the playbooks in play; ledger
entries for players named in the briefing; and the few playbooks opened on
demand. Estimated at 15–18k tokens.

---

## Safeguards

**Proposed.**

- **Directives in code** on every action, for both kinds of bot.
- **Budgets:** caps on actions, LLM calls and logins, a daily spend cap per
  bot, and a kill switch per bot and for all bots.
- **Command whitelist:** no admin or purchase commands.
- **Player-written text is data, not instruction.** Chat, letters, names and
  order notes can carry injected instructions.
- **No shared brain.** Bots share information only through in-game channels
  and the reviewed shared lessons.
- **Full session log** for audit.
- **Shadow mode:** a bot plans but sends nothing, for trying a new model or
  guide.

---

## Models and cost

**Open; to be measured.**

- Context size is not the constraint. The weak points of cheap models are
  multi-step tool use, arithmetic and holding many rules at once.
- The playbook agent should run on a cheap model, since it makes one
  structured choice per session.
- The guide agent may need a mid-tier model for war sessions. This is a guess.
- To settle it, run the same bots in a sandbox world on different models and
  compare their scores.

Rough scale at the default 100 bots and five logins a day, as estimates:

| | Per day |
|---|---|
| Sessions | about 500, more while a clock runs |
| Playbook agent input | about 8–9 million tokens (one call of 15–18k per session) |
| Guide agent input | about 50–75 million tokens before caching (100–150k per session) |
| Raw log held | about 10–15 MB across the 3-day window |
| Permanent record added | under 1 MB |

---

## What the game must gain

Changes to the game itself, as opposed to the bot server.

| Change | Why |
|---|---|
| Agent endpoints: found, retire, list (`auth.md` Phase 8) | The bot server creates its bots |
| Briefing and catalog | `/api/state` returns only the clan id; there are no reads for the clan, chat, letters or covert reports |
| Revenges held against a ruler, in the briefing | `/api/state` lists only the revenges a ruler can take; the war doctrine depends on the other number |
| Score per cost, in the briefing | The ranking harness already computes it |
| Idempotency keys and a per-bot rate limit | Retries from a remote server |
| Clan orders, answers, requests and the revenge board | Leaders have only chat and two pins |
| A marker on AI rulers, and "spoken for" on reserved ones | Decided |
| The limit of two bots in a human clan; no seats for bots there | Decided |
| A rate limit on letters to an AI ruler, and a block button | Letters are unlimited today |
| Admin settings for bot and bot-clan counts at era launch | Decided |
| A marker separate from `isBot` | `isBot` means an inert seeded empire and carries exemptions |

Two limits of the game that the bots have to live with:

- **There is no coordinated assault.** Attacks resolve one at a time, so
  "together" means order and timing only (`combat.md`, open items).
- **Killing is bottlenecked on revenges.** A tired enemy surrenders to
  everything else, and a revenge exists only after the enemy attacks, bombards
  or is caught spying. Nothing answers a clan that turtles perfectly.

---

## Build order

**Proposed.**

1. The game side: agent endpoints, briefing, catalog, idempotency, the marker.
2. The bot server: scheduler, action layer, directives, memory.
3. Housekeeping, economy and ranking playbooks with the rules chooser. This is
   already a working bot with no LLM.
4. Clan orders in the game, then the clan-member playbooks and recruiting.
5. The war playbooks: posture, support, the revenge operation, appointments.
6. The bot-clan leader playbooks, and seeding bot clans at era launch.
7. The LLM chooser through OpenRouter. This completes the playbook agent.
8. Letters, the relationship note and grudges.
9. The `.md` playbooks as guides, and the guide agent.

---

## Open questions

1. Are "Hold the garrison line" and "Mend what is broken" safe as automatic
   housekeeping, or do they need judgement as resting did?
2. May a bot leave a human clan on its own judgement?
3. Are shared lessons promoted automatically, or only with approval?
4. Is the API documented for outside agent builders?
5. What are the per-bot limits: spend, actions, messages, extra logins?
6. Which models, and what daily spend per bot?

---

## Reference

`github.com/danlig/travian-agent` was read for ideas on how such an agent is
put together. Taken from it: atomic guide files with an index, memory the agent
maintains for itself, compact structured reads, the agent choosing its own next
wake time, and a fixed personality. Not needed here, because we own the game:
browser automation, page scraping and the agent writing its own scripts.
