// WHEN A BOT LOGS IN (spec/ai_bots.md, "Login schedule").
//
// A bot is not awake every tick. It plays like a person: it logs in, looks,
// gives its orders and leaves.
//
//   normal        4–5 logins a day, at uneven gaps, with a night's sleep
//   clock         10–12 a day while its clan's victory clock is running —
//                 the clock has to be defended, and a person would not sleep
//                 through it
//   appointment   an extra login at an exact tick, for a strike planned with a
//                 clanmate: two blows minutes apart only work if both arrive

import type { Appointment, BotRow, Briefing, Mode } from "./types";

const HOUR = 3_600_000;

export const RHYTHM = {
  normal: { perDay: [4, 5] as const, jitter: 0.4, sleepHours: 7 },
  clock: { perDay: [10, 12] as const, jitter: 0.25, sleepHours: 0 },
};

/** Minutes a bot arrives ahead of an appointment, so it is never late for it. */
const APPOINTMENT_LEAD_MS = 60_000;
/** Retry delay when the game could not be reached. */
export const RETRY_MS = [10 * 60_000, 20 * 60_000] as const;

/** The wall-clock time a game tick falls at, by the briefing's own clock. */
export function tickToMs(b: Briefing, atTick: number): number {
  return b.time.lastTickAtMs + (atTick - b.meta.tick) * b.time.tickMs;
}

/** The game tick a wall-clock time falls in. */
export function msToTick(b: Briefing, ms: number): number {
  return b.meta.tick + Math.floor((ms - b.time.lastTickAtMs) / b.time.tickMs);
}

/**
 * Is `ms` inside this bot's night? Each bot sleeps the same seven hours every
 * day, at an offset of its own, so a hundred bots keep a hundred timetables.
 */
export function asleepAt(bot: BotRow, ms: number, sleepHours: number): number {
  if (sleepHours <= 0) return 0;
  const dayMs = 24 * HOUR;
  const start = (bot.wakeOffsetMin * 60_000) % dayMs; // when its night begins, into the UTC day
  const into = (((ms - start) % dayMs) + dayMs) % dayMs;
  const night = sleepHours * HOUR;
  return into < night ? night - into : 0; // ms until it wakes; 0 = awake
}

/** The next ordinary login after `nowMs`. */
export function nextRegular(bot: BotRow, mode: Mode, nowMs: number, rng: () => number): number {
  const r = mode === "clock" ? RHYTHM.clock : RHYTHM.normal;
  const perDay = r.perDay[0] + rng() * (r.perDay[1] - r.perDay[0]);
  const awakeHours = 24 - r.sleepHours;
  const gap = (awakeHours / perDay) * HOUR * (1 - r.jitter + rng() * 2 * r.jitter);
  let at = nowMs + gap;
  const toWake = asleepAt(bot, at, r.sleepHours);
  if (toWake > 0) at += toWake + rng() * 30 * 60_000; // wakes, and takes a while to look at the game
  return at;
}

/**
 * When this bot logs in next: its ordinary rhythm, or sooner if it has an
 * appointment to keep.
 */
export function nextLogin(
  bot: BotRow,
  b: Briefing,
  mode: Mode,
  appointments: Appointment[],
  nowMs: number,
  rng: () => number,
): number {
  const regular = nextRegular(bot, mode === "appointment" ? "normal" : mode, nowMs, rng);
  const soonest = appointments
    .map((a) => tickToMs(b, a.atTick) - APPOINTMENT_LEAD_MS)
    .filter((ms) => ms > nowMs)
    .sort((x, y) => x - y)[0];
  return soonest !== undefined && soonest < regular ? soonest : regular;
}

export function retryAt(nowMs: number, rng: () => number): number {
  return nowMs + RETRY_MS[0] + rng() * (RETRY_MS[1] - RETRY_MS[0]);
}
