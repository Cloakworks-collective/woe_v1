// Human-readable explanations surfaced as tooltips across the UI. Written in
// plain English with a little game flair — no bare acronyms.

import { WAR_FOUNDRY_LADDER, type BuildingId } from "./buildings";
import type { ResearchField } from "./research";
import {
  CARAVAN_CAPACITY_PER_MARKET_LEVEL,
  EFFECT_PER_LEVEL,
  KINGS_ROADS,
  MARKET_FEE,
  MEDICINE,
  SCOUTING,
  MARKET_RECALL_LOSS,
  MAX_BUILDING_LEVEL,
  MAX_FIELD_LEVEL,
  MAX_TIERED_LEVEL,
  HOUSING_PER_HEARTHSTEAD,
  TROOPS_PER_MUSTER_HALL,
  TIER_COST_MULT,
  TRAINER_LEVEL_FOR_TIER,
  WARWORKS_BONUS_PER_LEVEL,
  WALL_REPAIR_COST_FACTOR,
  VACATION_TAX_FACTOR,
  VACATION_PRODUCTION_FACTOR,
  VACATION_RESEARCH_FACTOR,
  VACATION_DAYS_PER_ERA,
  VACATION_REATTACK_COOLDOWN_TICKS,
  VACATION_RETURN_SHIELD_MIN_TICKS,
  VACATION_RETURN_SHIELD_TICKS,
  SCORE,
  MERCHANTS_CHARTER,
  RESEARCH_EFFECT_PER_LEVEL,
  POP_GROWTH,
  SCATTERING,
  SCHOLARSHIP,
  TICKS_PER_HOUR,
} from "./balance";
import {
  ALLIANCE,
  CLAN_BEACON,
  CLAN_BUILDING_HEALTH_MULTIPLE,
  CLAN_REPAIR_COST_FACTOR,
  CLAN_REVENGES_PER_BOMBARD,
  CHURN,
  WITHDRAW_MULTIPLE,
  WONDER_REQUIRES_STORAGE,
  CLAN_STORAGE,
  ACTION_TURNS,
  CLAN_TAX,
  HALL,
  TRUCE,
  TRUST,
  WONDER_CLOCK_MIN_HEALTH,
  WONDER_DISCOUNT_PER_LEVEL,
  WONDER_RESEARCH_DISCOUNT_PER_LEVEL,
  WAR,
} from "./balance";
import { clanStorageHolds } from "./clans";
import {
  BOMBARD_INTENSITY,
  BUILDING_INTEGRITY_FLOOR,
  CASUALTY_SPLIT,
  ENGINEER_RISK,
  HEARTHSWORN,
  LOOT,
  REVENGE_WINDOW_HOURS,
  SIEGE_ACCURACY,
  STAMINA,
  WALL_EDGE,
} from "./battleBalance";
import { COVERT_CAPS, COVERT_OPS, ENGINEER_CAP, REGULAR_SPY_POWER, SIEGE_STOCK_RATIO, SPYING } from "./covertBalance";
import {
  caravanDeliveryTurnsAt,
  goldShelterAtLevel,
  researchOutputAtLevel,
  storageShelterAtLevel,
  wallHealthAtLevel,
  workerOutputAtLevel,
} from "./derived";
import { rebuiltOnRules } from "./rules";

/** Whole-percent helper for the copy below — every figure here is interpolated
 *  from the constant that governs it, so a retune moves the words with it. */
