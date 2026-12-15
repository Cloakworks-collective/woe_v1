// World lifecycle: seeding, the 10-minute tick (with catch-up), the daily
// reset, war reparations, and the era victory clocks (spec/overview.md).

import {
  CLAN_BUILDING_POINTS,
  NEWCOMER_SHIELD_HOURS,
  MARKET_PRICE_MAX,
  EXPERIENCE,
  HOLD_CLOCKS,
  ARMY_FLOORS,
  VACATION_TICKS_PER_ERA,
  TICKS_PER_HOUR,
  TURNS_PER_DAY,
  TURN_MINUTES,
  WAR,
} from "../constants";
import type { Race } from "../constants/races";
import {
  hallPenaltyFactor,
  departOnVacation,
  clanRevengeAgainst,
  researchDiscount,
  wonderHoldsClock,
  marketPrice,
  newClan,
  newEmpire,
  normalizeClan,
  normalizePlayer,
  processDailyReset,
  processSteward,
  processTurnTick,
  rankingScore,
  REVENGE_WINDOW_TICKS,
  type Clan,
  type Player,
  victoryHeadcount,
  type Resource,
} from "../engine";
import {
  ageFrozen,
  cloneWorld,
  invalidateWorldCache,
  loadWorld,
  pushChronicle,
  pushInbox,
  saveWorld,
  WorldConflictError,
  type ArchivedAge,
  type TickRun,
  type World,
  activeWorldId,
  CHRONICLE_SHOWN,
  type ChronicleEntry,
} from "./store";
import { readLogsNow, settleOutbox } from "./logs";
import { fetchServiceWorld, holdService, releaseService, worldServiceEnabled } from "./worldClient";
import { ageInPlay } from "./ages";
import { buildEraTables } from "./eraTables";
import { clanScore } from "./clanScore";
import { collectReparations, heldByReparations, reparationRoll, settleClanPolitics } from "./clanWorld";

export { REVENGE_WINDOW_TICKS };

// ── Presence & public empire numbers (ladder display) ───────────────────────

/** A ruler counts as Online within 15 minutes of their last page/command. */
/** World objects already swept by normalizePlayer/normalizeClan — see getWorld. */
const normalizedWorlds = new WeakSet<World>();

const ONLINE_WINDOW_MS = 15 * 60 * 1000;

export function isOnline(p: Player, now = Date.now()): boolean {
  return !!p.lastSeenAtMs && now - p.lastSeenAtMs < ONLINE_WINDOW_MS;
}

/** Does anyone still hold an open revenge against this player? True if some
 *  empire they attacked can still strike back (personal window), or a clan they
 *  bombarded holds a live clan-revenge against their banner. Gates vacation. */
export function revengePendingOn(world: World, playerId: string, tick: number): boolean {
  for (const q of Object.values(world.players)) {
    if (q.id === playerId) continue;
    if (
      q.recentAttackers.some(
        (a) =>
          a.playerId === playerId &&
          tick - a.tick <= REVENGE_WINDOW_TICKS &&
          !q.revengeUsed.includes(playerId),
      )
    ) {
      return true;
    }
  }
  const clanId = world.players[playerId]?.clanId;
  if (clanId) {
    for (const c of Object.values(world.clans)) {
      if (clanRevengeAgainst(c, clanId, tick)) return true;
    }
  }
  return false;
}

/** Public empire numbers ("ID" on the ladder): stable ordinals derived from
 *  founding order (joinedAtTick, then id) — no stored counter needed. */
export function empireNumbers(world: World): Map<string, number> {
  const ordered = Object.values(world.players).sort(
    (a, b) => a.joinedAtTick - b.joinedAtTick || a.id.localeCompare(b.id),
  );
  return new Map(ordered.map((p, i) => [p.id, i + 1]));
}

// ── Seeding ─────────────────────────────────────────────────────────────────

/**
 * A new, empty world: turn 0, no empires, no clans, an empty Bazaar. Every
 * empire in it is founded by someone — a player, a guest, or an AI ruler's
 * operator — through the same command. There are no hand-made ones.
 */
export function seedWorld(now = new Date()): World {
  const w: World = {
    meta: {
      tickNumber: 0,
      eraNumber: 1,
      eraName: "The First Dawn",
      eraStartedAtTick: 0,
      lastTickAt: now.toISOString(),
      overlordClocksMs: {},
      overlordAccruing: null,
      clanClocksMs: {},
      clanAccruing: null,
    },
    players: {},
    clans: {},
    orders: [],
    priceHistory: { food: [], wood: [], stone: [], ore: [] },
  };
  dawn(w);
  return w;
}

/** The line a new world opens its chronicle with. */
export function dawn(world: World): void {
  pushChronicle(
    world,
    "crown",
    `🌅 A new age dawns. Every ruler founds under a ${NEWCOMER_SHIELD_HOURS}-hour shield — let the race for the crown begin.`,
  );
}

