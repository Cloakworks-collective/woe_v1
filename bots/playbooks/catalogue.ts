// THE CATALOGUE — all 79 playbooks by number, name and one-line summary, in
// the order of spec/ai_bots.md. This is the single list everything else agrees
// with: the code playbook, the `.md` guide of the same key (guides/<key>.md)
// and the menu an LLM is shown.

import type { Tier } from "../types";

export interface CatalogueEntry {
  id: number;
  key: string;
  title: string;
  group: string;
  tier: Tier;
  summary: string;
  leaderOnly?: boolean;
}

const c = (id: number, key: string, title: string, group: string, summary: string, tier: Tier = "chosen", leaderOnly = false): CatalogueEntry => ({
  id,
  key,
  title,
  group,
  tier,
  summary,
  ...(leaderOnly ? { leaderOnly } : {}),
});

export const CATALOGUE: CatalogueEntry[] = [
  c(1, "feed-the-realm", "Feed the realm", "housekeeping", "Keeps a day of food by assigning farmers or buying food. Starvation is the first emergency.", "housekeeping"),
  c(2, "shelter", "Shelter gold and goods", "housekeeping", "Banks gold and vaults goods up to capacity; only what sits outside can be looted.", "housekeeping"),
  c(3, "garrison-line", "Hold the garrison line", "housekeeping", "Keeps troops above the share of civilians below which peasants walk away at dawn.", "housekeeping"),
  c(4, "beds-before-dawn", "Beds before dawn", "housekeeping", "Builds Hearthsteads ahead of the day's settlers; arrivals with no bed are lost.", "housekeeping"),
  c(5, "mend", "Mend what is broken", "housekeeping", "Repairs walls, cracked buildings and battered engines.", "housekeeping"),
  c(6, "read-reports", "Read the reports", "housekeeping", "Reads battle, scout and spy reports into the ledger: who struck, and how many times.", "housekeeping"),

  c(7, "answer-invitations", "Answer invitations", "setup", "A free agent accepts the earliest clan invitation waiting; a reserved bot accepts only its own clan's."),
  c(8, "opening-book", "Opening book", "setup", "First producers, first workers, the Walls, and the Collegium examination for its one-time endowment."),
  c(9, "set-dawn", "Set the dawn hour", "setup", "Moves the realm's daily dawn, once an era, to an hour the bot is awake for."),
  c(10, "peace-and-shield", "Era peace and shield", "setup", "Builds undisturbed under the opening peace and the newcomer shield; attacking drops the shield."),

  c(11, "tax-dial", "Tax dial", "economy", "Trades gold against production: high for a war chest, low to rebuild, half by default."),
  c(12, "worker-allocation", "Worker allocation", "economy", "Puts idle peasants to work: food first, then the goods the next purchases need, then scholars."),
  c(13, "producers", "Producer build order", "economy", "Raises the four producers, lowest first; each level lifts every worker's output."),
  c(14, "stores-and-vault", "Storehouses and vault", "economy", "Raises a store or the Counting House when what the bot holds outgrows what it shelters."),
  c(15, "settler-growth", "Settler growth", "economy", "Raises what draws settlers: the garrison's share (to 30% of civilians), the wall and its repair, producer levels."),
  c(16, "research-path", "Research path", "economy", "Raises the Collegium, seats scholars and picks the next field. Never switches mid-level: that forfeits half the progress."),
  c(17, "rebuild", "Rebuild after a loss", "economy", "After being sacked: repair, re-house, retrain, in that order."),

  c(18, "muster-and-train", "Muster and train", "army", "Builds Muster Halls and trains a balanced army: enough horse and foot to cover the archers."),
  c(19, "tier-up", "Tier up", "army", "Raises the trainers, Forge and Armoury for heavier troops, which use one bunk each."),
  c(20, "sellsword-screen", "Sellsword screen", "army", "Hires mercenaries up to the cap for each arm so they die before the regulars; re-hires after each battle."),
  c(21, "veteran-care", "Veteran care", "army", "Keeps veterans out of risky work and takes Medicine to recover wounded; experience dies with the men."),
  c(22, "stamina-posture", "Stamina posture", "army", "A judgement: rest the army to fight, or leave it tired so the garrison yields bloodlessly to everything but a revenge."),
  c(23, "siege-train", "Siege train and engineers", "army", "Raises the Engine Yard, buys the engines the next operation needs and trains guarded crews for them."),
  c(24, "downsize", "Downsize", "army", "Discharges troops or dismisses sellswords when beds or food cannot carry them."),

  c(25, "walls", "Walls", "defence", "Raises the wall and keeps enough regulars behind it for it to count."),
  c(26, "battlements", "Battlements", "defence", "Buys wall engines and restocks Fire Pots, Rocks and Boiling Oil after each attack."),
  c(27, "garrison-orders", "Garrison standing orders", "defence", "Sets the sortie, the sally's target, the catapults' aim and the parapet order from what attackers bring."),
  c(28, "spy-watch", "Spy watch", "defence", "Keeps scouts at home and points their standing order at whatever is being hit."),
  c(29, "brace-for-revenge", "Brace for revenge", "defence", "After attacking: shelter everything, full screen, wall mended. Does not rest by default."),
  c(30, "vacation", "Vacation", "defence", "Steps out of the age when badly outmatched. Impossible while a revenge is open against the bot."),
  c(31, "answer-bombardment", "Answer a bombardment", "defence", "Mends between volleys, and sallies at the gun line when the besieger's guard is thin."),

  c(32, "target-shortlist", "Target shortlist", "intel", "Lists rulers worth striking: inside the score band, not shielded, away or allied."),
  c(33, "scout-target", "Scout a target", "intel", "Runs the scouting missions a plan needs with enough scouts for a reliable report. Scouts are never caught."),
  c(34, "pre-strike-recon", "Pre-strike recon", "intel", "Re-reads army, stamina, defences and orders just before an operation, and shares the report with the clan."),
  c(35, "sabotage", "Sabotage", "intel", "Spies undermine the wall or wreck the siege train or Battlements, with triple turns so nobody is caught."),
  c(36, "theft-and-arson", "Theft and arson", "intel", "Steals goods, gold or learning, or torches stores, under the same patience rule."),
  c(37, "disrupt", "Disrupt", "intel", "Incites unrest, sows research doubt, or assassinates scouts to blind a watch."),
  c(38, "covert-corps", "Spy and scout corps", "intel", "Trains both arms toward their caps and raises the Guild and Lodge to unlock missions."),

  c(39, "raid", "Raid for goods", "offence", "Field army against a target holding goods outside its stores. Hands the victim a revenge."),
  c(40, "castle-attack", "Castle attack for gold", "offence", "Full assault on the walls for gold outside the vault, with the gear to get over or through."),
  c(41, "bombard", "Bombard", "offence", "Trebuchets take the wall to the breach and burn the town; no stamina cost, no loot, but it opens a revenge."),
  c(42, "full-campaign", "The full campaign", "offence", "Bombard the stores open, raid what spills, storm the castle for the treasury.", "operation"),
  c(43, "revenge-strike", "Revenge strike", "offence", "The one attack a defender cannot surrender to or sally against. Used inside the 18-hour window to kill regulars."),
  c(44, "revenge-operation", "Revenge operation", "offence", "Several bots over several sessions soften a target, then the holder of the revenge strikes when it is weakest.", "operation"),
  c(45, "revenge-triage", "Revenge triage", "offence", "Decides which open revenges to use and which to let lapse, and prices each attack by the revenge it hands out."),
  c(46, "experience-hunting", "Experience hunting", "offence", "Picks targets somewhat above its own score for experience. Peacetime only."),
  c(47, "besieger-orders", "Besieger standing orders", "offence", "Sets the trebuchet list, the bombardment list, the town aim and the archers' order for a target, from recon."),
  c(48, "after-battle", "After the battle", "offence", "Mends engines, re-hires the screen, banks the loot and records the outcome against what was expected."),

  c(49, "buy-shortages", "Buy shortages", "market", "Buys what the next purchases lack from the Bazaar, or from the Black Market when it cannot wait."),
  c(50, "sell-surplus", "Sell surplus", "market", "Posts caravans priced to sell and never recalls them; raises the Market Square and merchants."),
  c(51, "emergency-liquidity", "Emergency liquidity", "market", "Sells goods to the fence or breaks up engines for instant gold."),
  c(52, "war-chest", "War chest", "market", "Builds up the goods and gold a planned operation or clan work will need."),

  c(53, "leave-clan", "Leave a clan", "clan-member", "A judgement, and rare: leaves a clan that drains it. Leaving forfeits deposits and starts a cooldown."),
  c(54, "follow-orders", "Follow orders", "clan-member", "Answers each clan order and carries out the ones it accepts."),
  c(55, "contribute-to-works", "Contribute to works", "clan-member", "Deposits loose goods into Clan Storage, within the bot's daily cap."),
  c(56, "aid", "Aid", "clan-member", "Answers a clanmate's or ally's request for goods some of the time, by character, within the caps."),
  c(57, "share-reports", "Share reports", "clan-member", "Files useful scout and spy reports with the clan or its allies."),
  c(58, "fight-clan-war", "Fight the clan war", "clan-member", "Attacks enemy members; only regulars killed in its own attacks count toward the war tally."),
  c(59, "war-posture", "War posture", "clan-member", "Counts the revenges open against the bot; when it has given out too many it stops attacking and shelters."),
  c(60, "support-striker", "Support a striker", "clan-member", "For a clanmate who holds a revenge: scouts, undermines the wall, wrecks Battlements or bombards before the blow."),
  c(61, "call-for-support", "Call for support", "clan-member", "The holder of a revenge tells the clan the target and when the window closes."),
  c(62, "ask-for-help", "Ask for help", "clan-member", "Asks the clan for gold when it would save regulars or keep the dawn settler intake at its maximum."),
  c(63, "bombard-enemy-works", "Bombard enemy works", "clan-member", "Shells a hostile clan's works, on the leader's order only: each bombardment hands that clan two revenges."),
  c(64, "use-clan-revenge", "Use a clan revenge", "clan-member", "Delivers a revenge the clan holds after one of its works was bombarded."),
  c(65, "pay-reparations", "Pay reparations", "clan-member", "After a lost war: keeps producing, and does not leave or go on vacation until the debt is paid."),

  c(66, "roster-and-seats", "Roster and seats", "clan-leader", "Founds the bot clan, invites its reserved bots as the Hall makes room, and names the Vice and Officers.", "chosen", true),
  c(67, "works-plan", "Works plan and build rota", "clan-leader", "Orders Storage, Hall, Beacon and Wonder in sequence, rotating the officer who pays what Storage cannot.", "chosen", true),
  c(68, "war-council", "War council", "clan-leader", "Chooses which wars to declare, names targets, schedules timed strikes and tracks the tally.", "chosen", true),
  c(69, "clan-revenge-allocation", "Clan revenge allocation", "clan-leader", "Decides which member delivers each revenge the clan holds, and on whom.", "chosen", true),
  c(70, "truce-and-peace", "Truce and peace", "clan-leader", "Offers and accepts truces, and never breaks one.", "chosen", true),
  c(71, "alliances", "Alliances", "clan-leader", "Makes and ends alliances (two at most) for shared reports, presence and aid.", "chosen", true),
  c(72, "treasury", "Treasury", "clan-leader", "Sets deposit quotas, watches withdrawals and sends gifts to members who need rebuilding.", "chosen", true),
  c(73, "issue-orders", "Orders", "clan-leader", "Issues clan orders and chases the answers.", "chosen", true),

  c(74, "ranking-push", "Ranking push", "endgame", "Buys the cheapest score per cost: civilians, regulars, a garrisoned wall, ranked research, manned wall engines."),
  c(75, "hold-the-crown", "Hold the crown", "endgame", "At first place: stays above the regulars floor and protects the streak with a mended wall and a full garrison."),
  c(76, "clan-crown", "Clan crown", "endgame", "Works toward the clan's gates: the regulars floor across members and a healthy level 3 Wonder."),
  c(77, "clock-mode", "Clock mode", "endgame", "While the victory clock runs: buys score, keeps the wall mended and the garrison full, avoids inviting attack."),
  c(78, "break-the-clock", "Break the leader's clock", "endgame", "Bombards the leader's wall, kills regulars by revenge to push them under the floor, or beats the leading clan in war."),
  c(79, "era-end", "Era end", "endgame", "Archives the era and clears the plan and ledger for the next one."),

  c(80, "raiding-round", "Raiding round", "raiding", "The bot's living: picks up to three victims a few ranks below, scouts them, raids for goods, storms the castle when they yield, and re-hires its sellswords after every blow."),
  c(81, "spend-it-down", "Spend it down", "raiding", "Keeps as little as possible outside the stores: raises the stores, trains, builds, sells or deposits whatever does not fit, before someone takes it."),
];

export const entry = (id: number): CatalogueEntry => {
  const e = CATALOGUE.find((x) => x.id === id);
  if (!e) throw new Error(`no playbook ${id} in the catalogue`);
  return e;
};