const pct = (n: number) => `${Math.round(n * 100)}%`;
/** 250,000 → "250K"; 2,500,000 → "2.5M". */
const compactN = (n: number) => (n >= 1_000_000 ? `${n / 1_000_000}M` : `${n / 1000}K`);
const num = (n: number) => n.toLocaleString("en-US");
/** "20% → 50%" for one of Siegecraft's accuracy bands. */
const band = (b: { from: number; to: number }) => `${pct(b.from)} → ${pct(b.to)}`;
/** 2 → "2 times", 2.5 → "2.5 times". */
const times = (n: number) => `${Math.round(n * 100) / 100} times`;
/** ["4", "7", "10"] → "4, 7 and 10". */
const listed = (xs: (string | number)[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : `${xs[0] ?? ""}`);
/** What one more level multiplies a shelter curve by (1.9). */
const perLevelGrowth = (at: (level: number) => number) => Math.round((at(2) / at(1)) * 100) / 100;
/** Ticks → whole hours. */
const hours = (ticks: number) => ticks / TICKS_PER_HOUR;
/** The multiple of the least turns at which patience takes the share of spies
 *  caught to nothing (see spyPatience in lib/engine/spying.ts). */
const NOBODY_CAUGHT_AT = () => 1 + 1 / SPYING.PATIENCE.DEATHS;
/** "60 points, 2 times an engineer, and a hired one 30" — said for spies and scouts alike. */
const AGENT_SCORE = () => `scores ${SCORE.PER_AGENT} points, ${times(SCORE.PER_AGENT / SCORE.PER_ENGINEER)} an engineer, and a hired one ${SCORE.PER_MERC_AGENT}`;
/** Storage levels the Wonder's levels need, in order. */
const WONDER_STORAGE = () => listed(Object.values(WONDER_REQUIRES_STORAGE));
const WONDER_LEVELS = () => listed(Object.keys(WONDER_REQUIRES_STORAGE));
/** Engine Yard levels that unlock the two heaviest throwers. */
const TREBUCHET_YARD_LEVEL = () => WAR_FOUNDRY_LADDER.find((s) => s.gearKey === "trebuchets")?.level ?? MAX_BUILDING_LEVEL;
const TOWER_CATAPULT_YARD_LEVEL = () => WAR_FOUNDRY_LADDER.find((s) => s.counters === "trebuchets")?.level ?? MAX_BUILDING_LEVEL;
const FIRST_YARD_LEVEL = () => Math.min(...WAR_FOUNDRY_LADDER.map((s) => s.level));
/** What a mastered field adds, against what a maxed Forge or Armoury does. */
const FIELD_OVER_WARWORKS = () => (EFFECT_PER_LEVEL * MAX_FIELD_LEVEL) / (WARWORKS_BONUS_PER_LEVEL * MAX_BUILDING_LEVEL);
/** What a worker makes per turn across a producer's levels. */
const WORKER_RANGE = `${num(workerOutputAtLevel(1))}/turn at level 1 up to ${num(workerOutputAtLevel(MAX_BUILDING_LEVEL))} at level ${MAX_BUILDING_LEVEL}`;
/** How a storehouse's shelter grows, said once for all four. */
const shelterLine = (good: string) =>
  `It shelters ${num(storageShelterAtLevel(1))} ${good} at level 1 and nearly doubles with every level (×${perLevelGrowth(storageShelterAtLevel)})`;

export const UNIT_INFO: Record<string, { title: string; tip: string }> = rebuiltOnRules(() => ({
  footman: {
    title: "Footman",
    tip: "Sword-and-shield infantry — the dependable backbone of any army. Balanced in attack and defence, they clash last in the melee. Cheap, sturdy, and quick to replace; a wall of footmen wins most fair fights.",
  },
  archer: {
    title: "Archer",
    tip: "Bowmen who loose their volleys before the melee, spreading damage across the whole enemy line. They hit hard but crumple if reached, so shelter them behind footmen and cavalry.",
  },
  cavalry: {
    title: "Cavalry",
    tip: "Mounted shock troops that charge early, riding down enemy cavalry then footmen. They deal the most damage per soldier of any unit — but the horse is the gold, so a cavalry army is an expensive one.",
  },
  spy: {
    title: "Spy",
    tip: `Sent from the Shadow Guild to burn, steal and break: goods, gold, walls, engines, the peace of a town, its scholars' work and its scouts. They gather no intelligence; that is the scouts' work. You choose the spies and the turns. A bigger or better-watched realm needs more spies for full strength; a thin party does less and loses more, and one that would lose over ${pct(SPYING.DEATHS.REFUSE_ABOVE)} refuses to go. Turns above the least they will go for add power and save lives: at ${times(NOBODY_CAUGHT_AT())} the least, nobody is caught. A party fills from the hired first, and one of your own counts as ${REGULAR_SPY_POWER}. A caught spy is dead, and names you to your victim. On the ladder a spy of your own ${AGENT_SCORE()}.`,
  },
  scout: {
    title: "Scout",
    tip: `The eyes of the realm, and its only guard against spies. Abroad they read rivals from beyond the walls and are never caught. You choose the scouts and the turns: a bigger or better-watched realm needs more scouts, a harder mission costs more turns for each, too few turns and they refuse to ride, and too few scouts brings back a report you cannot trust, or nothing. At home every scout you keep is on watch without being ordered: they make your realm harder to scout, make enemy spies need larger parties and lose more people, and a standing order sets what they guard hardest. On the ladder a scout of your own ${AGENT_SCORE()}.`,
  },
  engineer: {
    title: "Siege Engineer",
    tip: `The crews that work your war machines — a trebuchet without engineers is just firewood, and the heaviest engines are crewed first. You may raise one for every ${Math.round(1 / ENGINEER_CAP)} regulars in your battle line, and hire more on top. They are in danger in two ways: when enemy fire takes ${pct(ENGINEER_RISK.TRIGGER)} of the health off a kind of engine, ${Math.round(ENGINEER_RISK.CHANCE.min * 100)}–${pct(ENGINEER_RISK.CHANCE.max)} of the crews manning it are killed (${times(ENGINEER_RISK.UNCOVERED)} that with no army around them), and when a sortie reaches the siege lines they fight and die as light footmen. THE YARD IS BOUNDED BY THEM — you may keep only ${times(SIEGE_STOCK_RATIO)} the engines your crews can actually man, counted apart for the Siege Train and the Wall Engines. Rocks, Fork Poles, Fire Pots, Boiling Oil and Hoardings need no engineers at all.`,
  },
  mercenary: {
    title: "Mercenary",
    tip: `Rented sellswords — hired in the same arms and tiers as your own troops (a heavy-cavalry sellsword needs Knights' Stables ${TRAINER_LEVEL_FOR_TIER.heavy}, just like the real thing). They cost only gold and no peasants, and they die first: a blow kills the cheapest rank of an arm before it touches the next, so sellswords in a cheaper rank shield your own completely, and sellswords in the SAME rank take ${pct(CASUALTY_SPLIT.MERC_SHARE)} of what lands there. They hit exactly as your own of that arm and rank do — race, veterancy and all — but they are not hearthsworn: it takes ${times(HEARTHSWORN.RESOLVE)} the killing to bring down one of your own people, who fight beside their neighbours, and nobody drags a fallen sellsword back behind the shields. They draw NO wage — hiring is a one-time price and the contract is bought outright — but they need barracks beds like anyone else, and are capped against your OWN troops of that same arm. Lose those regulars and the sellswords who can no longer be commanded are paid off and ride away, so killing your regulars costs an enemy more than the bodies.`,
  },
}));

export const TIER_INFO: Record<string, string> = rebuiltOnRules(() => ({
  light: "Light gear — the starter kit: cheapest to make, and the least power and health. Every troop begins here.",
  medium: `Medium gear — ${times(TIER_COST_MULT.medium)} the cost of light for about one-and-a-half times the power and rather more health. Needs its trainer at level ${TRAINER_LEVEL_FOR_TIER.medium}.`,
  heavy: `Heavy gear — ${times(TIER_COST_MULT.heavy)} the cost of light for roughly two and a half times the power and health. A heavy soldier still fills a single barracks bed, so heavy armies pack more punch into the same space. Needs its trainer at level ${TRAINER_LEVEL_FOR_TIER.heavy}.`,
}));

export const ATTACK_MODE_INFO: Record<string, { title: string; tip: string }> = rebuiltOnRules(() => ({
  raid: {
    title: "Raid",
    tip: `A lightning strike in the open field — no walls, no siege engines, just army against army. The victor carts off a share of the goods the enemy left lying outside their storehouses (never gold): a rolled share of at most ${pct(LOOT.PEACE_CEILING)} in peace, and everything in a clan war. A much weaker target pays less, and a garrison that yields loses ${pct(LOOT.YIELD_FACTOR)} as much. Fast, cheap, and the everyday way to bleed a rival.`,
  },
  siege: {
    title: "Castle Attack (Siege)",
    tip: "The full assault: the engine duel, then the walls, then one exchange down the line — archers, cavalry, footmen, and the ram crews joining once the gate gives. Whoever lost the smaller share of the health they marched in with carries the field. Win and you plunder the gold outside their vault — gold only. Goods a bombardment cracked loose are for a raid to carry off. This is how you take real wealth.",
  },
  revenge: {
    title: "Revenge",
    tip: `A grudge-strike, open only for ${REVENGE_WINDOW_HOURS} hours after someone hits you. It ignores their exhaustion and the 'too strong to attack' rule — and, alone among attacks, it gives them no chance to yield. The payment is dead soldiers, and killing their regulars is the worst wound you can deal, dragging their ranking down for days.`,
  },
  bombard: {
    title: "Bombard",
    tip: `A pure artillery duel — your trebuchets against their Tower Catapults, so nobody is stripped afterwards. No soldiers fight unless the garrison rides out at a gun-line your army cannot cover. One exchange like any attack, but it lands with ${times(BOMBARD_INTENSITY)} the weight. Your trebuchets follow a list of targets you rank yourself — by default the Tower Catapults, then the wall down to the breach, then the town behind it, all in the same bombardment. In the town the fire cracks storehouses (their goods tumble outside), workshops (production slows), even the Collegium (research crawls); you cannot pick the building, but you can lean the fire toward Storehouses or Producers. It takes no loot. The softening blow before a raid or a Castle Attack.`,
  },
}));

export const ACTION_INFO: Record<string, string> = rebuiltOnRules(() => ({
  tax: "The tax dial, from 0% to 100%. Crank it up and gold pours in while your workers down tools; ease it off and production surges while the treasury dries up. 50% is the balanced middle — high tax is a war chest, low tax is a rebuilding sprint.",
  vacation:
    `Step away from the age entirely and become untouchable — no attack, no revenge, no ranger, no spy reaches you — a shelter for when you're outmatched, not a habit. This is not the same as yielding a battle: a yield is decided for you on the field when you're outmatched, and costs you your stores. Vacation is a standing choice, and the cost is steep: you cannot attack, your tax falls to ${pct(VACATION_TAX_FACTOR)}, and your production falls to ${pct(VACATION_PRODUCTION_FACTOR)}. Research is the softer cut — scholars keep working at ${pct(VACATION_RESEARCH_FACTOR)}, and they'll keep at it the whole time you're away so long as there's food on the table (a starving empire studies nothing). Recruitment doesn't drop at all: settlers arrive at the full rate, but only into beds standing empty, so raise extra Hearthsteads before you go or your town fills up and the intake stops. You may spend at most ${VACATION_DAYS_PER_ERA} days on vacation per era, total. You cannot depart while a revenge hangs over you — it queues instead, taking effect once every revenge window against you has closed. Come home whenever you like: an absence of ${hours(VACATION_RETURN_SHIELD_MIN_TICKS)} hours or more earns a ${hours(VACATION_RETURN_SHIELD_TICKS)}-hour shield on your return (a shorter hop earns nothing), and either way your army musters slowly — no fresh attacks for ${hours(VACATION_REATTACK_COOLDOWN_TICKS)} hours, revenge excepted, so you can't duck a siege and immediately swing back.`,
  bank: "Shelter gold and goods in the Counting House and storehouses. Each “Store all” button vaults the most it can hold — safe from raiders and spies. Loose stock left in the open is theirs to take. A bombarded store shelters less (capacity × its integrity) and its overflow spills back out.",
  rest: `Stand the army down to recover. It costs NO action turns — only food, and you buy it by the point: ${STAMINA.REST_FOOD_PER_POINT_PER_TROOP} food per point for every regular and engineer you feed, so a hungry realm rests a small army and a rich one rests a large. Take a single point to cross a threshold, five to shake off a raid, or fill to ${STAMINA.MAX} in one order. Tired troops swing weaker and guard worse, so rest before a hard fight — but a starving empire cannot rest at all.`,
  trainTroops: "Raise idle peasants straight into footmen, archers, or cavalry at the tier you choose — no warrior middle step. A tier needs only the matching trainer at that level, plus a free Muster Hall bed. Instant.",
  discharge: `Send a soldier back to peaceful civilian life — their gear is lost, and it only works if a Hearthstead bed stands empty and you'd stay above the ${pct(SCATTERING.TROOP_RATIO)} guard line. No spare housing, no discharge.`,
  hireMercs: "Hire sellswords in the arms and tiers you can already field (they need the same trainer level as your regulars). Gold only, no peasants, and no ongoing wage — one price and they are yours. They shield the matching regulars by dying first, and are capped against your regular army of that arm.",
  train: "Turn idle peasants into this role. It happens instantly — the only limits are your gold and a free slot in the right building.",
  assign: "Put idle peasants to work in a trade (or type a negative number to call them home). Free and reversible, and a building takes as many workers as you send — its level sets how much each one produces.",
  buildQueue: "Hand this to the Steward (a Royal Charter perk): it will be raised automatically the very moment your treasury can afford it, even while you sleep.",
  repair: `Pay ${pct(WALL_REPAIR_COST_FACTOR)} of the damage in the building's own materials to mend it back to full — restoring its full storage shelter, production, or research along with it.`,
  clanBombard: `War only, and only once the enemy clan's Beacon grace is spent: wheel your trebuchets against one of their works. Storage holds less, the Hall shelters less tax, the Wonder discounts less (and under ${pct(WONDER_CLOCK_MIN_HEALTH)} health holds no victory clock), the Beacon guards less. Costs ${ACTION_TURNS.CLAN_BOMBARD_COST} turns and crewed trebuchets, and cracks health toward a ${pct(BUILDING_INTEGRITY_FLOOR)} floor. A clan work has ${CLAN_BUILDING_HEALTH_MULTIPLE} times the health of a ruler's building, so it takes a clan to break one. The price: their clan holds ${CLAN_REVENGES_PER_BOMBARD} revenges against yours for ${REVENGE_WINDOW_HOURS} hours, to be delivered by any of their members on any of yours.`,
  clanAlliance: `An alliance between two banners: offered by a Leader or Vice, sealed when the other clan's Leader or Vice accepts. Members of allied clans cannot attack or spy on each other. They see each other's online status and last attack, can share scout and spy reports, and can send each other aid. A clan may hold ${ALLIANCE.MAX} alliances. Either side may end one; what is shared stops at once and the bar on striking each other holds for ${ALLIANCE.ENDING_HOURS} more hours. No alliance while revenges are owed between the two, while at war, or within ${ALLIANCE.AFTER_WAR_DAYS} days of a war between them.`,
  clanTruce: `Two clans at war can lay down arms. One Leader or Vice offers, the other accepts. It begins once no revenge is owed between their members; until then no new fight may start. For the first ${TRUCE.HARD_HOURS} hours no blow can land. From then until hour ${TRUCE.TOTAL_HOURS} a blow can land, and the first one ends the truce. If none does, the war is over with no victor. Breaking a truce marks the clan (${TRUST.CLAN_POINTS_PER_BREAK} point) and the ruler who struck (${TRUST.MEMBER_POINTS_PER_BREAK} points), costs the clan its Beacon grace, and bars a new truce for ${TRUCE.AFTER_BREAK_DAYS} days.`,
  clanWarWon: `A clan scores the enemy regulars its members kill in their own attacks; what a defender kills counts for nobody. The first clan ${WAR.NET_REGULAR_KILLS_TO_WIN.toLocaleString("en-US")} ahead wins. Every loser gives up ${pct(WAR.XP_TRANSFER)} of their experience, split equally among the winners, and for ${WAR.TRIBUTE_HOURS} hours pays ${pct(WAR.TRIBUTE_RATE)} of what their realm makes each turn into the winner's Clan Storage. A war that ends in a truce, or with no blow for ${WAR.STALE_HOURS} hours, has no winner.`,
  clanReparations: `For ${WAR.TRIBUTE_HOURS} hours after a war is won, each loser pays ${pct(WAR.TRIBUTE_RATE)} of what their realm makes each turn: tax, and each harvest. The share is measured against what the realm made when the war was declared as well as what it makes now, and whichever is more counts, so idling workers saves nothing. It is taken from loose goods first, then the vault, and goes into the winner's Clan Storage even when that is full. Whoever was in the losing clan in the ${WAR.LOSER_LOOKBACK_HOURS} hours before the defeat pays. Until it ends, nobody may join, leave or be removed from the losing clan, and nobody paying may go on vacation.`,
  clanRepair:
    `Mend a bombarded clan work back to full health, restoring everything it gives. Costs ${pct(CLAN_REPAIR_COST_FACTOR)} of the current level's build cost, scaled by how badly it is cracked. Storage pays first and you make up the rest. Any leadership seat may order it.`,
  clanSetRole:
    `The Leader appoints the roster: one Vice-Leader, and as many Officers as the Hall seats (${HALL.map((h) => h.officers).join(", ")} by Hall level). The Vice may admit members, declare war, make truces and alliances, and pin notices. Officers may build, repair and remove plain members.`,
  clanKick:
    `Remove a member ranked below you from the clan. Like leaving, it forfeits what they gave (it stays in Storage), starts their ${CHURN.REJOIN_COOLDOWN_HOURS}-hour cooldown, and counts toward their per-era departure limit.`,
  clanTransferLead:
    "Pass the leadership to another member. You step down to a plain member — the new leader may re-appoint you. Do this before you leave, since a leader can't abandon a clan that still has members.",
}));

const HALL_CAPS = () => HALL.map((h) => h.memberCap).join(" → ");

/** Clan works — what each building is, what it grants now, and what the next
 *  level buys. `effect(clan)` and `next(clan)` are filled by the page. */
export const CLAN_BUILDING_INFO: Record<"storage" | "hall" | "wonder" | "beacon", { title: string; icon: string; tip: string }> = rebuiltOnRules(() => ({
  storage: {
    title: "Clan Storage",
    icon: "🏦",
    tip: `The shared pool every member gives to and draws from, and what pays for the other works. It holds ${compactN(clanStorageHolds(1, "wood"))} of each resource per level, ${times(CLAN_STORAGE.DEEP_MULTIPLE)} that from level ${CLAN_STORAGE.DEEP_FROM_LEVEL}, and always ${times(CLAN_STORAGE.GOLD_MULTIPLE)} as much gold. A member may take ${times(WITHDRAW_MULTIPLE)} what they have given; ${pct(CLAN_TAX.WITHDRAW)} of a withdrawal is lost on the way, less with a Wonder. A cracked Storage holds less: what is inside stays, but nothing more goes in. Storage ${WONDER_STORAGE()} unlock Wonder ${WONDER_LEVELS()}.`,
  },
  hall: {
    title: "Clan Hall",
    icon: "🏛️",
    tip: `The seat of the clan. Its level sets how many members it holds (${HALL_CAPS()}) and how many Officers it seats, and softens the production penalty every member takes from their own tax rate, from ${pct(HALL[0].taxPenaltyFelt)} of it at Hall ${HALL[0].level} down to ${pct(HALL[HALL.length - 1].taxPenaltyFelt)} at Hall ${HALL[HALL.length - 1].level}. A cracked Hall shelters less until repaired; it still holds as many members.`,
  },
  beacon: {
    title: "Clan Beacon",
    icon: "🔥",
    tip: `The watchfires. Two things. First, a declared war does not turn lethal at once: for a grace period blows against your members still land at peacetime rates and your works cannot be bombarded. Every clan gets ${CLAN_BEACON.BASE_GRACE_HOURS} hours; each Beacon level adds ${CLAN_BEACON.GRACE_HOURS_PER_LEVEL}. Second, it widens every member's watch against scouts and spies by ${pct(CLAN_BEACON.WATCH_PER_LEVEL)} per level, on top of their own and past its ceiling. Both shrink with the Beacon's health.`,
  },
  wonder: {
    title: "Clan Wonder",
    icon: "🗿",
    tip: `The crown of the clan. Per level, every member pays ${pct(WONDER_DISCOUNT_PER_LEVEL)} less for mercenaries, troops and siege gear, and ${pct(WONDER_RESEARCH_DISCOUNT_PER_LEVEL)} less for research; less is lost on gifts between members (${CLAN_TAX.GIFT_BY_WONDER.map(pct).join(" → ")}) and on withdrawals. Complete, it is the price of the clan victory clock, and it must stand at ${pct(WONDER_CLOCK_MIN_HEALTH)} health or the clock stops. Needs Storage ${WONDER_STORAGE()}. Everything it gives shrinks with its health.`,
  },
}));

export const BUILDING_INFO: Record<BuildingId, { title: string; tip: string }> = rebuiltOnRules(() => ({
  grange: { title: "The Grange", tip: `Farmland and granaries where your farmers grow the empire's food. You can put ANY number of farmers to work — each level of the Grange lifts how much every one of them produces (${WORKER_RANGE}, before tax). Food is life: run out and everything freezes.` },
  masons_quarry: { title: "Mason's Quarry", tip: `The stone pit that feeds every wall and heavy building. Quarrymen are unlimited; each Quarry level raises every quarryman's output (${WORKER_RANGE}). Stone is the backbone of the late game.` },
  deepvein_mine: { title: "Deepvein Mine", tip: `Shafts sunk after ore and metal — the stuff of weapons, armour, and siege engines. Miners are unlimited; each Mine level raises every miner's output (${WORKER_RANGE}).` },
  sawyers_mill: { title: "Sawyer's Mill", tip: `The lumber yard where woodlots become planks, arrows, and scaffolding. Lumberjacks are unlimited; each Mill level raises every lumberjack's output (${WORKER_RANGE}); wood never goes out of demand.` },
  granary: { title: "Granary", tip: `Guarded food stores. ${shelterLine("food")} — anything above that shelter sits in the open, ready to be looted or burned.` },
  timberyard: { title: "Timberyard", tip: `Guarded wood stores. ${shelterLine("wood")}; the overflow is fair game for raiders.` },
  masons_yard: { title: "Mason's Yard", tip: `Guarded stone stores. ${shelterLine("stone")}; the overflow is fair game for raiders.` },
  ironhold: { title: "Ironhold", tip: `Guarded ore stores. ${shelterLine("ore")}; the overflow is fair game for raiders.` },
  counting_house: { title: "Counting House", tip: `The gold vault. It keeps ${num(goldShelterAtLevel(1))} gold safe from a castle attack at level 1 and nearly doubles with every level (×${perLevelGrowth(goldShelterAtLevel)}) — loose gold on the table is stolen, so bank what you can't afford to lose.` },
  market_square: { title: "Market Square", tip: `Your gateway to the Grand Bazaar. Merchants are unlimited — each level lets every caravan haul another ${num(CARAVAN_CAPACITY_PER_MARKET_LEVEL)} goods, and speeds the road to market: a caravan takes ${caravanDeliveryTurnsAt(1)} turns to arrive at level 1, just ${caravanDeliveryTurnsAt(MAX_BUILDING_LEVEL)} at level ${MAX_BUILDING_LEVEL}. A cracked market keeps its road but loses its loading yard, so every caravan carries proportionally less until it is mended.` },
  collegium: { title: "The Collegium", tip: `The great library and workshops of learning. Scholars are unlimited — each Collegium level lifts how much research every one of them produces per turn (${num(researchOutputAtLevel(1))} at L1 up to ${num(researchOutputAtLevel(MAX_BUILDING_LEVEL))} at L${MAX_BUILDING_LEVEL}). A cracked Collegium slows every discovery.` },
  shadow_guild: { title: "Shadow Guild", tip: `The den where spies are trained and sent into the dark. Your own spies are capped at ${pct(COVERT_CAPS.PER_ARM)} of your people (spies and scouts together at ${pct(COVERT_CAPS.COMBINED)}); hired ones sit on top. Each level unlocks one spy mission, from ${COVERT_OPS.torch_stores.name} at level ${COVERT_OPS.torch_stores.level} to ${COVERT_OPS.steal_research.name} at level ${COVERT_OPS.steal_research.level}, and every level makes each spy do more on every mission: steeply for goods and gold, steadily for the rest.` },
  rangers_lodge: { title: "Ranger's Lodge", tip: `Home of your scouts. Your own scouts are capped at ${pct(COVERT_CAPS.PER_ARM)} of your people (spies and scouts together at ${pct(COVERT_CAPS.COMBINED)}); hired ones sit on top. Each level unlocks one scouting mission, from ${COVERT_OPS.survey_resources.name} at level ${COVERT_OPS.survey_resources.level} to ${COVERT_OPS.map_orders.name} at level ${COVERT_OPS.map_orders.level}. Each level also cuts the scouts your own missions need by ${pct(SCOUTING.LODGE_RELIEF)} and makes your realm harder for others to scout and to spy on.` },
  hearthstead: { title: "Hearthstead", tip: `Homes for your people — each one houses ${HOUSING_PER_HEARTHSTEAD} souls. Settlers arrive every dawn and walk straight past if no bed is free, so always build a little ahead of the crowd. Trebuchets can burn them: nobody already under a roof is turned out, but every ruined cottage is a bed the next dawn's settlers will not find, and growth stops dead until you mend them.` },
  muster_hall: { title: "Muster Hall", tip: `Barracks that quarter your soldiers — ${TROOPS_PER_MUSTER_HALL} troops each. No free bunk, no new troop, no matter how much gold you have. Build them before the war, not during it. Trebuchets can burn them, and a burnt hall costs you the bunks but never the garrison: your army stands, you simply cannot raise another until the roofs are back on.` },
  drill_yard: { title: "Drill Yard", tip: `Where footmen are trained. Its level (1–${MAX_TIERED_LEVEL}) sets how heavy your footmen can be armed: light, then medium, then heavy.` },
  fletchers_range: { title: "Fletcher's Range", tip: `Where archers are trained. Its level (1–${MAX_TIERED_LEVEL}) sets how heavy your archers can be armed: light, then medium, then heavy.` },
  knights_stables: { title: "Knights' Stables", tip: `Where cavalry are raised. Its level (1–${MAX_TIERED_LEVEL}) sets how heavy your riders can be armed: light, then medium, then heavy.` },
  forge: { title: "The Forge", tip: `Sharper steel for everyone under your banner. Every level adds ${pct(WARWORKS_BONUS_PER_LEVEL)} to the attack of every soldier you field — footmen, archers and cavalry alike — up to +${pct(WARWORKS_BONUS_PER_LEVEL * MAX_BUILDING_LEVEL)} at level ${MAX_BUILDING_LEVEL}. Sellswords in your line fight with it too. It no longer gates troop tiers; the three trainers do that on their own now. Hungry for ore, which your soldiers and siege engines also want.` },
  armoury: { title: "The Armoury", tip: `Mail, plate and shield for everyone under your banner. Every level adds ${pct(WARWORKS_BONUS_PER_LEVEL)} to the defence of every soldier you field, hired or your own, up to +${pct(WARWORKS_BONUS_PER_LEVEL * MAX_BUILDING_LEVEL)} at level ${MAX_BUILDING_LEVEL} — the Forge's twin, and the other half of arming an army properly. Equally hungry for ore.` },
  war_foundry: { title: "The Engine Yard", tip: `The siege engineering works. Its ${MAX_BUILDING_LEVEL} levels unlock the Siege Train you attack with and the Battlements your wall fights back with — Rocks and ropes at level ${FIRST_YARD_LEVEL()}, Trebuchets at ${TREBUCHET_YARD_LEVEL()} and Tower Catapults at ${TOWER_CATAPULT_YARD_LEVEL()}. Only a full level-${MAX_BUILDING_LEVEL} yard owns the complete kit.` },
  walls: { title: "The Walls", tip: `Your ring of stone. Any standing wall makes every defender behind it +${pct(WALL_EDGE.BASE)} harder to kill — a wall is a wall — but only against attackers still climbing it: troops who get over by rope, ladder or siege tower face no bonus at all. What LEVEL buys is how much punishment it absorbs before it is rubble, and that scales hard: a Citadel soaks ${times(wallHealthAtLevel(MAX_BUILDING_LEVEL) / wallHealthAtLevel(1))} what a palisade does. Walls also draw settlers — ${POP_GROWTH.WALLS_PER_LEVEL} a day per level, scaled by how intact they are — so a battered wall loses its share of them until repaired.` },
}));

/**
 * What each field actually DOES, as a lead line plus the specific effects.
 *
 * Bullets rather than prose because a research card is read while deciding, and
 * "cleverer farming, every level lifts output by another 20%, up to double at
 * mastery, the surest way to feed a growing empire" is one sentence carrying
 * four separate claims. Every number is interpolated from the constant that
 * governs it, so a retune moves the copy with it.
 */
export const RESEARCH_INFO: Record<ResearchField, { title: string; tip: string; bullets: string[] }> = rebuiltOnRules(() => ({
  crop_rotation: {
    title: "Crop Rotation",
    tip: "Cleverer farming — the surest way to feed a growing empire.",
    bullets: [
      `+${pct(EFFECT_PER_LEVEL)} farmer food output per level, +${pct(EFFECT_PER_LEVEL * MAX_FIELD_LEVEL)} at mastery`,
      "Food is the one resource that stops EVERYTHING when it runs out — tax, production, growth and attacking all freeze",
      "Counts toward your ranking score",
    ],
  },
  forestry: {
    title: "Forestry",
    tip: "Managed woodlands, and lumberjacks who know which tree to fell.",
    bullets: [
      `+${pct(EFFECT_PER_LEVEL)} lumberjack wood output per level, +${pct(EFFECT_PER_LEVEL * MAX_FIELD_LEVEL)} at mastery`,
      "Timber is the early bottleneck — nearly every building's first levels are wood-led",
      "Counts toward your ranking score",
    ],
  },
  masonry: {
    title: "Masonry",
    tip: "Better quarrying and cutting.",
    bullets: [
      `+${pct(EFFECT_PER_LEVEL)} quarryman stone output per level, +${pct(EFFECT_PER_LEVEL * MAX_FIELD_LEVEL)} at mastery`,
      "Stone dominates the mid and late ladders — walls and storehouses are hungriest for it",
      "Counts toward your ranking score",
    ],
  },
  deep_smelting: {
    title: "Deep Smelting",
    tip: "Hotter furnaces, deeper shafts.",
    bullets: [
      `+${pct(EFFECT_PER_LEVEL)} miner ore output per level, +${pct(EFFECT_PER_LEVEL * MAX_FIELD_LEVEL)} at mastery`,
      "Ore is the war-metal: troops, siege engines, the Forge and the Armoury all eat it",
      "Counts toward your ranking score",
    ],
  },
  statecraft: {
    title: "Statecraft",
    tip: "The treasury's own field — it makes the SAME tax rate yield more.",
    bullets: [
      `+${pct(EFFECT_PER_LEVEL)} tax income per level, ×${1 + EFFECT_PER_LEVEL * MAX_FIELD_LEVEL} at mastery`,
      "Touches the treasury ONLY — it does not raise worker output, so it is not a fifth production field",
      "Lets you fund a war without squeezing your workers, who pay for high taxes with lost output",
      "Counts toward your ranking score",
    ],
  },
  granarycraft: {
    title: "Granarycraft",
    tip: "Deeper vaults, drier cellars, better locks.",
    bullets: [
      `+${pct(RESEARCH_EFFECT_PER_LEVEL.granarycraft ?? EFFECT_PER_LEVEL)} protected capacity per level in ALL FIVE storehouses, gold included`,
      "Anything above your shelter sits loose and is lootable — this is what a raid cannot reach",
      "Deliberately UNRANKED: what you are sitting on is exactly what a raider would most like to read off the ladder",
    ],
  },
  scholarship: {
    title: "Scholarship",
    tip: "Endowed chairs, and a library that keeps its notes.",
    bullets: [
      `+${pct(SCHOLARSHIP.OUTPUT_PER_LEVEL)} to every scholar per level, ×${1 + SCHOLARSHIP.OUTPUT_PER_LEVEL * MAX_FIELD_LEVEL} at mastery`,
      `Re-pointing your scholars costs ${pct(SCHOLARSHIP.SWITCH_LOSS_PER_LEVEL)} less of your banked progress per level — NOTHING at mastery`,
      "The free hand is the real prize: research prices climb faster than any output bonus can chase, so being able to change your mind is worth more than speed",
      "Unranked",
    ],
  },
  merchants_charter: {
    title: "The Merchants' Charter",
    tip: "Guild privileges, bonded warehouses and safe passage.",
    bullets: [
      `The Bazaar's ${pct(MARKET_FEE)} cut falls ${pct(MERCHANTS_CHARTER.FEE_PER_LEVEL)} per level — to ZERO at mastery, so trade becomes free`,
      `+${pct(MERCHANTS_CHARTER.CAPACITY_PER_LEVEL)} caravan capacity per level`,
      `A recalled caravan forfeits ${pct(MERCHANTS_CHARTER.RECALL_LOSS_PER_LEVEL)} less per level (${pct(MARKET_RECALL_LOSS)} → ${pct(MARKET_RECALL_LOSS - MERCHANTS_CHARTER.RECALL_LOSS_PER_LEVEL * MAX_FIELD_LEVEL)})`,
      "The fee is fixed when a caravan DEPARTS — finishing this will not re-cut loads already on the road",
      "Unranked",
    ],
  },
  kings_roads: {
    title: "The King's Roads",
    tip: "Metalled roads and a courier chain — moving people and moving goods are the same problem.",
    bullets: [
      `−${pct(KINGS_ROADS.TROOP_COST_PER_LEVEL)} on the cost of training regulars per level, −${pct(KINGS_ROADS.TROOP_COST_PER_LEVEL * MAX_FIELD_LEVEL)} at mastery`,
      `−${pct(KINGS_ROADS.DELIVERY_PER_LEVEL)} on caravan road time per level, and always rounded UP to a whole turn`,
      "Compounds with your Market Square's own level, though a maxed market already sits on the floor",
      "Unranked",
    ],
  },
  tradecraft: {
    title: "Tradecraft",
    tip: "The spymaster's art — despite the name, this is espionage, not commerce.",
    bullets: [
      "Unlocks nothing: the Shadow Guild's level does that, one mission per level",
      `Every spy does ${pct(SPYING.TRADECRAFT_PER_LEVEL)} more per level, on every mission: ×${1 + SPYING.TRADECRAFT_PER_LEVEL * MAX_FIELD_LEVEL} at level ${MAX_FIELD_LEVEL}`,
      `The share of your spies caught is divided by the same factor: ${pct(1 / (1 + SPYING.TRADECRAFT_PER_LEVEL * MAX_FIELD_LEVEL))} at level ${MAX_FIELD_LEVEL}`,
      "Unranked — shadow work earns power, not prestige",
    ],
  },
  pathfinding: {
    title: "Pathfinding",
    tip: "Rangers who read ground, and see who else has been walking on it.",
    bullets: [
      "Unlocks nothing: the Ranger's Lodge's level does that, one mission per level",
      `Cuts the turns your scouting missions cost by ${pct(SCOUTING.RESEARCH_RELIEF)} per level`,
      `Makes your realm harder to scout and to spy on: ${pct(SCOUTING.WATCH.PER_RESEARCH_LEVEL)} more scouts, and as many more spies, for every level`,
      "Unranked",
    ],
  },
  art_of_war: {
    title: "The Art of War",
    tip: "Doctrine, drill and the handling of a line.",
    bullets: [
      `+${pct(EFFECT_PER_LEVEL)} ATTACK for every troop per level, +${pct(EFFECT_PER_LEVEL * MAX_FIELD_LEVEL)} at mastery`,
      "Reaches sellswords as well as your own — you drill hired blades to your doctrine",
      `${times(FIELD_OVER_WARWORKS())} what a maxed Forge gives, so the two stack rather than compete`,
      "Counts toward your ranking score",
    ],
  },
  shieldcraft: {
    title: "Shieldcraft",
    tip: "Formations that hold, and the discipline to keep them.",
    bullets: [
      `+${pct(EFFECT_PER_LEVEL)} DEFENCE for every troop per level, +${pct(EFFECT_PER_LEVEL * MAX_FIELD_LEVEL)} at mastery`,
      "Reaches sellswords as well as your own",
      `The Armoury's twin at the research tier — ${times(FIELD_OVER_WARWORKS())} what a maxed Armoury gives`,
      "Counts toward your ranking score",
    ],
  },
  siegecraft: {
    title: "Siegecraft",
    tip: "Engineers who know their trade — and how to aim. The whole siege discipline in one field.",
    bullets: [
      `+${pct(EFFECT_PER_LEVEL)} siege engine power per level, +${pct(EFFECT_PER_LEVEL * MAX_FIELD_LEVEL)} at mastery`,
      "EVERY engine and every target — rams against masonry, trebuchets against the town, Tower Catapults and Springalds on your own wall",
      `AND accuracy: trebuchets against walls climb ${band(SIEGE_ACCURACY.walls)} of their power finding masonry, ${band(SIEGE_ACCURACY.buildings)} against buildings, and ${band(SIEGE_ACCURACY.siege)} against the Battlements`,
      `Tower Catapults, ballistae and Springalds climb ${band(SIEGE_ACCURACY.counterBattery)} too — untrained crews miss with ${pct(1 - SIEGE_ACCURACY.counterBattery.from)} of their shots`,
      "The accuracy half MULTIPLIES rather than adds, which makes this the strongest single pick a siege specialist can make — and now the only one they need",
      "Counts toward your ranking score",
    ],
  },
  medicine: {
    title: "Medicine",
    tip: "Surgeons who go where the army goes. The critically wounded are carried off the field alive — your own people and the hired alike, attacking or defending.",
    bullets: [
      `${pct(MEDICINE.RECOVER_PER_LEVEL)} of your fallen recovered per level — ${pct(MEDICINE.RECOVER_PER_LEVEL * MAX_FIELD_LEVEL)} at mastery. Attacking or defending, and your own dead and the hired counted separately, so a dying screen never buys back your levy`,
      `Never fewer than ${MEDICINE.MIN_PER_LEVEL} head per level, so it still shows in a small skirmish`,
      `Costs ${MEDICINE.FOOD_PER_RECOVERY} food a head from your stores — a granary that covers three of five saves three`,
      "BOTH ARMIES, each at its own level. An army that marches carries its surgeons with it",
      "Your own dead and the hired are counted SEPARATELY, so a screen dying in bulk never buys your levy back — pooling them meant a big enough sellsword massacre recovered every regular who fell",
      "Regulars are treated first when the granary runs short. They are population, and they cannot be re-bought at any price",
      "Counts toward your ranking score",
    ],
  },
  free_companies: {
    title: "Free Companies",
    tip: "Standing contracts with the sellsword companies.",
    bullets: [
      `−${pct(RESEARCH_EFFECT_PER_LEVEL.free_companies ?? EFFECT_PER_LEVEL)} on the price of hiring per level, −${pct((RESEARCH_EFFECT_PER_LEVEL.free_companies ?? EFFECT_PER_LEVEL) * MAX_FIELD_LEVEL)} at mastery`,
      "The price is all there is to cut: sellswords draw no wage, so hiring is one payment and this makes it smaller",
      "The field that makes a long war affordable, since mercenaries churn constantly",
      "Unranked",
    ],
  },
}));

// ── Guide deep-links ─────────────────────────────────────────────────────────
// Every tooltip can point to the Field Manual chapter that explains it in full.
// Keyed to match the *_INFO records above so call sites read them in parallel.

export const UNIT_GUIDE: Record<string, string> = {
  footman: "/guide#army",
  archer: "/guide#army",
  cavalry: "/guide#army",
  engineer: "/guide#battle",
  mercenary: "/guide#army",
  spy: "/guide#shadows",
  scout: "/guide#shadows",
};

export const ACTION_GUIDE: Record<string, string> = {
  tax: "/guide#grow",
  vacation: "/guide#defense",
  bank: "/guide#grow",
  rest: "/guide#army",
  trainTroops: "/guide#army",
  discharge: "/guide#grow",
  hireMercs: "/guide#army",
  train: "/guide#army",
  assign: "/guide#grow",
  buildQueue: "/guide#grow",
  repair: "/guide#defense",
  clanBombard: "/guide#clans",
};

export const RESEARCH_GUIDE: Record<ResearchField, string> = {
  crop_rotation: "/guide#grow",
  forestry: "/guide#grow",
  masonry: "/guide#grow",
  deep_smelting: "/guide#grow",
  granarycraft: "/guide#defense",
  kings_roads: "/guide#market-mastery",
  merchants_charter: "/guide#market-mastery",
  scholarship: "/guide#grow",
  statecraft: "/guide#grow",
  art_of_war: "/guide#battle",
  shieldcraft: "/guide#battle",
  siegecraft: "/guide#battle",
  medicine: "/guide#army",
  free_companies: "/guide#battle",
  tradecraft: "/guide#shadows",
  pathfinding: "/guide#shadows",
};

export const BUILDING_GUIDE: Record<BuildingId, string> = {
  grange: "/guide#grow",
  masons_quarry: "/guide#grow",
  deepvein_mine: "/guide#grow",
  sawyers_mill: "/guide#grow",
  granary: "/guide#grow",
  timberyard: "/guide#grow",
  masons_yard: "/guide#grow",
  ironhold: "/guide#grow",
  counting_house: "/guide#defense",
  market_square: "/guide#grow",
  collegium: "/guide#grow",
  shadow_guild: "/guide#shadows",
  rangers_lodge: "/guide#shadows",
  hearthstead: "/guide#grow",
  muster_hall: "/guide#army",
  drill_yard: "/guide#army",
  fletchers_range: "/guide#army",
  knights_stables: "/guide#army",
  forge: "/guide#army",
  armoury: "/guide#army",
  war_foundry: "/guide#battle",
  walls: "/guide#defense",
};