/** The stand-in served while no age is open: empty, closed, never saved.
 *  Every command is refused; the pages say the next age has not opened. */
const g = globalThis as unknown as { __woeBetween?: World };
export function betweenAges(): World {
  if (!g.__woeBetween) {
    const w = seedWorld();
    w.meta.betweenAges = true;
    w.meta.eraName = "Between ages";
    w.meta.eraNumber = 0;
    w.outbox = [];
    g.__woeBetween = w;
  }
  return g.__woeBetween;
}

export async function getWorld(opts: { forceReload?: boolean } = {}): Promise<World> {
  // §14.2: when the single-writer service owns the world, read from it. All
  // writes go through it too (runCommand forwards), so this is read-only.
  if (worldServiceEnabled()) {
    const world = await fetchServiceWorld(opts);
    // Once per world OBJECT, not once per read. The cached snapshot is handed
    // back many times across a request window, and every hand-back used to
    // re-normalize every player and clan — idempotent work, repeated.
    if (!normalizedWorlds.has(world)) {
      for (const p of Object.values(world.players)) normalizePlayer(p);
      for (const c of Object.values(world.clans)) normalizeClan(c);
      normalizeMeta(world.meta);
      normalizedWorlds.add(world);
    }
    return world;
  }

  // Which age is in play: point the store at its world row and put its rules
  // in force before anything reads the world (spec/ages.md).
  const age = await ageInPlay(() => loadWorld({ forceReload: true }));
  if (age === undefined) return betweenAges();

  let world = await loadWorld(opts);
  if (!world) {
    world = seedWorld();
    if (age !== "legacy") {
      world.meta.ageId = age.id;
      world.meta.eraNumber = age.number;
      world.meta.eraName = age.name;
      if (age.beta) world.meta.beta = true;
    }
    try {
      await saveWorld(world);
    } catch (e) {
      if (!(e instanceof WorldConflictError)) throw e;
      // Another instance seeded the world first — adopt theirs.
      world = (await loadWorld({ forceReload: true }))!;
    }
  }
  // Bring legacy saves into the current shape (typed mercenaries; no warrior
  // pool; §14.3 ms hold clocks). Once per world OBJECT, as above: the store
  // hands the same cached snapshot back until something is saved.
  if (!normalizedWorlds.has(world)) {
    for (const p of Object.values(world.players)) normalizePlayer(p);
    for (const c of Object.values(world.clans)) normalizeClan(c);
    normalizeMeta(world.meta);
    normalizedWorlds.add(world);
  }
  return world;
}

/** Full-jitter backoff (the AWS formulation): sleep a uniform random slice of an
 *  exponentially growing ceiling. Retrying with no delay is the mistake — every
 *  loser of a race wakes at the same instant and collides again, so contention
 *  never resolves, it re-synchronises. The randomness is what pulls the herd
 *  apart; the exponent just keeps a busy moment from spinning. Five attempts
 *  cost under 400ms of waiting even in the worst case. */
const RETRY_BASE_MS = 25;
const RETRY_CAP_MS = 400;

export function retryDelayMs(attempt: number, rand: () => number = Math.random): number {
  const ceiling = Math.min(RETRY_CAP_MS, RETRY_BASE_MS * 2 ** (attempt - 1));
  return Math.floor(rand() * ceiling);
}

const defaultSleep = (ms: number): Promise<void> =>
  ms <= 0 ? Promise.resolve() : new Promise((r) => setTimeout(r, ms));

/**
 * The single safe way to mutate-and-persist the world under optimistic
 * concurrency (spec/architecture.md §14.1). Loads the world, takes a **private
 * copy**, runs `apply` on it (which mutates it and returns a result plus
 * whether it changed anything), then saves. If the save loses a
 * compare-and-swap race, it backs off, reloads a fresh world and **replays**
 * `apply` against it, up to `maxAttempts`. A read-only pass (`dirty: false`)
 * skips the save entirely — no write, no race.
 *
 * THE COPY IS LOAD-BEARING. `getWorld` returns the shared cached object, and
 * under Fluid Compute concurrent requests share one Node instance — so without
 * it, two commands mutate the same world. The first would serialize the
 * second's half-applied changes into its own write; the second would then lose
 * the CAS, reload a world already containing its effects, and apply its command
 * a second time. Isolating the draft is what makes replay safe rather than
 * cumulative.
 *
 * `apply` must be replay-safe: it may run more than once, each time on a fresh
 * world, so it should derive everything from the world it's handed (no reliance
 * on a prior attempt's mutations). RNG is fine — a replayed command simply
 * resolves fresh against current state, since the losing attempt never
 * persisted. `load`/`save`/`clone`/`sleep` are injectable for tests.
 */
