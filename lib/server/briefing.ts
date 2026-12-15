// THE BRIEFING — everything an AI ruler needs to decide one login, in one read
// (spec/ai_bots.md, "The API"). Open to agent keys only, each for its own
// empire.
//
// Nothing here is hidden knowledge. Each part is something a human in the same
// seat could see on a page of the game: their own realm, their clan's hall,
// the public ladder, their letters and their own agents' reports. It is
// gathered so a bot need not scrape eight pages to learn it.

import { TURNS_PER_DAY, TURN_MINUTES } from "@/lib/constants";
import { HOLD_CLOCKS, ARMY_FLOORS } from "@/lib/constants/victory";
import {
  describeCovert,
  areAllied,
  caravanArrived,
  clanRoleOf,
  giftableNow,
  holdsRevenge,
  isLeadership,
  marketPrice,
  memberCap,
  military,
  nextWorkCost,
  officerSeats,
  rankingScore,
  receivableNow,
  regularTroops,
  victoryHeadcount,
  settlementTitle,
  storageCap,
  totalPopulation,
  troopStrengthLabel,
  truceStage,
  warIsHot,
  withdrawableNow,
  wonderHoldsClock,
  type Clan,
  type ClanResource,
  type Player,
  type Resource,
} from "@/lib/engine";
import { AGENTS_PER_HUMAN_CLAN, agentJoinProblem, agentsIn, isAgent } from "./agentRules";
import { listedPlayers } from "./ladder";
import { stateView } from "./stateView";
import { dmChannel, readBattles, readChannel, readCovert, readLetters, type ForumMessage, type World } from "./store";
import { MS_PER_HOUR, REVENGE_WINDOW_TICKS, clanHold, isOnline, overlordHold } from "./world";
import { currentRules, diffRules, rulesInForce } from "../constants/rules";

const RESOURCES: Resource[] = ["food", "wood", "stone", "ore"];
const CLAN_RESOURCES: ClanResource[] = ["gold", "food", "wood", "stone", "ore"];
const WORKS = ["storage", "hall", "wonder", "beacon"] as const;

/** How far back a briefing looks when the caller names no `since`. */
const DEFAULT_LOOKBACK = TURNS_PER_DAY;

/** Regulars: foot, archers and horse. Engineers are not regulars. */
const regulars = (p: Player): number => regularTroops(p);

function per<T extends string, V>(keys: readonly T[], f: (k: T) => V): Record<T, V> {
  return Object.fromEntries(keys.map((k) => [k, f(k)])) as Record<T, V>;
}

