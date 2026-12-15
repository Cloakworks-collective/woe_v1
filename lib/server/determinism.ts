// Replayable commands: the same seed and clock give the same dice, the same
// report ids and the same timestamps.
//
// The world service logs every command (and every tick it runs) with a seed
// and the time it ran. After a hard crash it replays that log onto the last
// saved world; inside `deterministic` the replay rolls exactly what the first
// run rolled, so the battle reports already filed in world_logs match the
// world that replay rebuilds (no second, contradicting report).
//
// How: for the length of one SYNCHRONOUS call, Math.random, Date.now and
// `new Date()` read from the seed and the frozen clock, and `cmdUuid` mints
// ids from the seed. Node runs nothing else during a synchronous call, so the
// swap is invisible to the rest of the process. Outside it, everything is the
// real thing.

import { randomUUID } from "node:crypto";

type Rng = () => number;

let current: { rng: Rng } | null = null;

/** mulberry32: small, fast, well-distributed. */
function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A fresh 32-bit seed for a command about to run for the first time. */
export function newSeed(): number {
  return Math.floor(Math.random() * 0x100000000) >>> 0;
}

/** Run `fn` with seeded randomness and the clock frozen at `nowMs`. */
export function deterministic<T>(seed: number, nowMs: number, fn: () => T): T {
  if (current) return fn(); // already inside one: keep its stream
  const rng = mulberry32(seed);
  const RealDate = Date;
  const realRandom = Math.random;
  class FrozenDate extends RealDate {
    constructor(...args: unknown[]) {
      if (args.length === 0) super(nowMs);
      else super(...(args as [number]));
    }
    static now(): number {
      return nowMs;
    }
  }
  current = { rng };
  Math.random = rng;
  globalThis.Date = FrozenDate as DateConstructor;
  try {
    const out = fn();
    if (out instanceof Promise) throw new Error("deterministic(): the function must be synchronous");
    return out;
  } finally {
    globalThis.Date = RealDate;
    Math.random = realRandom;
    current = null;
  }
}

/** A UUID: from the command's seed inside `deterministic`, random outside. */
export function cmdUuid(): string {
  if (!current) return randomUUID();
  const r = current.rng;
  const b = Array.from({ length: 16 }, () => Math.floor(r() * 256));
  b[6] = (b[6] & 0x0f) | 0x40; // version 4
  b[8] = (b[8] & 0x3f) | 0x80; // variant
  const h = b.map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