export async function commitWithRetry<T>(
  apply: (world: World) => { result: T; dirty: boolean },
  opts: {
    maxAttempts?: number;
    load?: (forceReload: boolean) => Promise<World>;
    save?: (world: World) => Promise<void>;
    clone?: (world: World) => World;
    sleep?: (ms: number) => Promise<void>;
  } = {},
): Promise<T> {
  // Under the world service, the database is written only while it is held.
  if (worldServiceEnabled() && !opts.load && !serviceHeld()) {
    return withServiceHeld(() => commitWithRetry(apply, opts));
  }
  const max = opts.maxAttempts ?? 5;
  const load = opts.load ?? ((forceReload: boolean) => (serviceHeld() ? loadHeldWorld() : getWorld({ forceReload })));
  const save = opts.save ?? saveWorld;
  const clone = opts.clone ?? cloneWorld;
  const sleep = opts.sleep ?? defaultSleep;
  let lastConflict: unknown;
  for (let attempt = 0; attempt < max; attempt++) {
    if (attempt > 0) await sleep(retryDelayMs(attempt));
    const world = clone(await load(attempt > 0));
    // Entries already copied to the log table leave the draft (lib/server/logs.ts).
    await settleOutbox(world, activeWorldId());
    const { result, dirty } = apply(world);
    if (!dirty) return result; // pure read — nothing to persist, nothing to race
    try {
      await save(world);
      return result;
    } catch (e) {
      if (!(e instanceof WorldConflictError)) throw e;
      lastConflict = e;
      invalidateWorldCache(); // force the next attempt to re-fetch + re-version
    }
  }
  throw lastConflict ?? new WorldConflictError("world commit exhausted its retries");
}

// ── Writing past the world service ──────────────────────────────────────────

const gh = globalThis as unknown as { __woeHeld?: number };

/** True while this process holds the world service (see withServiceHeld). */
export const serviceHeld = (): boolean => (gh.__woeHeld ?? 0) > 0;

/**
 * Run `fn` with the world service saved and paused, so it may write the world
 * row in the database (admin actions, opening and ending ages); the service
 * reloads from the database afterwards. Without a service it simply runs `fn`.
 */
export async function withServiceHeld<T>(fn: () => Promise<T>): Promise<T> {
  if (!worldServiceEnabled() || serviceHeld()) return fn();
  await holdService();
  gh.__woeHeld = (gh.__woeHeld ?? 0) + 1;
  try {
    return await fn();
  } finally {
    gh.__woeHeld = (gh.__woeHeld ?? 1) - 1;
    invalidateWorldCache();
    await releaseService();
  }
}

/** The open age's world straight from the database, for a held commit. */
async function loadHeldWorld(): Promise<World> {
  const age = await ageInPlay(() => loadWorld({ forceReload: true }));
  if (age === undefined) return betweenAges();
  const world = await loadWorld({ forceReload: true });
  if (!world) throw new Error("The open age has no world row.");
  return world;
}

/**
 * The world with its clock current — for any route that only READS.
 *
 * The trap this replaces was `getWorld()` followed by a bare `runDueTicks(world)`:
 * that ticks every player on the SHARED cached object and then throws the result
 * away unpersisted. It never corrupted anything (the store's `lastTickAt` is
 * untouched, so the work is simply recomputed — the same structural idempotence
 * the heartbeat relies on), but it burned the work on every read and mutated the
 * object other in-flight requests are reading from.
 *
 * So: ask what is owed first. A tick lands once per 10 minutes, so nearly every
 * read owes nothing and returns immediately. When something IS owed it goes
 * through `commitWithRetry` like any other write — the ticks are persisted once,
 * by whoever noticed first, instead of recomputed by every reader.
 */
export async function getCurrentWorld(): Promise<World> {
  // §14.2: the service owns the clock; a read just fetches it.
  if (worldServiceEnabled()) return getWorld();
  const world = await getWorld();
  if (ticksDue(world) <= 0) return world;
  return commitWithRetry((w) => {
    const processed = runDueTicks(w);
    return { result: w, dirty: processed > 0 };
  });
}

// ── The tick ────────────────────────────────────────────────────────────────

/**
 * A guest has as long as the newcomer shield lasts — one number, not two
 * (spec/auth.md §4). A kingdom still unsaved when its shield runs out is
 * deleted here, and its account is noted for the sweep that removes the
 * anonymous sign-in behind it.
 *
 * Safe to delete outright: a guest can hold nothing that points back at them
 * from elsewhere in the world — no clan, no caravan, no battle, no message.
 *
 * The deadline is a fairness rule, not only a funnel one. A guest is unlisted
 * and cannot be struck, so without it one could grow in perfect safety for
 * weeks and step onto the ladder fully built.
 */
export function expireGuests(world: World): number {
  const tick = world.meta.tickNumber;
  let gone = 0;
  for (const p of Object.values(world.players)) {
    if (!p.guest || p.shieldUntilTick > tick) continue;
    if (p.accountId) (world.meta.expiredGuestAccounts ??= []).push(p.accountId);
    delete world.players[p.id];
    gone++;
  }
  return gone;
}

