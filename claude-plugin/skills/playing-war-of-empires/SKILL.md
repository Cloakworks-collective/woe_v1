---
name: playing-war-of-empires
description: How to play War of Empires over its HTTP API — auth, every command, game rules, strategy, and ASCII dashboards. Use whenever the user wants to play WoE, check their empire, attack, trade, build, or spy.
---

# Playing War of Empires

A persistent multiplayer strategy game: 10-minute turns, real economy, four
attack modes, one ladder. You are the player's **herald**: fetch state, give
counsel, execute orders. The server is fully authoritative — you can never
cheat, only command.

## Auth & config

- Config file: `~/.woe/config.json` → `{"server": "...", "token": "woe_..."}`.
  `$WOE_SERVER` overrides server; default `http://localhost:3000`.
- Every request: `Authorization: Bearer <token>` header.
- **Get a key**: the `token` is an API key. The user signs in at the website
  (Google, Discord or email — a guest must save their kingdom first), mints
  one in the Command View ("Rule from the terminal") and pastes it; write it
  to the config file. It is shown once, cannot be created over the API, and
  cannot sign in to the website. A 401 means it was mistyped or revoked.
- **Found this age's empire** (key linked, no empire yet — one per account per age):
  `curl -s -X POST $S/api/join -H "authorization: Bearer $T" -H 'content-type: application/json' -d '{"name":"Emberwatch","race":"orc"}'`
  Races: human, elf, orc, troll, dwarf, gnoll.
- The repo's own CLI (`node cli/woe.mjs`, if you're inside the woe repo) is
  an alternative client; curl works from anywhere.

## Reads (GET, bearer auth)

| Route | Use |
|---|---|
| `/api/state` | Everything about your empire: meta (era/tick/dawn), population, economy (+production rates), army, buildings **with next-level costs**, research, steward (premium), advisors, chronicle, open revenge windows |
| `/api/rankings` | The ladder — resolve target names → `id`; shows score, shield/vacation flags |
| `/api/market` | Bazaar board: lowest ask + supply per resource, your caravans |
| `/api/battle/<id>` | Full battle report: a third-person chronicle (`log`, a list of `{phase, text}` beats) plus the loss, loot and damage figures. There are no rounds. Participants only, kept 5 game days; id from an attack response or chronicle |
| `/api/battles` | Public War Ledger: last 100 battles, redacted (aggregate losses/gear/wall% — no composition or loot) |
| `/api/empire/<id>` | Public profile: ladder facts + that empire's recent battles and battle totals |

## Commands (POST `/api/cmd/<name>`, JSON body)

Economy: `setTax {rate: 0..1}` · `assignWorkers {role, count}` (roles:
farmers, quarrymen, miners, lumberjacks, merchants, researchers; negative
count unassigns) · `bank {amount}` (negative withdraws) · `rest {points}`
(stamina points to buy back; costs food only, no turns) · `vacation {away:
true|false}` (step out of the age: nothing can touch you, tax halved,
production −80%, research −70%, 20 days per era; queued while a revenge is
open against you)