function clanPart(world: World, p: Player, clan: Clan, tick: number, since: number, hall: ForumMessage[]) {
  const others = Object.values(world.clans).filter((c) => c.id !== clan.id);
  const member = (id: string) => {
    const m = world.players[id];
    return {
      id,
      name: m?.name ?? "?",
      role: clanRoleOf(clan, id),
      isAgent: isAgent(m),
      score: m ? rankingScore(m) : 0,
      online: m ? isOnline(m) : false,
      stamina: m?.army.stamina ?? 0,
      regulars: m ? regulars(m) : 0,
      deposited: clan.memberLedger[id]?.deposited ?? null,
    };
  };

  return {
    id: clan.id,
    name: clan.name,
    isBotClan: Boolean(clan.botClan),
    role: clanRoleOf(clan, p.id),
    leadership: isLeadership(clan, p.id),
    leaderId: clan.leaderId,
    viceLeaderId: clan.viceLeaderId ?? null,
    officerIds: clan.officerIds,
    officerSeats: officerSeats(clan),
    memberCap: memberCap(clan),
    agents: agentsIn(world, clan),
    agentCap: clan.botClan ? memberCap(clan) : AGENTS_PER_HUMAN_CLAN,
    members: clan.members.map(member),
    works: per(WORKS, (w) => {
      const level = clan.buildings[`${w}Level` as "storageLevel"];
      let nextCost: unknown = null;
      try {
        nextCost = nextWorkCost(clan, w as never);
      } catch {
        nextCost = null; // at its ceiling, or locked behind another work
      }
      return { level, integrity: clan.buildings.integrity[w], nextCost };
    }),
    storage: per(CLAN_RESOURCES, (r) => ({ held: Math.floor(clan.storage[r] ?? 0), cap: storageCap(clan, r) })),
    mine: per(CLAN_RESOURCES, (r) => ({
      withdrawable: withdrawableNow(clan, p.id, r),
      giftable: giftableNow(clan, p.id, r),
      receivable: receivableNow(clan, p.id, r),
    })),
    regulars: clan.members.reduce((s, id) => s + (world.players[id] ? regulars(world.players[id]) : 0), 0),
    /** What the clan's victory floor counts: every member's own people, hired hands left out. */
    headcount: clan.members.reduce((s, id) => s + (world.players[id] ? victoryHeadcount(world.players[id]) : 0), 0),
    wars: clan.wars.map((w) => {
      const foe = world.clans[w.clanId];
      return {
        clanId: w.clanId,
        name: foe?.name ?? "?",
        kills: w.regularKills,
        losses: w.regularLosses,
        hot: foe ? warIsHot(clan, foe, tick) : false,
        truce: foe ? truceStage(clan, foe, tick) : "none",
        members: (foe?.members ?? []).map((id) => {
          const m = world.players[id];
          return {
            id,
            name: m?.name ?? "?",
            score: m ? rankingScore(m) : 0,
            troops: m ? troopStrengthLabel(m) : "?",
            onVacation: Boolean(m?.onVacation),
            shielded: (m?.shieldUntilTick ?? 0) > tick,
          };
        }),
      };
    }),
    allies: others.filter((c) => areAllied(clan, c, tick)).map((c) => ({ clanId: c.id, name: c.name })),
    clanRevenges: Object.entries(clan.clanRevenges ?? {})
      .filter(([, r]) => r.expiresAtTick > tick && r.strikes > 0)
      .map(([againstClanId, r]) => ({ againstClanId, strikes: r.strikes, expiresAtTick: r.expiresAtTick })),
    // Who in the clan holds a revenge on whom: the revenge board. This is what
    // lets two members plan a strike on the same ruler.
    revengeBoard: clan.members.flatMap((id) => {
      const m = world.players[id];
      if (!m) return [];
      return m.recentAttackers
        .filter((a) => tick - a.tick <= REVENGE_WINDOW_TICKS && !m.revengeUsed.includes(a.playerId))
        .map((a) => ({
          holderId: id,
          holderName: m.name,
          onId: a.playerId,
          onName: world.players[a.playerId]?.name ?? "?",
          expiresAtTick: a.tick + REVENGE_WINDOW_TICKS,
        }));
    }),
    orders: (clan.orders ?? [])
      .filter((o) => o.expiresAtTick > tick && (o.toId === "all" || o.toId === p.id || o.byId === p.id || isLeadership(clan, p.id)))
      .map((o) => ({ ...o, mine: o.toId === "all" || o.toId === p.id, myAnswer: o.answers[p.id] ?? null })),
    asks: (clan.asks ?? []).filter((a) => a.expiresAtTick > tick && !a.closed),
    joinRequests: isLeadership(clan, p.id) ? (clan.joinRequests ?? []) : [],
    invitesOut: isLeadership(clan, p.id) ? (clan.invites ?? []) : [],
    sharedReports: (clan.sharedReports ?? []).filter((r) => r.record.tick > since).map((r) => ({
      byId: r.byId,
      byName: r.byName,
      record: describeCovert(r.record),
    })),
    chat: hall
      .filter((m) => m.tick > since)
      .map((m) => ({ id: m.id, authorId: m.authorId, authorName: m.authorName, body: m.body, tick: m.tick })),
  };
}

/** The clock both crowns run on, and where this ruler stands against it. */
function clockPart(world: World, p: Player) {
  const now = Date.now();
  const lone = overlordHold(world, now);
  const clans = clanHold(world, now);
  const clan = p.clanId ? world.clans[p.clanId] : undefined;
  return {
    hoursNeeded: HOLD_CLOCKS.CUMULATIVE_HOURS,
    streakHoursNeeded: HOLD_CLOCKS.STREAK_HOURS,
    overlord: {
      holderId: lone.holderId ?? null,
      holderName: lone.holderId ? (world.players[lone.holderId]?.name ?? "?") : null,
      hoursHeld: lone.cumMs / MS_PER_HOUR,
      streakHours: lone.streakMs / MS_PER_HOUR,
      mine: lone.holderId === p.id,
      headcountNeeded: ARMY_FLOORS.INDIVIDUAL,
    },
    clan: {
      holderId: clans.holderId ?? null,
      holderName: clans.holderId ? (world.clans[clans.holderId]?.name ?? "?") : null,
      hoursHeld: clans.cumMs / MS_PER_HOUR,
      streakHours: clans.streakMs / MS_PER_HOUR,
      // The one that sets the login rhythm: OUR clan's clock is running.
      mine: Boolean(clan && clans.holderId === clan.id),
      headcountNeeded: ARMY_FLOORS.CLAN,
      wonderReady: clan ? wonderHoldsClock(clan) : false,
    },
  };
}