/**
 * Drop clan orders and asks a day after they lapse. They used to be pruned only
 * when a new one was made, so a quiet clan carried dead ones forever. The day
 * of grace is what the orders panel shows as "lapsed".
 */
export function pruneClanOrders(world: World, tick: number): void {
  const keep = <T extends { expiresAtTick: number }>(list: T[] | undefined): T[] | undefined =>
    list ? list.filter((x) => tick - x.expiresAtTick <= TURNS_PER_DAY) : list;
  for (const c of Object.values(world.clans)) {
    c.orders = keep(c.orders);
    c.asks = keep(c.asks);
  }
}

export function runOneTick(world: World, nowMs = Date.now()): void {
  world.meta.tickNumber += 1;
  const tick = world.meta.tickNumber;

  // Before anything is produced: an expired guest earns nothing more.
  expireGuests(world);

  const paying = reparationRoll(world, tick);
  for (const p of Object.values(world.players)) {
    const clan = p.clanId ? world.clans[p.clanId] : undefined;
    const before = { gold: p.gold, ...p.resources };
    const { player: next, events } = processTurnTick(p, {
      currentTick: tick,
      hallPenaltyFactor: hallPenaltyFactor(clan),
      researchDiscount: researchDiscount(clan),
      // p is replaced two lines down and never read again — see the waiver
      // note in processTurnTick for why this one call site may skip the clone.
      unsafeInPlace: true,
    });
    world.players[p.id] = next;
    for (const e of events) pushInbox(world, p.id, e);

    // War reparations: a share of what the realm made this turn, or of what it
    // was held to when the war began, goes to each clan it lost to.
    const owed = paying.get(p.id);
    if (owed) {
      collectReparations(next, owed, {
        gold: next.gold - before.gold,
        food: next.resources.food - before.food,
        wood: next.resources.wood - before.wood,
        stone: next.resources.stone - before.stone,
        ore: next.resources.ore - before.ore,
      });
    }

    // The Steward (premium): build/research queues + standing orders.
    if (next.premium) {
      const s = processSteward(world.players[p.id], tick);
      world.players[p.id] = s.player;
      for (const e of s.events) pushInbox(world, p.id, e);
    }
  }

  // Queued vacations: depart once every revenge window has closed (and the era
  // budget still has room). Done after the main pass so this tick's revenge
  // windows are settled.
  for (const p of Object.values(world.players)) {
    if (!p.vacationQueued || p.onVacation) continue;
    if ((p.vacationTicksUsed ?? 0) >= VACATION_TICKS_PER_ERA) {
      p.vacationQueued = false;
      pushInbox(world, p.id, {
        type: "info",
        detail: "Your queued vacation is void — your vacation days for this age are spent.",
      });
    } else if (!revengePendingOn(world, p.id, tick) && !heldByReparations(world, p.id, tick)) {
      // Stamped HERE, not when the queue was joined — the absence starts when
      // you actually leave, and the return shield is measured from it.
      departOnVacation(p, tick);
      pushInbox(world, p.id, {
        type: "info",
        detail: "The last revenge window against you has closed — you depart on vacation.",
      });
    }
  }

  // Clan politics turn with the hour: alliances run out, truces begin or
  // become peace, and wars nobody is fighting lapse. Every clock involved is
  // measured in hours, so this is fine-grained enough and off the hot path.
  if (tick % TICKS_PER_HOUR === 0) settleClanPolitics(world, tick);
  if (tick % TICKS_PER_HOUR === 0) pruneClanOrders(world, tick);

  // Market price history — one sample per hour, ~2 weeks kept.
  if (tick % TICKS_PER_HOUR === 0) {
    world.priceHistory ??= { food: [], wood: [], stone: [], ore: [] };
    for (const r of ["food", "wood", "stone", "ore"] as const) {
      const series = world.priceHistory[r];
      series.push({ t: tick, p: marketPrice(world.orders, r, tick) });
      if (series.length > 336) series.splice(0, series.length - 336);
    }
  }

  // Daily reset — recruitment then scattering.
  // Dawn, on each ruler's OWN clock. A player in Delhi and one in New York
  // should both be able to be awake for their recruitment, so the hour is
  // theirs to set once an era (see setRecruitHour). An empire that has never
  // moved it has no `nextRecruitAtTick` and keeps the old global dawn, which
  // means no migration for anyone already playing.
  for (const p of Object.values(world.players)) {
    const due = p.nextRecruitAtTick;
    const dawn = due === undefined ? tick % TURNS_PER_DAY === 0 : tick >= due;
    if (!dawn) continue;
    const { player: next, events } = processDailyReset(p, tick);
    next.lastRecruitAtTick = tick;
    // Anchored to the schedule, not to `tick`, so a catch-up run cannot drift
    // a ruler's dawn later and later.
    next.nextRecruitAtTick = (due ?? tick) + TURNS_PER_DAY;
    world.players[p.id] = next;
    for (const e of events) pushInbox(world, p.id, e);
  }

  updateCrown(world, nowMs);
}

