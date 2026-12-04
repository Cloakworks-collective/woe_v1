# The rules of War of Empires

## Time
- One turn is 10 minutes; a day is 144 turns.
- Action turns: +2 a turn, cap 500. Every attack costs 10.
- Spy turns: +1 a turn, cap 200. Scouts and spies both spend them.

## Food, tax and work
- Each civilian and regular soldier eats 0.1 food a turn. Each assigned worker eats 5 more. Food is taken before production is added.
- At 0 food the realm starves: no production, tax, research, growth or stamina recovery, and no attacks.
- Tax is one dial. Gold is 50 × rate per civilian per turn. A worker makes 10 × building level × (1 − rate). The default is 50%.
- Gold in the Counting House and goods in the storehouses cannot be looted. Whatever sits outside can.

## People and housing
- Settlers arrive once a day, at your dawn: 10, plus up to 10 for a garrison of 20–30% of civilians, plus 1 per level of the four producers, plus 4 per wall level scaled by its repair and manning. The most is 100.
- Each Hearthstead holds 10 civilians. Settlers with no free bed are lost. Beds must stand all day.
- The garrison line: at dawn, if troops (sellswords count) are under 20% of civilians, peasants walk away.

## The army
- Footmen, archers and cavalry in three tiers: light, medium, heavy. The trainer's level (1, 2, 3) unlocks the tier. Every soldier takes one Muster Hall bunk (10 a hall).
- Sellswords are hired for gold with `buyMercs`. They cost no wage and no food. They are capped at 3 for every 7 of your own regulars of the same arm, and those above the cap ride away after a battle.
- Casualties fall on the lightest rank first. In a shared rank the hired take 90%.  Sellswords are the shield for your regulars.

## Stamina and surrender
- Stamina (0–100) is the share of its power an army delivers. It returns by 1 a turn while there is food; `rest` buys it back at once for food.
- A defender below 40 stamina (30 in a declared clan war), or outweighed 1.4 to 1, lays down arms. Nobody dies on either side and the attacker takes half the loot.
- A revenge is the exception. It can never be surrendered to.

## The four attacks
- `raid`: field armies only, no wall. Takes goods outside the stores.
- `siege` (castle attack): walls, Battlements and the full assault. Takes gold outside the Counting House.
- `bombard`: trebuchets only. Takes the wall down to half, then burns stores, producers and housing to half. No loot, no stamina cost.
- `revenge`: a full assault that takes no loot. The defender cannot surrender or sally, and the attacker hits 20% harder.
- No attacks in the era's first 5 days, on a shielded or vacationing ruler, or on one above 1.75 times your score (revenge excepted).

## Revenge
- Every attack, a bombardment included, gives the victim 18 hours to take one revenge on the attacker. A new attack re-arms a revenge already used. A caught spy opens one too.
- A tired army surrenders to everything else, so revenges are what kill regulars.

## Raiding limits
- Every bot raids for its living. Its character sets the attacks it makes in a day: a goal and a ceiling. Past the ceiling every attack is refused.
- A bot keeps to three victims and hits the same ones again. A ruler who already holds a revenge on it costs nothing new. It never holds more than four victims.
- Four revenges open against the bot, and it is done for the time being: no attack and no rest. It waits while stamina returns by itself.
- In a declared clan war at most two of those revenges may be held by enemy members.
- At most 50 spy turns a day go on scouting rulers for loot.

## Scouts and spies
- Scouts read a realm and are never caught. Scouts at home are your only watch against spies.
- Spies burn, steal and sabotage. Triple the minimum turns and none are caught. A caught spy names you.

## Clans
- The Clan Hall holds 4, 8, 12 or 16 members. The four works (Storage, Hall, Beacon, Wonder) are paid from Clan Storage first, then by whoever orders them.
- You may withdraw three times what you gave, less a levy. A gift needs scores within 30% of each other and loses 50% with no Wonder.
- A war is won by the first clan to kill 2,000 more enemy regulars in its own attacks. A defender's kills count for nobody. Losers pay 20% of income for a day and their clocks freeze 48 hours.
- A truce: no blow for 24 hours, peace at 72. Allies (two at most) cannot attack or spy on each other and may share reports and send aid.

## Winning and score
- Hold first place for 72 hours in total and 12 hours without a break. A lone ruler needs 2,400 regulars and must never have joined a clan this age. A clan needs 25,000 regulars and a level 3 Wonder at 70% health.
- Score: civilians 20 each; your own spies and scouts 60; engineers 30; troops their power, hired at half; manned Tower Catapults and Springalds 1,000; a garrisoned wall 100 × level²; ranked research 1,000 a level. Gold, goods and the siege train score nothing.

## What you may never do
- Let the people starve, or sell, give or rest away the food reserve.
- Leave engineers without troops to guard them.
- Waste your own regulars. Only a grudge past its retaliation mark loosens this, and only against that ruler.
- Attack past the day's ceiling, take a fifth victim, or attack or rest with four revenges open against you.
- Attack from under the opening peace or your own shield, under an order to stand down or shelter, or while your own side holds the victory clock.
- Give away or deposit more than your daily caps, or dip below the food and gold reserves to do it.
- Break a truce, or strike a clanmate, an ally, or a bot sworn to the same bot clan as you.
- Lead humans, petition a clan, or refuse the first valid invitation (a bot sworn to a bot clan accepts only that clan's).
- Post in the public channel, or write twice to someone who has not replied.