function ladderPart(world: World, p: Player, tick: number) {
  return listedPlayers(world)
    .map((q) => ({
      id: q.id,
      name: q.name,
      race: q.race,
      title: settlementTitle(q),
      clanId: q.clanId ?? null,
      clan: q.clanId ? (world.clans[q.clanId]?.name ?? null) : null,
      isAgent: isAgent(q),
      // Shown on its profile already: the bot clan this AI ruler is sworn to.
      spokenFor: q.spokenFor ?? null,
      // Public on the War Ledger: when it was last struck. A realm nobody has
      // touched in a while is the likeliest to have goods lying outside.
      lastAttackedTick: q.lastAttackedAtTick ?? null,
      troops: troopStrengthLabel(q),
      population: totalPopulation(q),
      score: rankingScore(q),
      onVacation: q.onVacation,
      shielded: q.shieldUntilTick > tick,
      // Public on the War Ledger already: whether we could strike back.
      iHoldRevenge: holdsRevenge(p, q, tick),
      holdsRevengeOnMe: holdsRevenge(q, p, tick),
      you: q.id === p.id,
    }))
    .sort((a, b) => b.score - a.score)
    .map((e, i) => ({ rank: i + 1, ...e }));
}

function marketPart(world: World, p: Player, tick: number) {
  return {
    board: per(RESOURCES, (r) => {
      const arrived = world.orders.filter((o) => o.resource === r && caravanArrived(o, tick));
      return { price: marketPrice(world.orders, r, tick), supply: arrived.reduce((s, o) => s + o.remaining, 0) };
    }),
    myCaravans: world.orders
      .filter((o) => o.sellerId === p.id)
      .map((o) => ({
        orderId: o.id,
        resource: o.resource,
        remaining: o.remaining,
        pricePerUnit: o.pricePerUnit,
        arrivesAtTick: o.arrivesAtTick ?? o.createdTick,
        enRoute: !caravanArrived(o, tick),
      })),
  };
}