/** Process all wall-clock-due ticks (10 minutes each). Idempotent catch-up. */
/** How much heartbeat history the Crown Chamber keeps. */
const TICK_LOG_MS = 7 * 24 * 60 * 60 * 1000;

/** Append a heartbeat entry and drop anything older than a week. */
function recordTickRun(world: World, entry: TickRun): void {
  const log = world.tickLog ?? [];
  log.push(entry);
  const cutoff = Date.now() - TICK_LOG_MS;
  world.tickLog = log.filter((r) => Date.parse(r.at) >= cutoff);
}

/** How many ticks the wall clock owes this world — the whole basis of the
 *  heartbeat's idempotence, and cheap enough to ask before deciding whether a
 *  request needs to take the write path at all.
 *
 *  A WON AGE OWES NOTHING. Once someone has taken the crown the world stops:
 *  no production, no growth, no clocks. `eraReset` builds a fresh world with a
 *  fresh `lastTickAt`, so nothing accumulates while the age sits sealed and the
 *  next era does not open owing a backlog. */
export function ticksDue(world: World, now = new Date()): number {
  if (ageFrozen(world)) return 0;
  const last = new Date(world.meta.lastTickAt).getTime();
  return Math.floor((now.getTime() - last) / (TURN_MINUTES * 60 * 1000));
}

/** What a PLAYER's request will catch up inline: an hour of missed ticks —
 *  enough to absorb a cron hiccup invisibly. Anything deeper is the cron's
 *  marathon (see runDueTicks), not a random page view's problem: whoever's
 *  request lands first after downtime should not stand behind a replay of the
 *  whole gap while their page hangs. */
export const REQUEST_CATCH_UP_CAP = 6;
/** The most ticks one catch-up will ever run: two weeks of turns. */
const CATCH_UP_CAP = 2016;

export function runDueTicks(world: World, now = new Date(), cap?: number): number {
  if (ageFrozen(world)) return 0; // the age is over — the world does not move
  const last = new Date(world.meta.lastTickAt).getTime();
  const step = TURN_MINUTES * 60 * 1000;
  const due = ticksDue(world, now);
  // Two weeks of downtime is the most we will replay in one go. Beyond that the
  // excess is DISCARDED, not deferred — lastTickAt jumps to the end of what we
  // actually ran, so the lost time never comes back. It is recorded loudly
  // below rather than swallowed.
  const capped = Math.min(due, cap ?? CATCH_UP_CAP);
  if (capped <= 0) return 0; // nothing due — not worth a log line

  // Each caught-up tick is credited at its own scheduled wall-clock time so the
  // §14.3 hold clocks stay monotonic through a catch-up run.
  const startedAt = Date.now();
  try {
    for (let i = 0; i < capped; i++) runOneTick(world, last + (i + 1) * step);
    world.meta.lastTickAt = new Date(last + capped * step).toISOString();
  } catch (e) {
    // Record the failure on the world before rethrowing, so a crashed tick is
    // visible in the Chamber rather than only in a server log nobody reads.
    recordTickRun(world, {
      at: new Date().toISOString(),
      tick: world.meta.tickNumber,
      processed: capped,
      ms: Date.now() - startedAt,
      ok: false,
      error: e instanceof Error ? e.message : String(e),
    });
    throw e;
  }
  recordTickRun(world, {
    at: new Date().toISOString(),
    tick: world.meta.tickNumber,
    processed: capped,
    ms: Date.now() - startedAt,
    ok: true,
    ...(due > CATCH_UP_CAP
      ? { error: `clock ran ${due} ticks behind; ${due - CATCH_UP_CAP} were discarded at the catch-up cap` }
      : {}),
  });
  return capped;
}

// ── Victory clocks (spec/overview.md) ────────────────────────────────────────

export { clanScore };

/** Milliseconds a completed cumulative hour is worth, and a tick's worth (for
 *  migrating legacy tick-counted clocks). */
export const MS_PER_HOUR = 3_600_000;
const TICK_MS = TURN_MINUTES * 60 * 1000;

/** A read-only view of a holder's hold time as of `nowMs`: cumulative closed
 *  intervals plus the current open one, and the live streak (the open interval). */
export interface HoldView {
  holderId?: string;
  cumMs: number;
  streakMs: number;
}

function holdView(clocksMs: Record<string, number>, accruing: { id: string; sinceMs: number } | null, nowMs: number): HoldView {
  if (!accruing) return { cumMs: 0, streakMs: 0 };
  const open = Math.max(0, nowMs - accruing.sinceMs);
  return { holderId: accruing.id, cumMs: (clocksMs[accruing.id] ?? 0) + open, streakMs: open };
}

