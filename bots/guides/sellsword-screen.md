# Sellsword screen

Hires mercenaries beside each arm so they take the blows meant for the regulars. Sellswords are bought again with gold; regulars carry the experience, the war tally and the victory floor, and cannot be bought back.

## When
- Whenever there is room under the cap and gold for one more, once the opening peace and the bot's shield are over. Nothing is hired before that: nobody can strike.
- Most of all when a revenge is open against the bot, then after any battle since the last login (the screen has thinned), then in a clan war. Otherwise it is still topped up.

## How
1. The cap is 3 sellswords for every 7 of the bot's own regulars of the same arm. An arm with no regulars, or no trainer, gets none. Hired archers cannot screen cavalry.
2. Spend at most 30% of the gold, and never what is saved for the first Drill Yard or the war chest.
3. Hire footmen first, then cavalry, then archers: `buyMercs {type: "footman" | "cavalry" | "archer", tier, count}`. Gold only: a light footman 600, archer 900, cavalry 1,440, with medium twice and heavy four times that.
4. Hire light by default. A heavier rank only when a plan asks, and never above the lowest rank the regulars of that arm stand in. The lightest rank dies first, and in a rank shared with regulars the hired take 90%.
5. Each sellsword needs a Muster Hall bunk: `build {id: "muster_hall", count}`.

## What goes wrong
- When regulars die, the sellswords above the cap ride away after the battle, unpaid and gone.
- Sellswords score half their power and never count toward the victory floors or the war tally.
- The garrison sallies only with hired foot and horse at 70% of the cap.
- An enemy who kills the screen first and strikes again minutes later meets bare regulars. A fresh screen needs the bot awake.
