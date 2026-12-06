// The Collegium Examination — 25 questions that teach the manual.
//
// NOT a test. Every answer is revealed the moment it is given, with the reason
// and a link to the chapter it came from. The endowment is paid on reaching
// EXAM_PASS_MARK, but a miss can be retaken at once, free, as often as needed —
// so the explanations, not the mark, are the point.
//
// Endowed once per age. It vanishes from the realm the moment it is passed — a
// tutorial that lingers after you have done it is clutter, and the endowment
// can only ever be paid once (see the `exam` command in lib/server/pipeline.ts).
//
// EVERY NUMBER HERE IS INTERPOLATED FROM THE CONSTANT IT DESCRIBES. Hard-coding
// them is how the manual ended up telling players that a worker digs 50/turn
// nine months after that stopped being true — and a quiz that lies is worse
// than no quiz, because the player will believe it over the screen in front of
// them. If a balance number moves, these questions move with it.

import {
  ARMY_FLOORS,
  BLACK_MARKET,
  GOLD_PER_CIVILIAN_AT_FULL_TAX,
  HOLD_CLOCKS,
  HOUSING_PER_HEARTHSTEAD,
  MARKET_FEE,
  MARKET_PRICE_MAX,
  MARKET_PRICE_MIN,
  MAX_BUILDING_LEVEL,
  NEWCOMER_SHIELD_HOURS,
  POP_GROWTH,
  TROOPS_PER_MUSTER_HALL,
} from "./balance";
import { EXPERIENCE, LOOT, REVENGE_WINDOW_HOURS } from "./battleBalance";
import { COVERT_CAPS, SPYING } from "./covertBalance";
import { storageShelterAtLevel, workerOutputAtLevel } from "./derived";
import { rebuiltOnRules } from "./rules";

export interface ExamQuestion {
  /** Stable id — the answer log is keyed by position, but ids make the bank
   *  reorderable without invalidating anything a player has already sat. */
  id: string;
  topic: string;
  prompt: string;
  options: string[];
  /** Index into `options`. NEVER sent to the client for an unanswered
   *  question — see app/(game)/exam/page.tsx. */
  answer: number;
  /** Shown the instant they answer, right or wrong. This is the teaching. */
  why: string;
  /** The chapter that covers it, so "go and read" is one click. */
  guide: string;
}

const pct = (n: number) => `${Math.round(n * 100)}%`;
/** The top level of a producer, the Collegium, the walls and the rest. */
const TOP = MAX_BUILDING_LEVEL;
/** The most settlers a garrison can add: every safety tier, summed. */
const SAFETY_MAX = () => POP_GROWTH.SAFETY_TIERS.reduce((sum, t) => sum + t.add, 0);
const SAFETY_FIRST = () => POP_GROWTH.SAFETY_TIERS[0].ratio;
const SAFETY_LAST = () => POP_GROWTH.SAFETY_TIERS[POP_GROWTH.SAFETY_TIERS.length - 1].ratio;
/** The most settlers walls can add: a top wall, whole and manned. */
const WALL_SETTLERS_MAX = () => POP_GROWTH.WALLS_PER_LEVEL * MAX_BUILDING_LEVEL;
/** The multiple of the least turns at which nobody in a spy party is caught
 *  (see spyPatience in lib/engine/spying.ts). */
const NOBODY_CAUGHT_AT = () => Math.round((1 + 1 / SPYING.PATIENCE.DEATHS) * 100) / 100;
/** What each display step of experience is worth: the bonus is points ÷
 *  POINTS_FOR_DOUBLE, shown a step at a time. */
const XP_STEP_BONUS = () => EXPERIENCE.POINTS_PER_STEP / EXPERIENCE.POINTS_FOR_DOUBLE;