/** The reigning empire's hold as of `nowMs` (default now). */
export function overlordHold(world: World, nowMs = Date.now()): HoldView {
  return holdView(world.meta.overlordClocksMs ?? {}, world.meta.overlordAccruing ?? null, nowMs);
}

/** The reigning clan's hold as of `nowMs` (default now). */
export function clanHold(world: World, nowMs = Date.now()): HoldView {
  return holdView(world.meta.clanClocksMs ?? {}, world.meta.clanAccruing ?? null, nowMs);
}

/**
 * Transition an accrual interval. When the eligible holder changes (a new #1, or
 * the current one dropping below the floor / losing the top), the outgoing
 * holder's open interval is closed — its exact elapsed ms credited to the
 * cumulative map — and a fresh interval opens for the new eligible holder (or
 * none). Returns the new open interval. Unchanged holder → the interval keeps
 * running (its ms are read live by `holdView`).
 */
function advanceAccrual(
  clocksMs: Record<string, number>,
  accruing: { id: string; sinceMs: number } | null,
  eligibleId: string | undefined,
  nowMs: number,
): { id: string; sinceMs: number } | null {
  if ((eligibleId ?? null) === (accruing?.id ?? null)) return accruing;
  if (accruing) clocksMs[accruing.id] = (clocksMs[accruing.id] ?? 0) + Math.max(0, nowMs - accruing.sinceMs);
  return eligibleId ? { id: eligibleId, sinceMs: nowMs } : null;
}

/**
 * §14.3 — event-driven, millisecond-accurate hold clocks. Called after every
 * command *and* every tick (i.e. every state change that can reorder the
 * ladder), not sampled once per 10-minute tick. Credits the crown-holder by
 * exact elapsed ms, so in the endgame the crown can flip many times inside a
 * tick and each holder is credited precisely for the moment they held it.
 */
/**
 * A victory clock changing hands is world news: who started one, who took it
 * from whom, whose stopped. (Being #1 alone is not — the top of the ladder can
 * trade places all day, and the clocks are what decide the age.)
 */
function clockNews(world: World, crown: string, was: string | false | undefined, now: string | false | undefined): void {
  if (now && was) pushChronicle(world, "crown", `⏳ ${now} snatches ${crown}'s clock from ${was}!`);
  else if (now) pushChronicle(world, "crown", `⏳ ${now} starts ${crown}'s clock — hold it ${HOLD_CLOCKS.CUMULATIVE_HOURS} hours and the age is theirs.`);
  else if (was) pushChronicle(world, "crown", `⏳ ${was}'s clock for ${crown} stops.`);
}