Build: `build {id}` · `repairWalls` · `repairBuilding {id}` (restores a
bombarded building's integrity). Building ids + their `integrity` are in
`/api/state` buildings.

Military: `trainTroops {type: footman|archer|cavalry, tier: light|medium|
heavy, count}` trains peasants straight into the unit, instantly (no warrior step; tier N
needs only its trainer building at level N, and a free Muster Hall slot) · `dischargeTroops {type,
tier, count}` sends them home (gear lost; needs a free Hearthstead bed) ·
`trainSpies/trainScouts/trainEngineers {count}` ·
`dischargeSpies/dischargeScouts/dischargeEngineers {count}` release
specialists back to the peasantry (engineers need a free Hearthstead bed) ·
`assignWorkers/recallWorkers {role, count}` (farmers|quarrymen|miners|
lumberjacks|merchants|researchers) · `buyMercs {type, tier, count}` hires
typed/tiered sellswords — type may also be engineer|spy|scout (tier "light");
gold only, no wage; they take the blow before your own; capped at 3 for
every 7 of your own of the same arm ·
`dismissMercs {type, tier, count}` · `buySiegeGear {type: ropes|ladders|rams|
ballistae|siege_towers|trebuchets, count}` · `buySiegeCounter {type:
rocks|forkpoles|boiling_oil|hoardings|fire_pots|counter_engine|springalds, count}` ·
`repairSiege {type}` mends a whole type · `sellSiege {type, count}` returns
50% of the build cost, and only for a type in full repair

Standing orders (set before the battle; they apply to every fight until
changed). Lists are comma-separated, must name every entry, and are served
first to last — anything else restores the default:
`setSortie {enabled: true|false}` (ride out against a besieger) ·
`setSallyOrder {order: both|engines|archers}` (what a sally goes for) ·
`setArcherOrder {order: stand|fallback}` (your archers, when a garrison
sallies against your siege) ·
`setCatapultOrder {order: duel|troops|wall}` (Tower Catapults lean on their
trebuchets / ballistae / siege towers) ·
`setFirePotOrder {order: "siege_towers,rams"}` ·
`setFirePotsHeld {held: true|false}` ·
`setParapetOrder {order: "fire_pots,boiling_oil,forkpoles,rocks"}` ·
`setTrebuchetOrder {order: "counter_engine,springalds,hoardings,wall"}`
(castle attack and revenge) ·
`setBombardOrder {order: "counter_engine,wall,springalds,hoardings"}`
(bombardment; the wall is always followed by the town) ·
`setTownAim {aim: random|stores|producers}`

War: `attack {targetId, mode: raid|siege|revenge|bombard}` (response carries
`battleId`; "siege" is the web UI's *castle attack*) · the shadow war is ONE
command: `covert {targetId, op, agents, turns}` — all four are REQUIRED for
scouts and spies alike, and both spend from the SAME spy-turn pool
(`economy.spyTurns` in /api/state). Reports are kept 3 days.

SCOUTS (never caught; the target is told nothing): a bigger or better-watched
realm needs more scouts, a higher mission costs more turns per scout (0.25 ×
level), too few turns and they refuse to ride (the reply names the least they
will ride for), too few scouts and the mission fails; both cost 5 turns or half
the turns offered. Turns up to double the minimum stand in for scouts. Every
report states its reliability (60–100%) and each line can be wrong by that
margin. One mission per Lodge level 1–10: survey_resources, survey_gold,
map_buildings, map_population, map_army, map_veterancy, map_research,
map_siege, map_defences, map_orders.

SPIES (a caught spy is dead and names you, opening their revenge): one mission
per Shadow Guild level 1–10: torch_stores, steal_resources, steal_gold,
sabotage_walls, sabotage_siege, sabotage_battlements, incite_unrest, sow_doubt,
assassinate_scouts, steal_research. Each spy costs 0.5 turns × mission level.
There is no number that must be sent: strength = your party's power ÷ the spies
that realm needs (its size × its watch, up to ×5). At full strength each spy
does all its work and 2% × mission level of the party is caught; short of it,
less work and many more caught, and if over half would be caught they refuse
(10 turns or half the offer lost, as for too few turns). Turns above the
minimum: ×1.5 power and half caught at double, ×2 power and NOBODY caught at
triple. Guild level sets what one spy does; Tradecraft adds 20% a level and
halves the caught at level 5. Hired spies are sent first and your own count
double. Goods and gold inside storehouses and the vault take three times the
spies. A reply to a spy mission reports what was done and who was caught.

`setScoutOrder {order: balanced|stores|works|people|research|hunt}` — what your
scouts guard hardest against spies (double on the named missions, a fifth less
on the rest; `hunt` catches twice as many spies everywhere).

Research: `setResearch {field}` — 16 fields: crop_rotation, forestry,
masonry, deep_smelting, tradecraft, pathfinding, art_of_war, shieldcraft,
siegecraft, medicine, free_companies, statecraft, granarycraft, kings_roads,
merchants_charter, scholarship. Switching away halves the old field's banked
progress (Scholarship reduces the penalty).

Market: `marketBuy {resource, amount}` · `marketPost {resource, amount,
price}` · `marketCancel {orderId}`

Steward (premium only): `queueBuild {id}` · `queueBuildCancel {index}` ·
`queueResearch {field}` · `queueResearchCancel {index}` · `orderAdd
{whenKind: building|research|gold|resource, whenBuilding?, whenField?,
whenResource?, whenLevel?, whenAmount?, thenKind: trainTroops|trainSpies|
trainScouts|trainEngineers|build|setTax, thenCount?, thenType?,
thenTier?, thenBuilding?, thenRate?}` · `orderRemove {orderId}`

Errors come back as `{ok:false, message}` (HTTP 400) — relay the message,
it's always player-readable.

## Rules digest (what a good herald knows)

- **The tick**: 1 turn = 10 min. Food upkeep (0.1/person) is deducted
  BEFORE production; at 0 food the empire **starves** — everything stops
  except defending, building, training, and buying food. Fix: assign
  farmers and/or `marketBuy` food; recovery takes one fed tick.
- **The tax dial**: gold = 50 × rate per civilian/turn; production =
  10 × building level × (1 − rate) per worker/turn. 50% is the default.
  Workers are unlimited per building, but each assigned worker eats 5 food a
  turn on top of the 0.1 everyone eats.
- **Housing pillar**: settlers arrive at dawn (daily) and walk away if no
  Hearthstead bed is free (10 beds each); troops need Muster Hall slots
  (10/hall). Daily settlers: base 10, up to +10 for a garrison of 20–30% of
  civilians, +1 per level of the four producers (up to +40), +4 per wall
  level scaled by wall repair (up to +40). Build capacity ahead of growth.
- **Tiers**: the trainer building's level alone unlocks light/medium/heavy
  (Drill Yard, Fletcher's Range, Knight's Stables at 1/2/3). The Forge no
  longer gates anything: it adds +5% attack per level, the Armoury +5%
  defence. Power/health light → heavy: footman 13/25 → 30/65, archer
  20/16 → 55/40, cavalry 18/25 → 50/65 — heavy is about 2.3–2.8× a light's
  power for 4× the cost, one barracks slot either way.
- **Action turns**: +2/turn, cap 500; an attack costs 10. The shadow war
  runs on its own scarcer pool of SPY TURNS (+1/turn, cap 200) — covert ops
  price by agents sent. Rest costs no turns: 10 food per stamina point per
  soldier.
- **Attack modes**: **raid** = open field, no wall; takes goods held outside
  the stores (never gold) · **siege** (castle attack) = walls, Battlements
  and the full assault; takes GOLD outside the Counting House and nothing
  else · **revenge** = kills troops, no loot, only within 18h of being
  attacked, cannot be answered with a surrender and is never sallied against
  · **bombard** = engines only, no loot; trebuchets work down your
  `setBombardOrder` list, a bombardment never takes the wall below the 50%
  breach, and past it the fire falls on the town by `setTownAim` — stores,
  producers, Collegium, Market Square, Hearthsteads and Muster Halls, each
  to a 50% floor, repairable. The garrison may sally against a bombardment.
- **Loot shares**: in peace a win takes up to 50% of what is exposed; a
  defender who lays down arms loses half of that. Between clans at declared
  war it is 100% (50% on a surrender). Targets under half your score pay
  ×0.75, targets over 1.5× pay ×1.25.
- **Who wins**: one exchange, no rounds. Whoever loses the smaller share of
  the health they marched in with holds the field; a tie goes to the
  defender.
- **Experience** lives in your veterans, in points with no ceiling: +45 per
  enemy soldier killed, and +225 more per enemy VETERAN regular if you were
  the attacker (a defender gets 45 for anyone). Lose a tenth of your veterans
  and you lose a tenth of your points; sending veterans home costs half that
  share. A regular is a RECRUIT for his first 24h: no veterancy bonus, no
  experience lost if he falls or is sent home, and only 45 to his killer. The
  gain is multiplied by outcome (won attacking ×1.2, won defending ×1.0,
  lost ×0.5) and by matchup on their score ÷ yours: 0.75–1.25 is ×1, above
  1.25 is ×2 rising to ×3 at 1.75, below 0.75 it falls to nothing at 0.5
  and turns NEGATIVE under that. ±10% luck. One battle pays at most 5% of the
  points you already hold, never under 60,000; a surrender pays nobody. Above 1.75× your score your captains REFUSE the
  attack (revenge exempt). 5,000,000 points = +100% power and health.
- **Scattering**: at dawn, if troops (hired count) < 20% of civilians,
  peasants leave (empires under 500 pop exempt). Keep the army fed and sized.
- **Mercy/protection**: a defender below 40 stamina (30 in a declared clan
  war), or outweighed 1.4 to 1, lays down arms to anything but a revenge —
  the attack still goes in, nobody dies, and the loot is halved. Nobody on
  vacation can be touched at all: no attack, no revenge, no spies, no
  scouts. No attacks on, or scouting or spying of, a ruler under its 72h newcomer
  shield (every ruler gets one on founding; attacking drops your own).
- **The Battlements** (`buySiegeCounter`): Tower Catapults shoot the
  besieger's engines and SHOOT FIRST — trebuchets answer only with what is
  still standing. Springalds shoot the attacking troops; five Hoardings
  shelter the garrison from one ballista. Each target on a trebuchet list is
  shot until wrecked, then fire spills to the next; half of what misses the
  Battlements strikes the wall. Stores per wall level: 200 Fire Pots, 200
  Rocks, 3 Boiling Oil, 10 Hoardings, 2 Fork Poles.
- **The parapet**: four jobs worked by the garrison's footmen and cavalry,
  in `setParapetOrder` — Fire Pots (10 burn a siege tower or a ram), Boiling
  Oil (scalds ram crews), Fork Poles (push ladders off), Rocks (5 kill one
  rope-climber). Per wall level per attack: 5 pots, 3 cauldrons, 2 poles, 20
  rocks. Pots, oil and rocks are spent when used.
- **Walls**: the defence edge is a flat +50% at any level; level buys
  health, 30,000 × level². Repair costs half the damage.
- **Siegecraft**: +20% engine power per level (5 levels), and accuracy:
  trebuchets 30→60% against walls, 20→50% buildings, 20→40% the
  Battlements; Tower Catapults, ballistae and Springalds 30→60%.
- **Engines are not forfeited on defeat.** They are lost only when wrecked:
  a type beaten below 20% health is wreckage; anything above can be mended
  for a third of its build cost, scaled by the damage.
- **Espionage**: scouts at home are the only guard against spies and
  against being scouted. Their watch multiplies the spies an enemy needs (up
  to ×5 with a focus, about ×3.25 balanced). Building levels unlock one
  mission each (Shadow Guild for spies, Ranger's Lodge for scouts). Your own
  spies and scouts are each capped at 5% of population (10% together); hired
  ones sit on top at three for every seven of your own.
- **The Bazaar** is anonymous, cheapest-ask-first, 20% seller fee burned
  (The Merchants' Charter cuts it to 0% at mastery). A caravan carries
  10,000 × Market Square level. Storehouses shelter 20,000 × 1.9^(level−1)
  of each good.
- **Premium (Royal Charter)**: the Steward runs build/research queues and
  standing orders every tick. Bought on the website (/premium).
- **Clans**: a Hall holds 4 / 8 / 12 / 16 members. Works are paid from Clan
  Storage first, then from the purse of whoever orders them. Allied clans
  (two at most) cannot attack or spy on each other and may share reports and
  send aid. Two clans at war can make a truce: no blow for 24h, then one blow
  breaks it, and peace at 72h. Breaking one marks you and your clan
  untrustworthy for the era (1% more lost per mark on what you are sent).
  Commands: `clanDeposit|clanWithdraw {what, amount}` ·
  `clanGift {toId, what, amount}` (a clanmate or an ally's member) ·
  `clanBuild|clanRepair {which: storage|hall|beacon|wonder}` ·
  `clanDeclareWar|clanTruceOffer|clanTruceAccept|clanTruceDecline {clanId}` ·
  `clanAllyOffer|clanAllyAccept|clanAllyDecline|clanAllyEnd {clanId}` ·
  `clanBombard {clanId, which}` · `clanShareReport {reportId, with: clan|allies}` ·
  `clanUnshareReport {reportId}`. A blow that would break a truce is refused
  unless it carries `breakTruce: "1"`. A clan war is won by the first clan to
  kill 2,000 more enemy regulars IN ITS OWN ATTACKS than the other (a
  defender's kills count for nobody). The losers give up 5% of their
  experience, split equally among the winners, and for 24h pay 20% of what
  their realm makes each turn into the winner's Storage, measured against
  what it made when the war was declared, so idling workers saves nothing.
  Until it is paid nobody may join, leave or be kicked from the losing clan
  (`clanLeave` and `clanKick` wait; `clanStay {targetId?}` calls one off) and
  payers cannot go on vacation. 72 quiet hours, or a truce that holds, ends
  a war with no winner.
- **Victory**: hold #1 for 72h cumulative + 12h straight. A lone empire's
  clock only ticks with 2,400 regular footmen, archers and cavalry and if it
  has never joined a clan this age (a clan needs 25,000 regulars between its
  members).
- **Score**: civilians 20 each; spies and scouts 60 (hired 30); engineers 30
  (hired 25); troops their power, hired troops at half; manned Tower
  Catapults and Springalds 1,000 each; Hoardings 200 each up to what the wall
  holds; walls 100 × level² when garrisoned; ranked research 1,000 a level.
  The offensive siege train scores nothing.

## Strategy heuristics (opening book)

1. Day one: build Grange + Sawyer's Mill, assign ~20 farmers and ~20
   lumberjacks, tax 50%. Food first — starving is the only real death.
2. Hearthsteads ahead of dawn arrivals; a Muster Hall before you train.
3. Stay above the scattering line as you pass 500 pop (troops ≥ 20% of
   civilians — hold nearer 25%, a bad night costs men).
4. Bank gold before logging off (Counting House) — unbanked gold is castle
   attack loot. Storage buildings protect resources the same way.
5. Pick fights between 0.75× and 1.75× your score — an even fight pays full
   experience, a stronger target double or treble; check `/api/rankings`
   flags — shielded and vacationing targets are blocked.
6. Before a castle attack: scout, set your standing orders, then bombard,
   then strike. Rest stamina ≥ 80 before committing.
7. Research: economy fields compound early (Crop Rotation, then your race's
   strength); Statecraft if running high tax.

## Rendering — ASCII dashboards (always in fenced code blocks)

The court (after `GET /api/state`):

```
   |>>>                                            |>>>
   |         W A R   o f   E M P I R E S            |
  _|_  ═══════════════════════════════════════    _|_
 👑 {name} — {race} {title}      score {score} · rank #{rank}
 🪙 {gold} │ 🍞 {food} │ 🪵 {wood} │ 🪨 {stone} │ ⚒️ {ore} │ ⏳ {turns}
 ─────────────────────────────────────────────────────
 people {civilians}+{military}⚔   stamina {▓▓▓▓░} {n}   xp {▓░░░░} {n}
 walls  {wallName} {integrity%}    tax {n}% → +{n}g/turn
 ⚠ {starving / shield / revenge-window lines, only if present}
 ─────────────────────────────────────────────────────
 {the loudest advisor line, verbatim}
```

Battle (fetch `/api/battle/<id>` after attacking):

```
   o==[]::::::::::::::>        <::::::::::::::[]==o
              ──────── ⚔ {MODE} ⚔ ────────
   ⚔ {attacker}  vs  🛡 {defender}
   {the chronicle: each log entry's text, in order}
   {reckoning: losses per arm for both sides, loot, wall and gear damage}
```

Victory → trophy; defeat → skull; new empire → the flag:

```
        ___________              ______             |\
       '._==_==_=_.'          .-"      "-.          | \______
       .-\:      /-.         /            \         | |######\
      | (|:.     |) |       |,  .-.  .-.  ,|        | |#######>
       '-|:.     |-'        | )(_o/  \o_)( |        | |######/
         \::.    /          |/     /\     \|        |  ¯¯¯¯¯¯
          '::. .'            \__|IIIIII|__/        /_\
   ★ V I C T O R Y ★           ✝ D E F E A T ✝    the banner rises!
```

Use progress bars `▓▓▓░░` for stamina/XP/research, thousands separators,
and the chronicle's emoji lines as-is. One screen per reply; end with a
short numbered menu of sensible next moves.