export const EXAM: ExamQuestion[] = rebuiltOnRules(() => ([
  // ── Production ──────────────────────────────────────────────────────────
  {
    id: "prod-workers",
    topic: "Production",
    prompt: "How many farmers can work in one Grange?",
    options: [
      "As many as you like",
      "20",
      "One per Grange level",
      "One per Hearthstead",
    ],
    answer: 0,
    why: `There is no limit. The Grange's level decides how much each farmer makes: ${workerOutputAtLevel(1)} a turn at level 1, up to ${workerOutputAtLevel(TOP)} at level ${TOP}. Assigning workers is free, so never leave peasants idle.`,
    guide: "/guide#grow",
  },
  {
    id: "prod-scarcity",
    topic: "Production",
    prompt: "Which is harder to get: gold, or wood, stone and ore?",
    options: [
      "Gold",
      "Wood, stone and ore",
      "They are equally hard",
      "It depends on your race",
    ],
    answer: 1,
    why: `Each civilian pays ${GOLD_PER_CIVILIAN_AT_FULL_TAX.toLocaleString("en-US")} gold a turn at full tax, but a worker digs only ${workerOutputAtLevel(1)} a turn at level 1. Gold comes easily; materials are what you wait for. That is why the Bazaar matters.`,
    guide: "/guide#grow",
  },
  {
    id: "prod-food",
    topic: "Production",
    prompt: "Your food runs out. What stops?",
    options: [
      "Only population growth",
      "Growth and research",
      "Everything: production, research, taxes, growth and attacks",
      "Nothing — people starve slowly",
    ],
    answer: 2,
    why: "With no food, the whole empire freezes until your people eat. Keep a food buffer, and buy food at the Bazaar if you run short.",
    guide: "/guide#grow",
  },

  // ── Hearthsteads & Muster Halls ─────────────────────────────────────────
  {
    id: "house-beds",
    topic: "Hearthsteads & barracks",
    prompt: `A Hearthstead holds ${HOUSING_PER_HEARTHSTEAD} people. What happens to new settlers when every bed is full?`,
    options: [
      "They wait outside",
      "They become soldiers",
      "They share beds",
      "They leave and are lost",
    ],
    answer: 3,
    why: "Settlers with no free bed are lost for good. Build housing BEFORE you need it. The Hearthstead card shows how many you will need over the next few days.",
    guide: "/guide#grow",
  },
  {
    id: "house-muster",
    topic: "Hearthsteads & barracks",
    prompt: "What does a Muster Hall limit?",
    options: [
      `How many troops you can have: ${TROOPS_PER_MUSTER_HALL} per hall`,
      "Nothing — it only makes troops stronger",
      "How fast troops train",
      "How much troops cost",
    ],
    answer: 0,
    why: `Each Muster Hall has ${TROOPS_PER_MUSTER_HALL} beds, and your troops (hired ones too) can never outnumber them. Workers have no limit, but spies and scouts are each capped at ${pct(COVERT_CAPS.PER_ARM)} of your population.`,
    guide: "/guide#army",
  },
  {
    id: "house-storage",
    topic: "Hearthsteads & barracks",
    prompt: "What does upgrading a storehouse do?",
    options: [
      "Workers produce more",
      "It protects more of your goods from raids",
      "Caravans travel faster",
      "Your ranking score goes up",
    ],
    answer: 1,
    why: `Each level nearly doubles what it keeps safe: ${storageShelterAtLevel(1).toLocaleString("en-US")} at level 1, ${storageShelterAtLevel(10).toLocaleString("en-US")} at level 10. Anything above that limit can be stolen in a raid.`,
    guide: "/guide#defense",
  },

  // ── Population growth ───────────────────────────────────────────────────
  {
    id: "pop-range",
    topic: "Population growth",
    prompt: "How many new settlers can arrive each day?",
    options: [
      `Always ${Math.round(POP_GROWTH.MAX / 4)}`,
      "There is no limit",
      `Between ${POP_GROWTH.MIN} and ${POP_GROWTH.MAX}`,
      "It depends only on Hearthsteads",
    ],
    answer: 2,
    why: `You get a base of ${POP_GROWTH.BASE}, plus up to ${SAFETY_MAX()} for a safe garrison, ${POP_GROWTH.PROSPERITY_MAX} for upgraded resource buildings, and ${WALL_SETTLERS_MAX()} for walls. The total is never below ${POP_GROWTH.MIN} or above ${POP_GROWTH.MAX}. Your Command page shows the breakdown.`,
    guide: "/guide#grow",
  },
  {
    id: "pop-safety",
    topic: "Population growth",
    prompt: "What makes settlers feel safe enough to come?",
    options: [
      "A big treasury",
      "High taxes",
      "Lots of storehouses",
      "Enough troops compared with your civilians",
    ],
    answer: 3,
    why: `Settlers want a garrison. The bonus starts when troops are ${pct(SAFETY_FIRST())} of your civilians and is full at ${pct(SAFETY_LAST())}. Hired troops count too.`,
    guide: "/guide#grow",
  },
  {
    id: "pop-storage",
    topic: "Population growth",
    prompt: "Do storehouses help your population grow?",
    options: [
      "No — only the four resource buildings do",
      "Yes — every building helps",
      "Only the Granary",
      "Only at level 5 and above",
    ],
    answer: 0,
    why: `Only the Grange, Sawyer's Mill, Mason's Quarry and Deepvein Mine count (up to +${POP_GROWTH.PROSPERITY_MAX}). They offer jobs; a storehouse doesn't.`,
    guide: "/guide#grow",
  },

  // ── Raids vs castle vs revenge vs bombard ───────────────────────────────
  {
    id: "atk-raid",
    topic: "Raid, castle, bombard, revenge",
    prompt: "What does a raid steal?",
    options: [
      "Gold",
      "Goods left outside the storehouses",
      "Gold and goods",
      "Whatever you choose",
    ],
    answer: 1,
    why: "Raids take goods. Castle attacks take gold. Neither takes both.",
    guide: "/guide#battle",
  },
  {
    id: "atk-bombard",
    topic: "Raid, castle, bombard, revenge",
    prompt: "What does a bombardment steal?",
    options: [
      "The same as a raid",
      "Half as much as a raid",
      "Nothing",
      "Only gold",
    ],
    answer: 2,
    why: "Bombarding steals nothing. It damages walls and buildings from a distance, to make your next raid or castle attack easier.",
    guide: "/guide#battle",
  },
  {
    id: "atk-revenge",
    topic: "Raid, castle, bombard, revenge",
    prompt: "What is special about revenge?",
    options: [
      "It steals double",
      "It can't be defended against",
      "It costs no turns",
      "It skips the rules that would normally block your attack",
    ],
    answer: 3,
    why: `For ${REVENGE_WINDOW_HOURS} hours after someone attacks you (or is caught spying on you), you can strike back even if the normal rules would block it — and they can't surrender. Revenge steals nothing. It can't reach through a shield or vacation.`,
    guide: "/guide#revenge",
  },
  {
    id: "atk-war",
    topic: "Raid, castle, bombard, revenge",
    prompt: "Your clan is at war. What changes when you raid the enemy?",
    options: [
      `You take ${LOOT.WAR_SHARE >= 1 ? "everything" : pct(LOOT.WAR_SHARE)} outside their storehouses`,
      "Nothing",
      "Raids also take gold",
      "Raids cost no turns",
    ],
    answer: 0,
    why: `In war, raids and castle attacks take ${pct(LOOT.WAR_SHARE)} of what isn't protected. If the enemy surrenders, that drops to ${pct(LOOT.WAR_SHARE * LOOT.YIELD_FACTOR)}.`,
    guide: "/guide#clans",
  },
  {
    id: "atk-shield",
    topic: "Raid, castle, bombard, revenge",
    prompt: `A new empire has the ${NEWCOMER_SHIELD_HOURS}-hour newcomer shield. What can you do to them?`,
    options: [
      "Raid them, but not besiege",
      "Nothing — no attacks and no spying",
      "Only scout them",
      "Anything, if your clan is at war",
    ],
    answer: 1,
    why: `For ${NEWCOMER_SHIELD_HOURS} hours, nobody can attack, bombard, spy on or scout a new empire. It's their time to build in peace.`,
    guide: "/guide#defense",
  },

  // ── Siege duels ─────────────────────────────────────────────────────────
  {
    id: "siege-duel",
    topic: "Siege duels",
    prompt: "When you attack with siege engines, what happens before they reach the walls?",
    options: [
      "Nothing — they are safe",
      "Half of them break",
      "The defender's Tower Catapults shoot at them first",
      "The defender can pay them off",
    ],
    answer: 2,
    why: "The defender's Tower Catapults fire first at your trebuchets, ballistae and siege towers, and Fire Pots hit towers and rams. Bring enough engines — or scout their defences first.",
    guide: "/guide#defense",
  },
  {
    id: "siege-crew",
    topic: "Siege duels",
    prompt: "You have 40 Tower Catapults but only a few engineers. How many catapults fight?",
    options: [
      "All 40",
      "All of them — they need no crew",
      "Half",
      "Only as many as your engineers can crew",
    ],
    answer: 3,
    why: "An engine with no crew does nothing. Engineers man your defences when they aren't out attacking, so they are never wasted. (Rocks, Fire Pots, Fork Poles and Boiling Oil need no engineers.)",
    guide: "/guide#defense",
  },
  {
    id: "siege-hidden",
    topic: "Siege duels",
    prompt: "What does the ladder NEVER show about an empire?",
    options: [
      "Their attacking siege engines",
      "Their walls",
      "Their troops",
      "Their army's experience",
    ],
    answer: 0,
    why: "Your attacking siege engines stay secret. The only way to see a rival's is to send spies.",
    guide: "/guide#clocks",
  },

  // ── Spies & scouts ──────────────────────────────────────────────────────
  {
    id: "shadow-scout",
    topic: "Spies & scouts",
    prompt: "What is the risk of sending scouts?",
    options: [
      "They may be killed and give away your name",
      "None — scouts are never caught",
      "The target gets a revenge window",
      "You lose troops",
    ],
    answer: 1,
    why: "Scouts are never caught. A badly planned mission just wastes spy turns. Spies are different: if one is caught, the target learns who sent them.",
    guide: "/guide#shadows",
  },
  {
    id: "shadow-pool",
    topic: "Spies & scouts",
    prompt: "What do spies and scouts use up?",
    options: [
      "Action turns, like attacks",
      "A separate pool each",
      "One shared pool of spy turns",
      "Only gold",
    ],
    answer: 2,
    why: "Spies and scouts share one pool of spy turns. Every turn spent watching a rival is a turn not spent stealing from one.",
    guide: "/guide#shadows",
  },
  {
    id: "shadow-caught",
    topic: "Spies & scouts",
    prompt: "One of your spies is caught. What does the target find out?",
    options: [
      "Nothing",
      "Your whole army",
      "Only that someone tried",
      "Who sent them — and they may take revenge",
    ],
    answer: 3,
    why: `If nobody is caught, you stay anonymous. One caught spy names you and opens revenge. Give a mission ${NOBODY_CAUGHT_AT()} times the turns it needs and nobody gets caught.`,
    guide: "/guide#shadows",
  },

  // ── Markets ─────────────────────────────────────────────────────────────
  {
    id: "market-band",
    topic: "Markets",
    prompt: "What price can you ask at the Grand Bazaar?",
    options: [
      `${MARKET_PRICE_MIN} to ${MARKET_PRICE_MAX} gold per unit`,
      "Any price",
      "Only the average price",
      `Exactly ${BLACK_MARKET.BUY_PRICE} gold`,
    ],
    answer: 0,
    why: `Prices must be between ${MARKET_PRICE_MIN} and ${MARKET_PRICE_MAX} gold, and the Bazaar keeps ${pct(MARKET_FEE)} of each sale. Caravans take time to arrive.`,
    guide: "/guide#market-mastery",
  },
  {
    id: "market-black",
    topic: "Markets",
    prompt: "Why use the Black Market instead of the Bazaar?",
    options: [
      "Better prices",
      "The trade happens instantly",
      "Nobody can see your trades",
      "Free caravans",
    ],
    answer: 1,
    why: `The Black Market trades instantly, but at a bad price: it pays ${BLACK_MARKET.SELL_PRICE} gold when you sell and charges ${BLACK_MARKET.BUY_PRICE} when you buy. Use it only when you can't wait.`,
    guide: "/guide#market-mastery",
  },

  // ── Ranking ─────────────────────────────────────────────────────────────
  {
    id: "rank-counts",
    topic: "Ranking",
    prompt: "Which of these adds NOTHING to your ranking score?",
    options: [
      "Manned Tower Catapults",
      "Scouts",
      "Gold and resources",
      "Hired troops",
    ],
    answer: 2,
    why: "Wealth doesn't count. The ladder scores what an enemy could see: people, troops, spies, scouts, walls, defences and experience.",
    guide: "/guide#clocks",
  },
  {
    id: "rank-veterancy",
    topic: "Ranking",
    prompt: "You lose a third of your troops in a battle. What happens to your army's experience?",
    options: [
      "Nothing",
      "You lose a third of it",
      "It resets to zero",
      "You pay gold to keep it",
    ],
    answer: 1,
    why: `Experience lives in your soldiers: when they die, their share dies with them. You earn ${EXPERIENCE.PER_CASUALTY} points for every enemy you kill, and every ${EXPERIENCE.POINTS_PER_STEP.toLocaleString("en-US")} points makes your veterans ${pct(XP_STEP_BONUS())} stronger.`,
    guide: "/guide#regulars",
  },
  {
    id: "rank-victory",
    topic: "Ranking",
    prompt: "How does a solo ruler win the age as Grand Overlord?",
    options: [
      `Hold #1 for ${HOLD_CLOCKS.CUMULATIVE_HOURS} hours in total and ${HOLD_CLOCKS.STREAK_HOURS} in a row, with ${ARMY_FLOORS.INDIVIDUAL.toLocaleString("en-US")}+ of your own people, never joining a clan`,
      "Have the highest score when the age ends",
      "Have the biggest treasury",
      "Belong to the winning clan",
    ],
    answer: 0,
    why: `Both clocks only run while you are #1, have ${ARMY_FLOORS.INDIVIDUAL.toLocaleString("en-US")}+ of your own people (hired troops don't count), and have never joined a clan this age.`,
    guide: "/guide#winning",
  },
]));

/**
 * The mark that seals it: 15 of 25.
 *
 * Deliberately not a high bar. Every answer is explained the moment it is
 * given, so a first attempt IS the lesson — and someone who sat it cold,
 * learned from twenty-five explanations and came back to pass has done exactly
 * what the examination is for. Guessing blind gives about 6 of 25, so the mark
 * still means a paper was actually read.
 */
export { EXAM_PASS_MARK, EXAM_REWARD } from "./balance";

export const EXAM_LENGTH = EXAM.length;
