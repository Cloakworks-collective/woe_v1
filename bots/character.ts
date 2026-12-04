// Character (spec/ai_bots.md, "Character"): three defaults, dealt a third
// each. The numbers apply with the LLM down too, so rule-only bots still
// differ. Neutral carries the figures the owner decided; all are tunable, and
// the admin can change any bot's individually.

import type { Character, Temper } from "./types";

export const CHARACTERS: Record<Temper, Character> = {
  friendly: {
    temper: "friendly",
    voice:
      "Warm and helpful. You like your neighbours, give praise freely and prefer a deal to a fight. You are slow to anger, but you do keep count.",
    grudgeHelpAt: 15,
    grudgeRetaliateAt: 30,
    grudgeForgiveDays: 5,
    clanmateOneIn: 1,
    allyOneIn: 4,
    giftShare: 0.15,
    depositShare: 0.25,
    attacksPerDay: [5, 6],
  },
  neutral: {
    temper: "neutral",
    voice: "Plain and brief. You say what you mean in a sentence or two, without flattery and without threats.",
    grudgeHelpAt: 10,
    grudgeRetaliateAt: 20,
    grudgeForgiveDays: 7,
    clanmateOneIn: 2,
    allyOneIn: 5,
    giftShare: 0.1,
    depositShare: 0.25,
    attacksPerDay: [6, 10],
  },
  angry: {
    temper: "angry",
    voice:
      "Snide and short-tempered with outsiders: dry, cutting, never abusive and never crude. With your own clan you are loyal and perfectly civil.",
    grudgeHelpAt: 7,
    grudgeRetaliateAt: 14,
    grudgeForgiveDays: 10,
    clanmateOneIn: 3,
    allyOneIn: 7,
    giftShare: 0.05,
    depositShare: 0.25,
    attacksPerDay: [10, 15],
  },
};

const ORDER: Temper[] = ["friendly", "neutral", "angry"];

/** The most attacks a day any character may be given. */
export const ATTACKS_PER_DAY_MOST = 40;
/** A ceiling at or above this marks the most warlike bots (the angry default). */
const WARLIKE_CEILING = 15;
/** A ceiling at or below this marks the least warlike bots (the friendly default). */
const PEACEABLE_CEILING = 6;

/**
 * A bot's attacks a day, [goal, ceiling]. A character stored before this field
 * existed has none, and falls back to its temper's default.
 */
export function attacksPerDay(c: Character): [number, number] {
  const v = c.attacksPerDay as unknown;
  if (Array.isArray(v) && v.length === 2 && v.every((n) => Number.isFinite(n))) return [Number(v[0]), Number(v[1])];
  return (CHARACTERS[c.temper] ?? CHARACTERS.neutral).attacksPerDay;
}

/** The most warlike: it attacks as often as any character does. */
export const warlike = (c: Character): boolean => attacksPerDay(c)[1] >= WARLIKE_CEILING;
/** The least warlike: it raids for its living and no more. */
export const peaceable = (c: Character): boolean => attacksPerDay(c)[1] <= PEACEABLE_CEILING;

/**
 * Deal characters to `n` bots: exact thirds, in a random order. `rng` is passed
 * in so a founding can be replayed.
 */
export function dealCharacters(n: number, rng: () => number): Character[] {
  const deck = Array.from({ length: n }, (_, i) => ORDER[i % 3]);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck.map((t) => ({ ...CHARACTERS[t] }));
}

/** Apply an admin's edit over a character, keeping every field in range. */
export function editCharacter(base: Character, patch: Partial<Character>): Character {
  const whole = (v: unknown, lo: number, hi: number, fallback: number) => {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback;
  };
  const share = (v: unknown, fallback: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fallback;
  };
  const temper = ORDER.includes(patch.temper as Temper) ? (patch.temper as Temper) : base.temper;
  // Attacks a day: the ceiling is clamped first, and the goal never passes it.
  const was = attacksPerDay(base);
  const asked = Array.isArray(patch.attacksPerDay) ? (patch.attacksPerDay as unknown[]) : [];
  const ceiling = whole(asked[1], 0, ATTACKS_PER_DAY_MOST, was[1]);
  const goal = Math.min(ceiling, whole(asked[0], 0, ATTACKS_PER_DAY_MOST, was[0]));
  return {
    temper,
    voice: typeof patch.voice === "string" && patch.voice.trim() ? patch.voice.trim().slice(0, 600) : base.voice,
    grudgeHelpAt: whole(patch.grudgeHelpAt, 1, 1000, base.grudgeHelpAt),
    grudgeRetaliateAt: whole(patch.grudgeRetaliateAt, 1, 1000, base.grudgeRetaliateAt),
    grudgeForgiveDays: whole(patch.grudgeForgiveDays, 1, 60, base.grudgeForgiveDays),
    clanmateOneIn: whole(patch.clanmateOneIn, 1, 100, base.clanmateOneIn),
    allyOneIn: whole(patch.allyOneIn, 1, 100, base.allyOneIn),
    giftShare: share(patch.giftShare, base.giftShare),
    depositShare: share(patch.depositShare, base.depositShare),
    attacksPerDay: [goal, ceiling],
  };
}