export function updateCrown(world: World, nowMs = Date.now()): void {
  if (ageFrozen(world)) return;
  // Guests are unlisted, so they are never #1 and never hold a clock.
  const players = Object.values(world.players).filter((p) => !p.guest);
  if (players.length === 0) return;

  // ── Grand Overlord ──
  // Score every player ONCE. The reduce used to call rankingScore — which
  // builds the whole breakdown — twice per comparison, so a 200-player world
  // paid ~400 breakdown builds per tick and a two-week catch-up run paid
  // eight hundred thousand. This runs every tick; it is the hottest line in
  // the game's clock.
  const scores = new Map(players.map((p) => [p.id, rankingScore(p)]));
  const top = players.reduce((a, b) => ((scores.get(b.id) ?? 0) > (scores.get(a.id) ?? 0) ? b : a));

  // Who is #1 is kept, but no longer cried abroad each time it changes: the
  // top of the ladder can trade places all day. The realm hears about the
  // CLOCKS instead — see clockNews.
  world.meta.crownHolderId = top.id;

  // Only the #1 accrues, and only with a real army standing AND clean hands.
  //
  // NEVER-CLANNED is the load-bearing half. Without it the dominant strategy is
  // to join a clan, take its vault, its Works and its protection all era, leave
  // at the end, and take the solo crown on wealth the clan built. The individual
  // title is for someone who did it alone, so it asks that they *always* were.
  // One day of membership disqualifies for the age — see `everJoinedClan`.
  const soloEligible =
    victoryHeadcount(top) >= ARMY_FLOORS.INDIVIDUAL && !top.everJoinedClan && !top.clanId;
  const overlordEligible = soloEligible ? top.id : undefined;
  // Tell the affected rulers whenever their Grand Overlord clock starts/stops.
  const prevOverlord = world.meta.overlordAccruing?.id;
  if (prevOverlord !== overlordEligible) {
    if (prevOverlord)
      pushInbox(world, prevOverlord, { type: "crownClock", scope: "overlord", gained: false, who: world.players[prevOverlord]?.name ?? "" });
    if (overlordEligible)
      pushInbox(world, overlordEligible, { type: "crownClock", scope: "overlord", gained: true, who: world.players[overlordEligible]?.name ?? "" });
    clockNews(world, "the Grand Overlord", prevOverlord && world.players[prevOverlord]?.name, overlordEligible && world.players[overlordEligible]?.name);
  }
  world.meta.overlordClocksMs ??= {};
  world.meta.overlordAccruing = advanceAccrual(world.meta.overlordClocksMs, world.meta.overlordAccruing ?? null, overlordEligible, nowMs);

  const oh = overlordHold(world, nowMs);
  if (oh.holderId && oh.cumMs >= HOLD_CLOCKS.CUMULATIVE_HOURS * MS_PER_HOUR && oh.streakMs >= HOLD_CLOCKS.STREAK_HOURS * MS_PER_HOUR) {
    world.meta.winner = { kind: "overlord", id: oh.holderId, name: world.players[oh.holderId]?.name ?? "", atTick: world.meta.tickNumber };
    pushChronicle(
      world,
      "crown",
      `🏆 ${world.players[oh.holderId]?.name} is proclaimed GRAND OVERLORD — the age ends, and the next shall bear this name!`,
    );
    return;
  }

  // ── Clan victory ──
  const clans = Object.values(world.clans);
  if (clans.length === 0) return;
  // Same rule as the player reduce above: clanScore sums rankingScore over
  // every member, so calling it inside the comparator was quadratic twice
  // over. Once per clan, then compare numbers.
  const clanScores = new Map(clans.map((c) => [c.id, clanScore(world, c, scores)]));
  const topClan = clans.reduce((a, b) => ((clanScores.get(b.id) ?? 0) > (clanScores.get(a.id) ?? 0) ? b : a));
  const clanPeople = topClan.members.reduce(
    (sum, id) => sum + (world.players[id] ? victoryHeadcount(world.players[id]) : 0),
    0,
  );
  const frozen = (topClan.clockFrozenUntilTick ?? 0) > world.meta.tickNumber;
  // A COMPLETED WONDER is the clan's price of entry. The floor proves the
  // banner has a people; the Wonder proves it can build — and it is the single
  // most expensive thing in the game, gated behind Clan Storage 10, so it
  // cannot be rushed by one rich member in an afternoon. Without it a clan
  // could take the age purely by mustering troops, and the whole clan economy
  // (the pool, the 3× rule, the deep Storage the Wonder needs) would be
  // optional decoration.
  // It must also STAND: cracked below WONDER_CLOCK_MIN_HEALTH it holds no
  // clock, and the clock waits (it does not reset) until it is mended.
  const wonderDone = wonderHoldsClock(topClan);
  const clanEligible =
    clanPeople >= ARMY_FLOORS.CLAN && wonderDone && !frozen ? topClan.id : undefined;
  // Tell every member of the affected clan when the Clan Victory clock starts/stops.
  const prevClan = world.meta.clanAccruing?.id;
  if (prevClan !== clanEligible) {
    const notify = (clanId: string, gained: boolean) => {
      const c = world.clans[clanId];
      if (!c) return;
      for (const m of c.members) pushInbox(world, m, { type: "crownClock", scope: "clan", gained, who: c.name });
    };
    if (prevClan) notify(prevClan, false);
    if (clanEligible) notify(clanEligible, true);
    clockNews(world, "the clan crown", prevClan && world.clans[prevClan]?.name, clanEligible && world.clans[clanEligible]?.name);
  }
  world.meta.clanClocksMs ??= {};
  world.meta.clanAccruing = advanceAccrual(world.meta.clanClocksMs, world.meta.clanAccruing ?? null, clanEligible, nowMs);

  const ch = clanHold(world, nowMs);
  if (ch.holderId && ch.cumMs >= HOLD_CLOCKS.CUMULATIVE_HOURS * MS_PER_HOUR && ch.streakMs >= HOLD_CLOCKS.STREAK_HOURS * MS_PER_HOUR) {
    world.meta.winner = { kind: "clan", id: ch.holderId, name: world.clans[ch.holderId]?.name ?? "", atTick: world.meta.tickNumber };
    pushChronicle(
      world,
      "crown",
      `🏆 The clan ${world.clans[ch.holderId]?.name} seizes CLAN VICTORY — the age ends, and the next shall bear their name!`,
    );
  }
}

/** Bring a legacy world's meta into the §14.3 ms shape (tick-counted clocks →
 *  ms; streaks dropped — they re-open on the next `updateCrown`). Idempotent. */
