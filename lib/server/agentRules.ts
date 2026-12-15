// AI rulers in the world of clans, and the orders a clan gives its members
// (spec/ai_bots.md — "How many bots, and where they stand" and "Clan orders").
//
// Two things live here because they are one subject seen from two sides:
//
//   the GATE     what an AI ruler may and may not do about banners. A bot never
//                leads humans, never petitions, a human clan holds at most two,
//                a reserved bot answers only its own bot clan, and a bot clan
//                takes no humans.
//   the ORDERS   structured instructions from the leadership, and requests from
//                members. Humans and bots use the same ones; they are structured
//                so a bot can act on one without reading prose.

import { randomUUID } from "node:crypto";
import {
  EngineError,
  isLeadership,
  tooLongProblem,
  type Clan,
  type ClanAsk,
  type ClanAskKind,
  type ClanOrder,
  type ClanOrderKind,
  type Player,
} from "../engine";
import { AGENT_RATE, CLAN_ORDERS, TURNS_PER_DAY } from "../constants";
import { ASK_KINDS, ORDER_KINDS } from "../clanOrders";
import { str, type CommandResult } from "./args";
import { activeWorldId, pushInbox, type ForumMessage, type World } from "./store";
import { readLogRowsNow } from "./logs";
import { onRulesChange } from "../constants/rules";

/** The optional line on a clan order or request: refused when too long. */
function orderLine(raw: unknown): string | undefined {
  const text = str(raw).trim();
  const long = tooLongProblem(text);
  if (long) throw new EngineError("text", long);
  return text || undefined;
}

/** How many AI rulers a human clan may hold. */
export let AGENTS_PER_HUMAN_CLAN = CLAN_ORDERS.AGENTS_PER_HUMAN_CLAN;
onRulesChange(() => {
  AGENTS_PER_HUMAN_CLAN = CLAN_ORDERS.AGENTS_PER_HUMAN_CLAN;
});
/** Letters one human may send one AI ruler in a game day. */
export let LETTERS_TO_AGENT_PER_DAY = CLAN_ORDERS.LETTERS_TO_AGENT_PER_DAY;
onRulesChange(() => {
  LETTERS_TO_AGENT_PER_DAY = CLAN_ORDERS.LETTERS_TO_AGENT_PER_DAY;
});
/** Commands an agent may issue in one window, and the window. */
export { AGENT_RATE };
/** Idempotency keys remembered per agent. A bot resends a lost command at
 *  once, in the same login, so the last few are all a retry can need. */
export const AGENT_REPLIES_KEPT = 15;

const ORDER_DEFAULT_TICKS = () => CLAN_ORDERS.ORDER_DEFAULT_DAYS * TURNS_PER_DAY;
const ORDER_MAX_TICKS = () => CLAN_ORDERS.ORDER_MAX_DAYS * TURNS_PER_DAY;
const KEPT = 60;

export const NOT_AN_AGENT_COMMAND = Symbol("not-an-agent-command");

export const isAgent = (p: Player | undefined): boolean => p?.isAgent === true;

export function agentsIn(world: World, clan: Clan): number {
  return clan.members.filter((id) => isAgent(world.players[id])).length;
}

/**
 * Whether `who` may march under `clan`, by the rules for AI rulers alone.
 * Returns the refusal, or null. The ordinary rules (Hall size, cooldowns) are
 * checked elsewhere and are unchanged.
 */
export function agentJoinProblem(world: World, who: Player, clan: Clan): string | null {
  if (clan.botClan) {
    if (!isAgent(who)) return `${clan.name} is a banner of AI rulers and takes no others.`;
    if (who.spokenFor !== clan.botClanTag) return `${clan.name} keeps its places for its own.`;
    return null;
  }
  if (!isAgent(who)) return null;
  if (who.spokenFor) return `${who.name} is sworn to another banner and cannot be recruited.`;
  if (agentsIn(world, clan) >= AGENTS_PER_HUMAN_CLAN) {
    return `A clan may hold at most ${AGENTS_PER_HUMAN_CLAN} AI rulers.`;
  }
  return null;
}

/**
 * The rules for AI rulers, applied before a clan command runs. Throws the
 * refusal. Called for every clan command; most pass straight through.
 */
export function agentClanGate(world: World, player: Player, name: string, args: Record<string, unknown>): void {
  const mine = player.clanId ? world.clans[player.clanId] : undefined;
  const refuse = (m: string): never => {
    throw new EngineError("agent", m);
  };

  switch (name) {
    case "clanCreate":
      if (isAgent(player) && !player.spokenFor) refuse("An AI ruler does not raise a banner of its own.");
      return;
    case "clanRequestJoin": {
      if (isAgent(player)) refuse("An AI ruler does not petition. Invite it.");
      const c = world.clans[str(args.clanId)];
      if (c?.botClan) refuse(`${c.name} is a banner of AI rulers and takes no petitions.`);
      return;
    }
    case "clanInvite": {
      const target = world.players[str(args.targetId)];
      if (!mine || !target) return;
      const problem = agentJoinProblem(world, target, mine);
      if (problem) refuse(problem);
      return;
    }
    case "clanAcceptInvite": {
      const c = world.clans[str(args.clanId)];
      if (!c) return;
      const problem = agentJoinProblem(world, player, c);
      if (problem) refuse(problem);
      return;
    }
    case "clanSetRole": {
      const target = world.players[str(args.targetId)];
      if (mine && !mine.botClan && isAgent(target) && str(args.role) !== "member") {
        refuse("An AI ruler holds no seat among humans.");
      }
      return;
    }
    case "clanTransferLead": {
      const target = world.players[str(args.targetId)];
      if (mine && !mine.botClan && isAgent(target)) refuse("An AI ruler does not lead humans.");
      return;
    }
  }
}