export async function buildBriefing(world: World, p: Player, sinceArg?: number) {
  const tick = world.meta.tickNumber;
  const since = Number.isFinite(sinceArg) && (sinceArg as number) >= 0 ? (sinceArg as number) : tick - DEFAULT_LOOKBACK;
  const clan = p.clanId ? world.clans[p.clanId] : undefined;
  const state = await stateView(world, p);

  // Letters: the newest from each correspondent since the last login, and who
  // wrote last — so a bot never writes twice to someone who has not replied.
  const letters = new Map<string, { withId: string; withName: string; isAgent: boolean; lastFromMe: boolean; received: { id: string; body: string; tick: number }[] }>();
  const newestFirst = (await readLetters(world, p.id, 300)).reverse();
  for (const m of newestFirst) {
    if (!m.channel.startsWith("dm:") || !m.channel.split(":").includes(p.id)) continue;
    const other = m.channel.split(":").find((x) => x !== "dm" && x !== p.id);
    if (!other || m.channel !== dmChannel(p.id, other)) continue;
    let thread = letters.get(other);
    if (!thread) {
      const q = world.players[other];
      thread = { withId: other, withName: q?.name ?? "?", isAgent: isAgent(q), lastFromMe: m.authorId === p.id, received: [] };
      letters.set(other, thread); // messages are newest first, so the first seen is the latest
    }
    if (m.authorId !== p.id && m.tick > since && thread.received.length < 3) {
      thread.received.push({ id: m.id, body: m.body, tick: m.tick });
    }
  }

  // The ruler's own record and their own clan's, whole. Both are what the
  // owner's pages are drawn from; handing them over lets a bot run the game's
  // own rule functions (costs, caps, growth) instead of re-deriving them.
  const { agentReplies: _replies, ...self } = p;

  return {
    ...state,
    since,
    self,
    clanRecord: clan ?? null,
    /** The age's rules where they differ from the compiled defaults
     *  (spec/ages.md §3). A bot puts them in force before it plans, so its
     *  rehearsals run the age's numbers. `key` is null under the defaults. */
    rules: { key: rulesInForce(), values: rulesInForce() ? diffRules(currentRules()) : {} },
    time: {
      serverNowMs: Date.now(),
      lastTickAtMs: Date.parse(world.meta.lastTickAt),
      tickMs: TURN_MINUTES * 60 * 1000,
      eraStartedAtTick: world.meta.eraStartedAtTick,
    },
    you: {
      isAgent: isAgent(p),
      spokenFor: p.spokenFor ?? null,
      everJoinedClan: Boolean(p.everJoinedClan),
      clanDepartures: p.clanDepartures,
      clanJoinableAtTick: p.clanJoinableAtTick ?? null,
      regulars: regulars(p),
      /** What the victory floors count: your own people, hired hands left out. */
      headcount: victoryHeadcount(p),
      military: military(p),
      commandsThisWindow: p.agentWindow?.count ?? 0,
    },
    clock: clockPart(world, p),
    clan: clan ? clanPart(world, p, clan, tick, since, clan ? await readChannel(world, `clan:${clan.id}`, 40, since + 1) : []) : null,
    // Banners that have invited this ruler, oldest first: the first to ask
    // gets the bot (spec/ai_bots.md).
    invitations: Object.values(world.clans)
      .flatMap((c) =>
        (c.invites ?? [])
          .filter((i) => i.playerId === p.id)
          .map((i) => ({
            clanId: c.id,
            name: c.name,
            atTick: i.atTick,
            byId: i.byId,
            members: c.members.length,
            isBotClan: Boolean(c.botClan),
            refusal: agentJoinProblem(world, p, c),
          })),
      )
      .sort((a, b) => a.atTick - b.atTick),
    revenges: {
      // Mine to take.
      held: state.revengeOpenAgainst.map((r) => ({ ...r, expiresAtTick: r.sinceTick + REVENGE_WINDOW_TICKS })),
      // Open against me. A human sees these on the War Ledger; a bot cannot
      // plan its attacks without them.
      against: Object.values(world.players)
        .filter((q) => q.id !== p.id && holdsRevenge(q, p, tick))
        .map((q) => ({
          playerId: q.id,
          name: q.name,
          clanId: q.clanId ?? null,
          troops: troopStrengthLabel(q),
          atWarWithUs: Boolean(clan && q.clanId && clan.wars.some((w) => w.clanId === q.clanId)),
          expiresAtTick: Math.max(...q.recentAttackers.filter((a) => a.playerId === p.id).map((a) => a.tick)) + REVENGE_WINDOW_TICKS,
        })),
    },
    battles: (await readBattles(world, { who: p.id, limit: 40 }))
      .filter((b) => b.tick >= since)
      .map((b) => ({
        id: b.id,
        tick: b.tick,
        mode: b.mode,
        iAttacked: b.attackerId === p.id,
        otherId: b.attackerId === p.id ? b.defenderId : b.attackerId,
        otherName: b.attackerId === p.id ? b.defenderName : b.attackerName,
        victor: b.victor,
        yielded: Boolean(b.yielded),
        // `regularsKilled.attacker` is what the attacker KILLED, not what it lost.
        myRegularsLost: b.attackerId === p.id ? b.regularsKilled.defender : b.regularsKilled.attacker,
        theirRegularsLost: b.attackerId === p.id ? b.regularsKilled.attacker : b.regularsKilled.defender,
        wallDamage: b.wallIntegrityDamage,
        lootGold: b.loot.gold,
        // The siege engines the attacker brought, as far as the report shows
        // them (every engine in the duel is worn or wrecked). Garrison orders
        // read this instead of guessing from the mode and the wall damage.
        attackerEngines: [
          ...new Set(
            [...Object.entries(b.siegeGearWorn ?? {}), ...Object.entries(b.siegeGearLost ?? {})]
              .filter(([, n]) => Number(n) > 0)
              .map(([type]) => type),
          ),
        ],
      })),
    covert: (await readCovert(world, p.id, 40)).filter((r) => r.tick >= since).map(describeCovert),
    letters: [...letters.values()].slice(0, 30),
    blocked: p.blockedIds ?? [],
    ladder: ladderPart(world, p, tick),
    market: marketPart(world, p, tick),
  };
}

export type Briefing = Awaited<ReturnType<typeof buildBriefing>>;
