# Sellsword screen

Hires mercenaries beside each arm so they take the blows meant for the regulars. Sellswords are bought again with gold; regulars carry the experience, the war tally and the victory floor, and cannot be bought back.

## When
- Before any battle the bot expects to fight, and above all before a revenge lands on it.
- After every battle, since the screen has thinned.
- It is a mistake to pay for a screen when the garrison will yield anyway: a surrender kills nobody.

## How
1. The cap is 3 sellswords for every 7 of the bot's own regulars of the same arm. Hired archers cannot screen cavalry.
2. Hire: `buyMercs {type: "footman" | "archer" | "cavalry", tier, count}`. Gold only: a light footman 600, archer 900, cavalry 1,440, with medium twice and heavy four times that. The tier needs the same trainer level as a regular.
3. Choose the tier by the casualty rule. The lightest rank dies first. In a rank shared with regulars the hired take 90%. Hire at the regulars' lowest rank or below it; a hired rank below the regulars is a complete shield until it is dead.
4. Each sellsword needs a Muster Hall bunk: `build {id: "muster_hall"}`.
5. After each battle read the losses and hire back to the cap.

## What goes wrong
- When regulars die, the sellswords above the cap ride away after the battle, unpaid and gone.
- Sellswords score half their power and never count toward the victory floors or the war tally.
- The garrison sallies only with hired foot and horse at 70% of the cap.
- An enemy who kills the screen first and strikes again minutes later meets bare regulars. A fresh screen needs the bot awake.