/** A clan founded by a reserved bot is a bot clan from its first moment. */
export function markBotClan(founder: Player, clan: Clan): Clan {
  if (isAgent(founder) && founder.spokenFor) {
    clan.botClan = true;
    clan.botClanTag = founder.spokenFor;
  }
  return clan;
}

// ── Letters ─────────────────────────────────────────────────────────────────

/** Why this letter may not be sent, or null. */
export function letterProblem(world: World, from: Player, to: Player, tick: number, channel: string): string | null {
  if (to.blockedIds?.includes(from.id)) return `${to.name} does not take your letters.`;
  if (isAgent(to) && !isAgent(from)) {
    const since = tick - TURNS_PER_DAY;
    const rows = readLogRowsNow(world, activeWorldId(), { kind: "message", key: channel, sinceTick: since + 1 });
    const today = rows.map((r) => r.doc as ForumMessage);
    const sent = today.filter((m) => m.authorId === from.id).length;
    if (sent >= LETTERS_TO_AGENT_PER_DAY) {
      return `${to.name} has had ${LETTERS_TO_AGENT_PER_DAY} letters from you today. Write again tomorrow.`;
    }
    // One letter at a time: wait for the answer. A day of silence lifts the
    // wait, so a ruler who never answers cannot shut a player out for good.
    const last = rows.reduce<(typeof rows)[number] | null>((a, r) => (!a || r.tick > a.tick || (r.tick === a.tick && r.n > a.n) ? r : a), null);
    if (last && (last.doc as ForumMessage).authorId === from.id) {
      return `${to.name} has not answered your last letter yet. Wait for the answer, or write again tomorrow.`;
    }
  }
  return null;
}

// ── The agent's own limits ──────────────────────────────────────────────────

/** Count one command against an agent's window. Returns the refusal, or null. */
export function agentRateProblem(p: Player, nowMs = Date.now()): string | null {
  const w = p.agentWindow;
  if (!w || nowMs - w.startMs >= AGENT_RATE.windowMs) {
    p.agentWindow = { startMs: nowMs, count: 1, total: (w?.total ?? 0) + 1 };
    return null;
  }
  if (w.count >= AGENT_RATE.commands) return "Too many commands. Slow down.";
  w.count += 1;
  w.total += 1;
  return null;
}

/** The reply to a command already carried out under this key. Only whether
 *  it worked is kept — not the words — so the world stays small. */
export function rememberedReply(p: Player, key: string): CommandResult | null {
  const r = p.agentReplies?.find((x) => x.key === key);
  if (!r) return null;
  // Records saved before 2026-12-06 kept the whole reply.
  const ok = r.ok ?? (r as { result?: { ok: boolean } }).result?.ok;
  return ok
    ? { ok: true, message: "Already done: this command was carried out the first time it was sent." }
    : { ok: false, message: "Already refused: this command was turned down the first time it was sent." };
}

export function rememberReply(p: Player, key: string, result: CommandResult): void {
  const list = (p.agentReplies ??= []);
  list.unshift({ key, ok: result.ok });
  if (list.length > AGENT_REPLIES_KEPT) list.length = AGENT_REPLIES_KEPT;
}

// ── Orders and asks ─────────────────────────────────────────────────────────

const live = <T extends { expiresAtTick: number }>(list: T[] | undefined, tick: number): T[] =>
  (list ?? []).filter((x) => x.expiresAtTick > tick).slice(0, KEPT);