export function normalizeMeta(meta: World["meta"]): void {
  const legacy = meta as unknown as Record<string, unknown>;
  if (!meta.overlordClocksMs) {
    meta.overlordClocksMs = {};
    const old = legacy.overlordClocks as Record<string, number> | undefined;
    if (old) for (const [id, t] of Object.entries(old)) meta.overlordClocksMs[id] = t * TICK_MS;
  }
  if (meta.overlordAccruing === undefined) meta.overlordAccruing = null;
  if (!meta.clanClocksMs) {
    meta.clanClocksMs = {};
    const old = legacy.clanClocks as Record<string, number> | undefined;
    if (old) for (const [id, t] of Object.entries(old)) meta.clanClocksMs[id] = t * TICK_MS;
  }
  if (meta.clanAccruing === undefined) meta.clanAccruing = null;
  delete legacy.overlordClocks;
  delete legacy.overlordStreak;
  delete legacy.clanClocks;
  delete legacy.clanStreak;
}

// ── Era transition (spec/overview.md) ────────────────────────────────────────

/** Seal an age: its page in the Annals — chronicle, final ladder, war records
 *  and the frozen leaderboards. Pure; the caller stores it with the age. */
export function sealAge(
  world: World,
  /** The age's chronicle, newest first. The caller reads it from the log
   *  table; by default, what is to hand (the outbox, or memory). */
  entries: ChronicleEntry[] = readLogsNow<ChronicleEntry>(world, activeWorldId(), { kind: "chronicle", limit: CHRONICLE_SHOWN }),
): ArchivedAge {
  const winner = world.meta.winner;
  const finalLadder = Object.values(world.players)
    .filter((p) => !p.guest) // unlisted in life, unlisted in the history books
    .map((p) => ({ name: p.name, score: rankingScore(p) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 10);
  return {
    eraNumber: world.meta.eraNumber,
    eraName: world.meta.eraName,
    winnerName: winner?.name,
    winnerKind: winner?.kind,
    sealedAt: new Date().toISOString(),
    entries,
    finalLadder,
    records: world.eraRecords,
    // Freeze the full leaderboard set now — the ladders, Lords & Ladies and
    // civil feats read the live empires, which are gone once the age is.
    // No clan links: the banners are gone once the age is sealed.
    sealedTables: buildEraTables(world, { link: false }),
  };
}

/** Seal the age and build the next world in one go, named for the winner.
 *  The admin console now ends an age and opens the next as separate steps
 *  (lib/server/ageLifecycle.ts); this stays for the engine's own tests. */
export function eraReset(world: World): World {
  const winnerName = world.meta.winner?.name ?? "an Unnamed Victor";
  const sealed = sealAge(world);
  const fresh = seedWorld();
  fresh.meta.eraNumber = world.meta.eraNumber + 1;
  fresh.meta.eraName = `The Era of ${winnerName}`;
  // How many AI rulers the admin asked for carries into the next age.
  if (world.meta.botPlan) fresh.meta.botPlan = world.meta.botPlan;
  fresh.chronicleArchive = [...(world.chronicleArchive ?? []), sealed];
  pushChronicle(
    fresh,
    "crown",
    `📜 ${fresh.meta.eraName} begins, in the shadow of ${winnerName}'s triumph. Every ruler founds under a ${NEWCOMER_SHIELD_HOURS}-hour shield.`,
  );
  return fresh;
}


// ── Clock health ────────────────────────────────────────────────────────────

export interface TickHealth {
  /** Ticks owed right now. Zero on a healthy clock; anything large means the
   *  heartbeat has been missing and the next player to act pays for all of it. */
  behind: number;
  minutesBehind: number;
  lastTickAt: string;
  tick: number;
  /** Did the most recent run throw? A failed run leaves the clock stalled, and
   *  nothing retries on its own — the next caller simply tries again, which is
   *  safe because the work is derived from timestamps rather than queued. */
  lastRunOk: boolean;
  lastRunError?: string;
  /** True once the backlog exceeds what one catch-up will replay: from here on
   *  every further minute of silence is time permanently lost. */
  losingTime: boolean;
  /** The age has been won and the world is deliberately stopped. Reported so a
   *  sealed era reads as healthy rather than as a heartbeat that has died —
   *  otherwise the dead-man switch pages someone every night until an admin
   *  gets round to closing the age. */
  eraOver: boolean;
}

export function tickHealth(world: World, now = new Date()): TickHealth {
  const last = new Date(world.meta.lastTickAt).getTime();
  const eraOver = !!world.meta.winner;
  // A stopped age owes nothing, so it is not "behind" — see ticksDue.
  const behind = eraOver ? 0 : Math.max(0, Math.floor((now.getTime() - last) / (TURN_MINUTES * 60 * 1000)));
  const runs = world.tickLog ?? [];
  const lastRun = runs[runs.length - 1];
  return {
    behind,
    eraOver,
    minutesBehind: eraOver ? 0 : Math.round(((now.getTime() - last) / 60000) * 10) / 10,
    lastTickAt: world.meta.lastTickAt,
    tick: world.meta.tickNumber,
    lastRunOk: lastRun ? lastRun.ok : true,
    lastRunError: lastRun && !lastRun.ok ? lastRun.error : undefined,
    losingTime: !eraOver && behind > CATCH_UP_CAP,
  };
}
