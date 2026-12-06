// The Collegium Examination — 12 questions that teach the manual.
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
  HOLD_CLOCKS,
  HOUSING_PER_HEARTHSTEAD,
  MAX_BUILDING_LEVEL,
  NEWCOMER_SHIELD_HOURS,
  POP_GROWTH,
  TROOPS_PER_MUSTER_HALL,
} from "./balance";
import { COVERT_CAPS } from "./covertBalance";
import { workerOutputAtLevel } from "./derived";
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
const SAFETY_FIRST = () => POP_GROWTH.SAFETY_TIERS[0].ratio;
const SAFETY_LAST = () => POP_GROWTH.SAFETY_TIERS[POP_GROWTH.SAFETY_TIERS.length - 1].ratio;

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
    id: "market-black",
    topic: "Markets",
    prompt: "Why use the Black Market instead of the Bazaar?",
    options: [
      "Better prices",
      "The trade happens instantly",
      "Nobody can see your trades",
      "No caravans needed for free",
    ],
    answer: 1,
    why: `The Black Market trades instantly, but at a bad price: it pays ${BLACK_MARKET.SELL_PRICE} gold when you sell and charges ${BLACK_MARKET.BUY_PRICE} when you buy. Use it only when you can't wait.`,
    guide: "/guide#market-mastery",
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
 * The mark that seals it: 6 of 12. Deliberately low — every answer is
 * explained the moment it is given, so a first attempt IS the lesson.
 */
export { EXAM_PASS_MARK, EXAM_REWARD } from "./balance";

export const EXAM_LENGTH = EXAM.length;