/** An optional whole number: absent, blank or nonsense is simply "not given". */
const opt = (raw: unknown): number => {
  const n = Math.floor(Number(raw));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

const span = (raw: unknown): number => {
  const n = opt(raw);
  return n > 0 ? Math.min(ORDER_MAX_TICKS(), n) : ORDER_DEFAULT_TICKS();
};

const optional = (raw: unknown): string | undefined => {
  const s = str(raw).trim();
  return s ? s.slice(0, 60) : undefined;
};

/**
 * The order and letter commands. Returns NOT_AN_AGENT_COMMAND for anything
 * else, so the caller can fall through.
 */
export function ordersCommand(
  world: World,
  player: Player,
  name: string,
  args: Record<string, unknown>,
): CommandResult | typeof NOT_AN_AGENT_COMMAND {
  const tick = world.meta.tickNumber;
  const clan = player.clanId ? world.clans[player.clanId] : undefined;
  const own = (): Clan => {
    if (!clan) throw new EngineError("clan", "You have no clan");
    return clan;
  };

  switch (name) {
    case "clanOrder": {
      const c = own();
      if (!isLeadership(c, player.id)) throw new EngineError("rank", "Only leadership may give orders");
      const kind = str(args.kind) as ClanOrderKind;
      if (!ORDER_KINDS.includes(kind)) throw new EngineError("kind", `An order is one of: ${ORDER_KINDS.join(", ")}`);
      const toId = str(args.toId) || "all";
      if (toId !== "all" && !c.members.includes(toId)) throw new EngineError("member", "Not a member of this clan");
      const targetId = optional(args.targetId);
      if (targetId && !world.players[targetId]) throw new EngineError("target", "No such empire");
      const order: ClanOrder = {
        id: randomUUID(),
        byId: player.id,
        toId,
        kind,
        what: optional(args.what),
        amount: opt(args.amount) || undefined,
        targetId,
        atTick: opt(args.atTick) > tick ? opt(args.atTick) : undefined,
        text: orderLine(args.text),
        issuedAtTick: tick,
        expiresAtTick: tick + span(args.forTicks),
        answers: {},
      };
      c.orders = [order, ...live(c.orders, tick)].slice(0, KEPT);
      const told = toId === "all" ? c.members.filter((m) => m !== player.id) : [toId];
      for (const id of told) {
        pushInbox(world, id, { type: "clanEvent", detail: `${c.name}: ${player.name} gives an order (${kind}).` });
      }
      return { ok: true, message: "The order is given.", id: order.id };
    }
    case "clanOrderAnswer": {
      const c = own();
      const order = (c.orders ?? []).find((o) => o.id === str(args.orderId));
      if (!order || order.expiresAtTick <= tick) throw new EngineError("order", "No such order");
      if (order.toId !== "all" && order.toId !== player.id) throw new EngineError("order", "That order is not yours");
      const answer = str(args.answer);
      if (answer !== "accepted" && answer !== "declined" && answer !== "done") {
        throw new EngineError("answer", "Answer accepted, declined or done");
      }
      order.answers[player.id] = answer;
      return { ok: true, message: "Your answer is recorded." };
    }
    case "clanOrderCancel": {
      const c = own();
      if (!isLeadership(c, player.id)) throw new EngineError("rank", "Only leadership may withdraw an order");
      c.orders = (c.orders ?? []).filter((o) => o.id !== str(args.orderId));
      return { ok: true, message: "The order is withdrawn." };
    }
    case "clanAsk": {
      const c = own();
      const kind = str(args.kind) as ClanAskKind;
      if (!ASK_KINDS.includes(kind)) throw new EngineError("kind", `A request is one of: ${ASK_KINDS.join(", ")}`);
      const mineOpen = live(c.asks, tick).filter((a) => a.byId === player.id && !a.closed);
      if (mineOpen.length >= CLAN_ORDERS.OPEN_ASKS_EACH) {
        throw new EngineError("ask", `You already have ${CLAN_ORDERS.OPEN_ASKS_EACH} requests before the clan`);
      }
      const targetId = optional(args.targetId);
      if (targetId && !world.players[targetId]) throw new EngineError("target", "No such empire");
      const ask: ClanAsk = {
        id: randomUUID(),
        byId: player.id,
        kind,
        what: optional(args.what),
        amount: opt(args.amount) || undefined,
        targetId,
        atTick: opt(args.atTick) > tick ? opt(args.atTick) : undefined,
        text: orderLine(args.text),
        askedAtTick: tick,
        expiresAtTick: tick + span(args.forTicks),
      };
      c.asks = [ask, ...live(c.asks, tick)].slice(0, KEPT);
      return { ok: true, message: "Your request is before the clan.", id: ask.id };
    }
    case "clanAskAnswer": {
      const c = own();
      const ask = (c.asks ?? []).find((a) => a.id === str(args.askId));
      if (!ask || ask.expiresAtTick <= tick) throw new EngineError("ask", "No such request");
      if (ask.byId === player.id) {
        ask.closed = true;
        return { ok: true, message: "Your request is closed." };
      }
      const by = (ask.answeredBy ??= []);
      if (!by.includes(player.id)) by.push(player.id);
      if (args.close === true || str(args.close) === "1") ask.closed = true;
      return { ok: true, message: "Marked as answered." };
    }
    case "blockRuler": {
      const target = world.players[str(args.targetId)];
      if (!target) throw new EngineError("target", "No such empire");
      const list = (player.blockedIds ??= []);
      if (!list.includes(target.id)) list.push(target.id);
      if (list.length > 200) list.shift();
      return { ok: true, message: `${target.name}'s letters will no longer reach you.` };
    }
    case "unblockRuler": {
      player.blockedIds = (player.blockedIds ?? []).filter((id) => id !== str(args.targetId));
      return { ok: true, message: "Their letters may reach you again." };
    }
    default:
      return NOT_AN_AGENT_COMMAND;
  }
}
