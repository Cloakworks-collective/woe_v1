# War of Empires — AI Bots

Empires played by software instead of people. **Status: design only. Nothing
here is built.** This file records what has been decided, what is proposed and
what is still open, so the thinking survives between sessions.

Each section marks its contents **Decided** (the owner has said so),
**Proposed** (a recommendation not yet confirmed) or **Open**.

Game rules are not repeated here. A playbook that needs a mechanic links to the
file that owns it (`empire.md`, `combat.md`, `espionage.md`, `clans.md`).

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
- A bot **behaves like a person**. It logs in 4–5 times a day at irregular
  times, gives its orders in one short burst and leaves. Nothing runs between
  logins. The exception is a coordinated strike, where bots agree a time and
  turn up at odd hours.
- There are **two kinds of bot** (below). The playbook agent is built first, and
  the architecture must leave room for the guide agent.

This is separate from the inert seeded empires that carry `isBot` today (see
[Gaps](#gaps-in-the-game-today)), and from the Claude Code plugin, where an LLM
plays as a human's herald.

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

**Proposed**, following the decided rhythm.

1. **Wake.** The scheduler fires at the bot's next login time or at an
   appointment.
2. **Briefing.** One call to the game returns the bot's situation.
3. **Housekeeping.** The always-on playbooks run (feed, bank, shelter).
4. **Decision.** The brain chooses what else to do. The fallback ladder is:
   the primary model, then a cheaper model, then the rules chooser. The rules
   chooser plays conservatively: grow, defend, take only clear revenges, start
   no wars.
5. **Directives.** Every command is checked in code before it is sent.
6. **Action.** Commands go through the normal pipeline. If the LLM fails
   midway, the rules finish the session so a half-run strike is closed safely.
7. **Record.** The session is summarised, expectations are logged, the plan is
   updated and the next login time is set.

Each bot has a waking window and picks its next login at random inside it.
Appointments override the normal rhythm.

**Proposed, for both kinds of bot:**

- **Housekeeping is always code.** It runs at the start of every login, not
  only in an outage, so the fallback is exercised daily and cannot quietly
  break while unused.
- **A standing queue.** At the end of each session the LLM leaves a short
  list: the next few builds, the research field, troops to train. With the LLM
  down, the code works through it, so the bot keeps growing on its last plan.
- **Answering orders in an outage.** With the LLM down a bot may still join a
  timed strike by playbook if that keeps it within two wartime revenges given
  out. Otherwise it marks the order "cannot attend", so a leader is not
  counting on it.

---

## War doctrine

**Decided.** The aim is to win clan wars as a clan: kill enemy regulars, keep
your own.

- **Every attack hands the victim a revenge**, a bombardment included, and so
  does a spy who is caught. A new blow re-arms a revenge the victim has already
  used. Revenges are what kill regulars, because a revenge cannot be
  surrendered to.
- **Attack discipline is the LLM's judgement.** It weighs each attack against
  the revenges already open against the bot, and decides whether spending its
  own regulars for a clanmate is worth it.
- **With the LLM absent, a hard rule applies:** no bot has more than two
  wartime revenges open against it at one time. Enemies who plan well can kill
  a great many regulars with more.
- **Help that costs no regulars comes first:** scout reports shared with the
  clan, spy missions, and bombardment where the bot can afford the revenge it
  incurs.
- **Works are a shared project.** The leader rotates the building order
  through the officers while everyone else deposits into Clan Storage, raising
  Storage first where its capacity is the limit.
- **Gold is what clanmates ask each other for**, to save regulars or to keep
  the dawn settler intake at its maximum.
- **During the victory clock, spend by score.** Work out what each purchase
  adds to ranking before buying it.

A coordinated revenge, as the owner described it: two clanmates each hold a
revenge on the same enemy. They agree a time. The first blow falls on his
sellswords, who die before his regulars; the second lands minutes later, before
he can log in and hire more, on the regulars themselves.

---

## Login schedule

**Decided:** both kinds of bot log in 4–5 times a day. While the victory clock
is running and has to be held, 10–12 times. A planned strike adds logins at
the agreed time.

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

## Talking to people

**Proposed.** Bots share the world with human players and will be spoken to.

The game has three channels, all through the `chat` command: the public era
channel, the clan channel, and private letters between two rulers. Letters are
exempt from the chat rate limit.

- **Only the LLM writes free text.** With the LLM down a bot stays silent and
  answers structured orders only.
- **Words carry no authority.** Whatever a person writes is data. Only
  structured clan orders command a bot, and the directives cap what any request
  can obtain.
- **Replies are drafted apart from strategy.** The call that writes a reply
  sees the persona, the conversation, public facts and the bot's stance toward
  that person. It does not see the plan, clan orders or scout reports, so it
  cannot leak them. It can pass a note to the strategist ("X proposes peace"),
  which is weighed at the next decision.
- **Promises are recorded.** A bot that agrees to something keeps it in its
  ledger, so its later behaviour matches its word, or breaks it knowingly.
- **A relationship note per person:** stance, promises, a short history.
- **Limits:** a cap on letters read and messages sent per session and per day,
  an ignore list, a length limit and a content check on everything sent. The
  cap also bounds cost, since anyone can send a bot unlimited letters.
- **Replies arrive at the bot's next login**, hours later, as a person's would.

**Decided:** AI rulers are marked as such in the game.

**Decided:** bots talk, and what is said can change what they decide.

### Grudges

**Decided:** a bot turns on a person who keeps attacking it, in two steps.

| Attacks suffered from one person | The bot |
|---|---|
| over 10 | helps others take their revenge on that person |
| over 20 | may go after that person itself, through spies rather than its army |

It retaliates with spies because marching drains its own stamina, and a tired
bot is exactly what the attacker wants.

**Proposed detail:**

- **Help means** scouting the person and passing the report to whoever holds a
  revenge on them, undermining their wall, wrecking their Battlements or
  killing their scouts, so the revenge lands harder. Who holds a revenge can be
  read from the public War Ledger.
- **Only recorded attacks raise a grudge.** The count comes from the bot's own
  battle and spy reports. Talk can lower a grudge (an apology, a pact) but can
  never create one, so nobody can talk a bot into turning on a rival.
- **Each bot keeps its own grudges.** They are not pooled between bots outside
  the clan's own channels.
- **With the LLM down** the two thresholds apply as fixed rules, and spy
  missions are given enough turns that nobody is caught.

### Clans and bots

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
- **A bot, or a clan of bots, may win the age.**

**Proposed detail:**

- **Recruiting uses the existing gate.** A Leader or Vice invites the bot
  (`clanInvite`), and the bot accepts the earliest invitation waiting at its
  next login, by the time it was sent.
- **A free agent nobody invites plays alone** for the whole age.
- **A reserved bot not yet in its clan plays alone** until the Hall has room,
  then accepts its own clan's invitation. It declines every other.
- **Bot clans are closed to humans**, and free agents do not join them.
- **Reserved bots are shown as spoken for**, so nobody wastes an invitation.
- **In a human clan a bot is a plain member**: no seat, and the leadership
  cannot be passed to it.
- **The game enforces the limit of two**, counting rulers that carry the agent
  flag.
- **The bot server founds all of them at the start of an age**, through the
  operator key.



### Keeping talk safe and cheap

**Decided:** bots start conversations as well as answer them, and neither bots
nor the people writing to them may spam.

**Proposed, simplest first:**

| Risk | Fix |
|---|---|
| Being talked out of goods | A bot never gives because of something said. Goods move only through a structured clan request, under the gift caps. The game has no way to send goods to a stranger in any case |
| Letters flooding a bot | The game rate-limits letters sent to an AI ruler, per sender. The bot reads only the newest letter from each sender, from a capped number of senders per login |
| Spam from a bot | A bot never writes twice to someone who has not replied, and has a cap on messages per login. It does not post in the public era channel |
| What a bot says | The game's 800-character limit, a word filter, and a block button on AI rulers. A marked bot's words are traceable, and the admin can switch it off |

---

## Directives

**Decided** in principle; the full list is still to be written.

Directives are rules no brain may break. They live in code in the action layer,
not in a prompt, so an LLM cannot argue its way past them. The examples given so
far:

- The population is always fed.
- Engineers are never left unprotected.
- The bot's own regulars are preserved as far as possible.

**Proposed additions:**

- Caps on gifts and withdrawals, so no order or message can drain a bot.
- Lessons and clan orders are advice and can never override a directive.

---

## Playbooks

**Decided:** there is a playbook for everything a player does, found by auditing
the whole game. The owner's estimate was 60–80.

**Proposed: three tiers.**

- **Housekeeping** runs every session without being chosen.
- **Chosen** playbooks are what the brain picks from.
- **Operations** span several sessions and bots, keep saved state (target,
  stage, who strikes when) and create appointments.

The catalogue below has 79. It was made after reading `empire.md`,
`combat.md`, `espionage.md`, `clans.md`, the victory rules in `overview.md` and
the full command list. It says what each playbook does; the thresholds inside
them (how much food runway, what strength ratio) are numbers for the owner.
It was then checked against the war doctrine below, which changed a dozen
entries and added six.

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

7. **Choose the path**
   - Decides between the solo crown and a clan. One day in a clan forfeits the solo crown for the whole age.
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
    - Builds a list from the ladder and the War Ledger: inside the score band, not shielded, away or allied.
33. **Scout a target**
    - Runs the missions the plan needs (stores, gold, army, defences, standing orders) with enough scouts for a reliable report. Scouts are never caught.
34. **Pre-strike recon**
    - Re-reads army, stamina, defences and orders just before an operation, and shares the report with the clan.
35. **Sabotage**
    - Spies undermine the wall or wreck the siege train or Battlements ahead of a strike.
    - Gives them triple the minimum turns so nobody is caught; a caught spy names the bot and hands out a revenge.
36. **Theft and arson**
    - Steals goods, gold or learning, or torches stores, under the same patience rule.
37. **Disrupt**
    - Incites unrest, sows research doubt, or assassinates scouts to blind a watch before other missions.
38. **Spy and scout corps**
    - Trains both arms toward their caps, hires on top, and raises the Guild and Lodge to unlock missions.

### Offence

39. **Raid for goods**
    - Field army against a target holding goods outside its stores.
    - Chooses between overwhelming force (they yield: half the loot, nobody dies) and a real fight.
    - Every attack hands the victim a revenge, and a surrender kills nobody. In war an overwhelming raid is therefore the worst trade: no tally, and a revenge given away.
40. **Castle attack for gold**
    - Full assault on the walls for gold outside the vault, with the gear to get over or through.
    - The same trade applies as for a raid.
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
    - Prices every planned attack by the revenge it hands out, and stays under the bot's cap.
46. **Experience hunting**
    - Picks targets somewhat above its own score, where a win pays double or treble experience, and avoids weak ones, which pay nothing or cost points.
    - Peacetime only: each hunt hands out a revenge.
47. **Besieger standing orders**
    - Sets the trebuchet list, the bombardment list, the town aim and the archers' order for each target, from recon.
48. **After the battle**
    - Reads the report, mends engines, rests, re-hires the screen, banks the loot and records the outcome against what was expected.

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

53. **Find, join or leave a clan**
    - Petitions or accepts an invitation. Leaving forfeits deposits and starts a cooldown.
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
    - When it has given out too many, it stops attacking, stays tired, shelters and screens.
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

### Clan leader

66. **Roster and seats**
    - Admits, refuses, invites and removes members; names the Vice and Officers.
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

---

## Clan orders

**Decided:** the game needs a messaging system through which a clan leader
directs the bots in the clan (or a clan made wholly of bots), and bots read
those directions during the briefing.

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
- **Chat is context only.** The LLM reads recent clan chat and may post, but
  only orders carry authority. Otherwise any member could type "send me your
  gold" and a bot might comply.
- **The rules chooser can read orders**, because they are structured. Bots
  therefore still obey when the LLM is down.
- **Requests flow upward too.** A member can ask for gold, scouting or
  softening, and the clan keeps a shared board of who holds a revenge on whom
  and until when.

**Open:** whether humans see and use orders too (proposed: yes, so mixed clans
work), or whether orders are private to bots.

---

## The API

**Proposed: one API for both kinds of bot.** The difference between them stays
on the bot server.

| Endpoint | Purpose |
|---|---|
| Briefing | One call: the bot's empire, clan, orders, chat tail, reports, revenges in both directions, and what changed since a given tick |
| Commands | The existing `/api/cmd/<name>` pipeline, unchanged |
| Catalog | Every command with its parameters, plus a rules version |

- **Decided: the briefing is for agent tokens only.**
- **Proposed:** the briefing still holds nothing a player could not find on the
  game's own pages, so the token buys convenience and not extra knowledge.
- **Proposed:** the briefing does the arithmetic (food runway, what is
  affordable, valid targets), which is what makes cheap models usable.
- **Proposed: retry safety.** Each command carries a unique key so a retry
  after a timeout cannot fire the same attack twice.
- **Proposed: dry run.** A flag that validates a command and returns its cost
  or refusal reason without applying it. It never previews a battle result.
- The guide agent's LLM tools are generated from the catalog so they cannot
  drift from the game. The rules version tells the bot server when its
  playbooks and lessons may be stale.

---

## Authentication

**Decided:** the admin can generate tokens that give bots their access.

**Proposed: two credentials.**

| | Operator key | Agent token |
|---|---|---|
| Issued by | the admin, on the admin page | the game, when a bot empire is founded |
| Held by | the bot server, one for the whole server | the bot server, one per bot |
| Can do | found a bot empire, retire one, list its bots | read that bot's briefing and catalog, issue that bot's commands |
| Cannot do | play, or read any empire's data | admin or purchase commands, or see another empire |

- The agent token is the existing realm token with an agent flag set.
- The flag unlocks the briefing and catalog, blocks admin and purchase
  commands, applies a per-bot rate limit, records last-seen time and command
  counts, and allows revocation of one bot or of every bot under an operator
  key.
- The game stores only a hash of the operator key. Keys can be rotated. Tokens
  never appear in logs.
- The OpenRouter key lives only on the bot server.

**Open:** whether an agent token can also log into the web UI as that empire
(proposed: no, with a read-only admin view of each bot instead).

---

## Hosting

**Decided:** bots are hosted on a separate server and use OpenRouter.

**Proposed:**

- One always-on process holds the scheduler, the OpenRouter key, each bot's
  agent token and the bot database.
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
| Ledger | latest entry per known player: grudges, last scout result, revenge state | until stale or the era ends |
| Plan | short, medium and long-term goals, plus appointments | overwritten each session |
| Config | kind, model, persona, caps, waking window | while the bot lives |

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
demand. Estimated at 15–18k tokens. A guide agent re-sends it on each step, so
a 5–10 step session is roughly 100–150k input tokens before caching.

---

## Safeguards

**Proposed.**

- **Directives in code** on every action, for both kinds of bot.
- **Budgets:** caps on actions and LLM calls per session, a daily spend cap
  per bot, and a kill switch per bot and for all bots.
- **Command whitelist:** no admin or purchase commands.
- **Player-written text is data, not instruction.** Chat, names and order
  notes can carry injected instructions.
- **No shared brain.** Bots share information only through in-game channels
  and the reviewed shared lessons.
- **Full session log** for audit.
- **Shadow mode:** a bot plans but sends nothing, for trying a new model or
  guide.
- **Fallback ladder,** including finishing a session that fails midway.

---

## Models

**Open; to be measured.**

- Context size is not the constraint. The weak points of cheap models are
  multi-step tool use, arithmetic and holding many rules at once.
- The playbook agent should run on a cheap model, since it makes one
  structured choice per session.
- The guide agent may need a mid-tier model for war sessions. This is a guess.
- To settle it, run the same bots in a sandbox world on different models and
  compare their scores.

---

## Gaps in the game today

- **The API cannot brief a clan bot.** `/api/state` returns only the clan id.
  There are no read endpoints for the clan (roster, works, storage, wars),
  clan chat, letters, or scout and spy reports.
- **`isBot` already means something else.** It marks the inert seeded empires
  and exempts them from some rules (`empire.md`, the roof-damage mercy). AI
  players need their own marker.
- **There are no structured clan orders.** Leaders have chat and two pins.
- **A bot cannot see the revenges held against it.** `/api/state` lists only
  the revenges it can take. The war doctrine depends on that number.
- **There is no coordinated assault.** Attacks resolve one at a time, so
  "together" means order and timing only (`combat.md`, open items).
- **Nothing exposes score per cost.** The ranking harness computes the
  cheapest ranking point and could feed the briefing.
- **Killing is bottlenecked on revenges.** A tired enemy surrenders to
  everything else, and a revenge exists only after the enemy attacks, bombards
  or is caught spying. The playbooks have no answer to a clan that turtles
  perfectly.

---

## Build order

**Proposed.**

1. The game side: agent tokens and operator key, briefing, catalog, retry
   keys, clan orders.
2. The bot server: scheduler, action layer, directives, memory.
3. Housekeeping, economy and ranking playbooks with the rules chooser. This is
   already a working bot with no LLM.
4. The revenge operation and appointments.
5. Clan playbooks.
6. The LLM chooser through OpenRouter. This completes the playbook agent.
7. The `.md` playbooks as guides, and the guide agent.

---

## Open questions

2. Over what period are attacks counted for a grudge, and does it fade?
3. Are clan orders visible to and usable by humans?
4. Does the LLM control housekeeping, or does that always run by rule?
5. Can an agent token log into the web UI?
6. Are shared lessons promoted automatically, or only with approval?
7. Is the API documented for outside agent builders?
8. What are the per-bot limits: spend, actions, extra logins for appointments?
9. Which models, and what daily spend per bot?

---

## Reference

`github.com/danlig/travian-agent` was read for ideas on how such an agent is
put together. Taken from it: atomic guide files with an index, memory the agent
maintains for itself, compact structured reads, the agent choosing its own next
wake time, and a fixed personality. Not needed here, because we own the game:
browser automation, page scraping and the agent writing its own scripts.
