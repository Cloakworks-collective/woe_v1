// CLAN LEADER — playbooks 66–73. Offered only to the leader of a bot clan, and
// to the founder bot before its clan exists (66 raises the banner). A bot
// never leads humans, so nothing here is ever run over a human member.
//
// The leader speaks to its members through clan orders, which every bot reads
// with or without an LLM (playbook 54). Two uses of the `strike` order are
// this file's own, and clanMember.ts reads them:
//
//   what = a clan work     bombard that work of the enemy clan (playbook 63)
//   what = "clan-revenge"  deliver one of the clan's revenges (playbook 64)

import { CLAN_FOUNDING_GOLD, CLAN_WORKS, type ClanWork } from "../../lib/constants";
import { clanBuildFunding, repairClanBuilding, worksLevel, type Clan } from "../../lib/engine";
import { peaceable } from "../character";
import { clanNameFor } from "../founder";
import type { Briefing, Ctx } from "../types";
import { gold, inClan, inPeace, ladderRow, leadsBotClan, me, tick } from "../view";
import { CLAN_REVENGE, WORK_RES, give, myId, nextWork, obeyDeposit, softTargets, workCost, type Order } from "./clanMember";
import { clanOf } from "./common";
import { did, int, NO, play, text } from "./kit";

// ── Thresholds (placeholders the owner will tune) ───────────────────────────

/** A deposit quota is not ordered for less than this from each member. */
const QUOTA_MIN = 500;
/** How long a deposit quota or a build order stands: a day. */
const ORDER_TICKS = 144;
/** Behind by this many regulars in a war, the clan is told to shelter and a truce is offered. */
const WAR_LOSING_BY = 1_000;
/** Ahead by this many, the clan is told to press, and an offered truce is left unanswered. */
const WAR_WINNING_BY = 500;
/** A request for goods this old (three hours) that nobody answered is met from the leader's purse. */
const TREASURY_ASK_AGE = 18;
/** An order to one member unanswered this long (six hours) is chased once in the hall. */
const CHASE_AFTER_TICKS = 36;
/** Gold given for a request that names no amount. */
const TREASURY_DEFAULT_GOLD = 5_000;

// ── Reading the hall ────────────────────────────────────────────────────────

type ClanView = NonNullable<Briefing["clan"]>;

/** This bot leads its bot clan. Every playbook here but the founding needs it. */
const leads = (ctx: Ctx): ClanView | null => (leadsBotClan(ctx.b) ? ctx.b.clan : null);
/** A founder sworn to a clan that does not exist yet. */
const mayFound = (ctx: Ctx): boolean => !inClan(ctx.b) && ctx.bot.founder && Boolean(ctx.bot.spokenFor);

/** Orders this leader gave that still stand. */
const myOrders = (ctx: Ctx): Order[] => (ctx.b.clan?.orders ?? []).filter((o) => o.byId === myId(ctx));

const order = (ctx: Ctx, args: Record<string, unknown>) => ctx.act.cmd("clanOrder", args);

// ── 66 · The roster ─────────────────────────────────────────────────────────

/** Bots sworn to this clan that are neither in it nor invited, and free to come. */
function uninvited(ctx: Ctx, c: ClanView): string[] {
  const taken = new Set([...c.members.map((m) => m.id), ...c.invitesOut.map((i) => i.playerId)]);
  return ctx.db
    .bots()
    .filter((b) => b.spokenFor === ctx.bot.spokenFor && !b.retired && b.playerId && !taken.has(b.playerId))
    .map((b) => b.playerId!)
    .filter((id) => ladderRow(ctx.b, id)?.clanId === null);
}

/** Invitations the Hall has room for. Nobody is invited to a place that is not there. */
const roomToInvite = (c: ClanView): number => Math.max(0, c.memberCap - c.members.length - c.invitesOut.length);

/**
 * Seats standing empty and who should fill them. The leader can re-seat
 * freely, and whoever is seated pays what Storage cannot, so the seats go to
 * the strongest realms: the Vice first, then the Officers.
 */
function seatsToFill(c: ClanView): { id: string; name: string; role: "vice" | "officer" }[] {
  const plain = c.members.filter((m) => m.role === "member").sort((a, b) => b.score - a.score);
  const out: { id: string; name: string; role: "vice" | "officer" }[] = [];
  if (!c.viceLeaderId && plain.length) {
    const m = plain.shift()!;
    out.push({ id: m.id, name: m.name, role: "vice" });
  }
  for (let free = c.officerSeats - c.officerIds.length; free > 0 && plain.length; free--) {
    const m = plain.shift()!;
    out.push({ id: m.id, name: m.name, role: "officer" });
  }
  return out;
}

// ── 67 · The works ──────────────────────────────────────────────────────────

/** Whose turn it is to give the building order, and the order that asks them. */
interface Rota {
  i: number;
  work?: string;
  level?: number;
  orderId?: string;
}

/** What Storage still lacks toward the next level of a work, by resource. */
function poolShort(c: ClanView, cost: { gold: number; each: number }): Record<(typeof WORK_RES)[number], number> {
  const short = (r: (typeof WORK_RES)[number]) => Math.max(0, (r === "gold" ? cost.gold : cost.each) - c.storage[r].held);
  return { gold: short("gold"), wood: short("wood"), stone: short("stone"), ore: short("ore") };
}

/** The work being saved for, what it costs, and what the pool still lacks. */
function plan(ctx: Ctx) {
  const c = ctx.b.clan;
  const rec = clanOf(ctx);
  const work = c && rec ? nextWork(rec) : null;
  const cost = work && rec ? workCost(rec, work) : null;
  if (!c || !rec || !work || !cost) return null;
  const short = poolShort(c, cost);
  return { c, rec, work, cost, short, covered: WORK_RES.every((r) => short[r] <= 0) };
}

/** A work cracked by bombardment. It must be mended before it can be raised. */
const cracked = (c: ClanView): ClanWork | undefined => CLAN_WORKS.find((w) => c.works[w].level > 0 && c.works[w].integrity < 1);

/**
 * Deposit quotas for what the pool lacks toward the next work: an equal share
 * from every member, one standing order for each resource. Storage can take
 * nothing before its first level stands, so none is ordered then.
 */
async function orderQuotas(ctx: Ctx): Promise<string | null> {
  const p = plan(ctx);
  if (!p || p.covered || p.c.works.storage.level < 1) return null;
  const ordered: string[] = [];
  for (const what of WORK_RES) {
    if (ctx.act.spent) break;
    if (myOrders(ctx).some((o) => o.kind === "deposit" && o.what === what)) continue;
    const room = p.c.storage[what].cap - p.c.storage[what].held;
    const amount = Math.ceil(Math.min(p.short[what], room) / p.c.members.length);
    if (amount < QUOTA_MIN) continue;
    const r = await order(ctx, { kind: "deposit", toId: "all", what, amount, forTicks: ORDER_TICKS, text: `For the ${p.work}.` });
    if (r.ok) ordered.push(`${amount} ${what}`);
  }
  if (!ordered.length) return null;
  await ctx.refresh();
  return `ordered every member to deposit ${ordered.join(", ")} for the ${p.work}`;
}

/** The leader pays its own share of the quotas it set, like any member. */
async function ownShare(ctx: Ctx): Promise<string | null> {
  const notes: string[] = [];
  for (const o of myOrders(ctx).filter((x) => x.kind === "deposit" && x.mine && x.myAnswer !== "done")) {
    if (ctx.act.spent) break;
    const note = await obeyDeposit(ctx, o);
    if (note) notes.push(note);
  }
  return notes.length ? notes.join("; ") : null;
}

/** Mend a cracked work, from Storage first and the leader's purse after. */
async function mendWorks(ctx: Ctx): Promise<string | null> {
  const c = ctx.b.clan;
  const rec = clanOf(ctx);
  const work = c && cracked(c);
  if (!c || !rec || !work) return null;
  try {
    repairClanBuilding(rec, me(ctx.b), work);
  } catch {
    return null; // the pool and the purse fall short; the quotas will fill it
  }
  if (!(await ctx.act.ok("clanRepair", { which: work }))) return null;
  await ctx.refresh();
  return `mended the clan's ${work}`;
}

/**
 * Raise the next work, or get it raised. Storage pays first and whoever gives
 * the word pays the rest, so when the pool cannot cover it the turn passes
 * round the seats: the leader, the Vice, each Officer. A seat that cannot pay
 * declines and the next is asked.
 */
async function raiseNext(ctx: Ctx): Promise<string | null> {
  const p = plan(ctx);
  if (!p || cracked(p.c)) return null;
  const { c, rec, work, cost } = p;
  const lvl = worksLevel(rec, work) + 1;
  const key = ctx.bot.botId;
  let rota = ctx.db.get<Rota>(key, "rota", { i: 0 });
  const withdraw = async () => {
    if (rota.orderId && c.orders.some((o) => o.id === rota.orderId)) await ctx.act.ok("clanOrderCancel", { orderId: rota.orderId });
    rota.orderId = undefined;
  };
  // A new work: the last one stands, so the turn moves to the next seat.
  if (rota.work !== work || rota.level !== lvl) {
    await withdraw();
    rota = { i: rota.work ? rota.i + 1 : 0, work, level: lvl };
  }
  const seats = [c.leaderId, c.viceLeaderId, ...c.officerIds].filter((id): id is string => Boolean(id));
  const build = async (): Promise<string | null> => {
    if (!clanBuildFunding(rec, me(ctx.b), cost).affordable) return null;
    await withdraw();
    if (!(await ctx.act.ok("clanBuild", { which: work }))) return null;
    await ctx.refresh();
    return `raised the clan's ${work} to ${lvl}`;
  };

  let note: string | null = null;
  if (p.covered) {
    note = await build(); // the pool pays all of it; nobody's turn is spent
  } else {
    if (seats[rota.i % seats.length] === myId(ctx)) {
      note = await build();
      if (!note && seats.length > 1) rota.i++; // the leader cannot pay either: pass the turn
    }
    const builder = seats[rota.i % seats.length];
    if (!note && builder !== myId(ctx)) {
      const standing = c.orders.find((o) => o.id === rota.orderId);
      if (rota.orderId && (!standing || standing.answers[builder] === "declined")) {
        // They could not pay, or never answered before it lapsed: next seat.
        await withdraw();
        rota.i++;
      } else if (!standing) {
        const r = await order(ctx, { kind: "build", toId: builder, what: work, forTicks: ORDER_TICKS, text: `Your turn to raise the ${work}.` });
        if (r.ok && r.id) {
          rota.orderId = r.id;
          note = `asked ${c.members.find((m) => m.id === builder)?.name ?? "an officer"} to raise the ${work}`;
        }
      }
    }
  }
  ctx.db.set(key, "rota", rota);
  return note;
}

// ── 68–71 · War and peace ───────────────────────────────────────────────────

type War = ClanView["wars"][number];
const lead = (w: War): number => w.kills - w.losses;

/** The posture the tally calls for: shelter when losing badly, press when clearly ahead. */
function postureFor(c: ClanView): "shelter" | "press" | null {
  const worst = Math.min(...c.wars.map(lead));
  if (worst <= -WAR_LOSING_BY) return "shelter";
  return c.wars.some((w) => w.hot && w.truce === "none" && lead(w) >= WAR_WINNING_BY) ? "press" : null;
}
const standingPosture = (ctx: Ctx): Order | undefined => myOrders(ctx).find((o) => o.kind === "posture");

/** The enemy member the clan should look at next: the thinnest garrison that no scouting order already names. */
function scoutTarget(ctx: Ctx, c: ClanView) {
  if (inPeace(ctx.b) || myOrders(ctx).some((o) => o.kind === "scout")) return undefined;
  return c.wars.filter((w) => w.truce === "none").flatMap((w) => softTargets(ctx, w.clanId))[0];
}

/** Clan revenges with strikes nobody has been named to deliver. */
function unallocated(ctx: Ctx, c: ClanView) {
  const rec = clanOf(ctx);
  return c.clanRevenges
    .map((r) => {
      const named = myOrders(ctx).filter((o) => o.kind === "strike" && o.what === CLAN_REVENGE && ladderRow(ctx.b, o.targetId ?? "")?.clanId === r.againstClanId);
      const snapshot = rec?.clanRevenges?.[r.againstClanId]?.memberSnapshot ?? [];
      // Only those who were members when the stones fell may deliver one.
      const able = c.members
        .filter((m) => m.id !== myId(ctx) && snapshot.includes(m.id) && !named.some((o) => o.toId === m.id))
        .sort((a, b) => b.regulars - a.regulars);
      return { ...r, left: r.strikes - named.length, able };
    })
    .filter((r) => r.left > 0 && r.able.length > 0 && softTargets(ctx, r.againstClanId).length > 0);
}

/** Truces the other side has offered and that still wait on this clan. */
function trucesOffered(ctx: Ctx, c: ClanView): War[] {
  const rec = clanOf(ctx);
  return c.wars.filter((w) => w.truce === "offered" && rec?.wars.find((x) => x.clanId === w.clanId)?.truce?.byClanId === w.clanId);
}
/** Wars going badly enough to ask for a truce, where one may be asked. */
function trucesToOffer(ctx: Ctx, c: ClanView): War[] {
  const rec = clanOf(ctx);
  return c.wars.filter(
    (w) => w.truce === "none" && lead(w) <= -WAR_LOSING_BY && (rec?.wars.find((x) => x.clanId === w.clanId)?.truceBarredUntilTick ?? 0) <= tick(ctx.b),
  );
}

const allianceOffers = (ctx: Ctx): NonNullable<Clan["allianceOffers"]> => clanOf(ctx)?.allianceOffers ?? [];

// ── 72–73 · Treasury and orders ─────────────────────────────────────────────

/** Requests for goods that have stood unanswered long enough for the leader to step in. */
function staleAsks(ctx: Ctx, c: ClanView) {
  const seen = ctx.db.get<string[]>(ctx.bot.botId, "treasuryAnswered", []);
  return c.asks.filter(
    (a) => a.kind === "goods" && a.byId !== myId(ctx) && !(a.answeredBy ?? []).length && tick(ctx.b) - a.askedAtTick >= TREASURY_ASK_AGE && !seen.includes(a.id),
  );
}

/** Orders with nothing left to ask: everyone has answered, or the pool no longer lacks what a quota was for. */
function mootOrders(ctx: Ctx, c: ClanView): Order[] {
  const p = plan(ctx);
  const rota = ctx.db.get<Rota>(ctx.bot.botId, "rota", { i: 0 });
  return myOrders(ctx).filter((o) => {
    if (o.id === rota.orderId) return false; // the build rota withdraws its own
    if (o.kind === "posture") return false; // a posture stands until it lapses or is replaced
    if (o.kind === "deposit" && (!p || p.short[o.what as "gold"] <= 0)) return true;
    const asked = o.toId === "all" ? c.members.map((m) => m.id).filter((id) => id !== myId(ctx)) : [o.toId];
    return asked.length > 0 && asked.every((id) => o.answers[id] === "done" || o.answers[id] === "declined");
  });
}

/** Orders to one member that have gone unanswered, and that this leader has not chased yet. */
function unanswered(ctx: Ctx, c: ClanView): Order[] {
  const chased = ctx.db.get<string[]>(ctx.bot.botId, "chased", []);
  return myOrders(ctx).filter(
    (o) => o.toId !== "all" && c.members.some((m) => m.id === o.toId) && !o.answers[o.toId] && tick(ctx.b) - o.issuedAtTick >= CHASE_AFTER_TICKS && !chased.includes(o.id),
  );
}

// ── The playbooks ───────────────────────────────────────────────────────────

export const clanLeader = [
  play(66, {
    want: (ctx) => {
      if (mayFound(ctx)) return gold(ctx.b) >= CLAN_FOUNDING_GOLD ? 90 : 0;
      const c = leads(ctx);
      if (!c) return 0;
      return (roomToInvite(c) > 0 && uninvited(ctx, c).length > 0) || seatsToFill(c).length > 0 ? 80 : 0;
    },
    run: async (ctx) => {
      const notes: string[] = [];
      if (mayFound(ctx)) {
        if (gold(ctx.b) < CLAN_FOUNDING_GOLD) return NO;
        const name = clanNameFor(ctx.bot.spokenFor!);
        // The name may be flying already, carried over or taken by a human.
        const founded = (await ctx.act.ok("clanCreate", { name })) || (await ctx.act.ok("clanCreate", { name: `${name} of ${ctx.bot.name}`.slice(0, 40) }));
        if (!founded) return NO;
        await ctx.refresh();
        notes.push(`founded ${ctx.b.clan?.name ?? name}`);
      }
      const c = leads(ctx);
      if (!c) return notes.length ? did(notes.join("; ")) : NO;

      let invited = 0;
      for (const targetId of uninvited(ctx, c).slice(0, roomToInvite(c))) {
        if (ctx.act.spent) break;
        if (await ctx.act.ok("clanInvite", { targetId })) invited++;
      }
      if (invited) notes.push(`invited ${invited} of its sworn bots`);

      for (const seat of seatsToFill(c)) {
        if (ctx.act.spent) break;
        if (await ctx.act.ok("clanSetRole", { targetId: seat.id, role: seat.role })) {
          notes.push(`named ${seat.name} ${seat.role === "vice" ? "Vice-Leader" : "an Officer"}`);
        }
      }
      if (notes.length) await ctx.refresh();
      return notes.length ? did(notes.join("; ")) : NO;
    },
  }),

  play(67, {
    want: (ctx) => {
      const c = leads(ctx);
      if (!c) return 0;
      return cracked(c) || plan(ctx) ? 72 : 0;
    },
    run: async (ctx) => {
      if (!leads(ctx)) return NO;
      const notes: string[] = [];
      for (const step of [mendWorks, raiseNext, orderQuotas, ownShare]) {
        if (ctx.act.spent) break;
        const note = await step(ctx);
        if (note) notes.push(note);
      }
      return notes.length ? did(notes.join("; ")) : NO;
    },
  }),

  play(68, {
    want: (ctx) => {
      const c = leads(ctx);
      if (!c) return 0;
      if (!c.wars.length) return ctx.llmUp ? 15 : 0; // starting a war is a judgement
      const wanted = postureFor(c);
      return (wanted && standingPosture(ctx)?.what !== wanted) || scoutTarget(ctx, c) || ctx.llmUp ? 58 : 0;
    },
    run: async (ctx, params) => {
      const c = leads(ctx);
      if (!c) return NO;
      const notes: string[] = [];

      // Judgements, taken only when an LLM asks for them: a declaration, a
      // timed strike, and the shelling of a work (two revenges on the clan).
      if (ctx.llmUp) {
        const declareOn = text(params?.declareOn);
        if (declareOn && (await ctx.act.ok("clanDeclareWar", { clanId: declareOn }))) notes.push("declared war");
        const strike = params?.strike as { targetId?: unknown; atTick?: unknown; toId?: unknown } | undefined;
        if (strike && text(strike.targetId)) {
          const r = await order(ctx, { kind: "strike", toId: text(strike.toId, "all"), targetId: text(strike.targetId), atTick: int(strike.atTick), text: "Strike together." });
          if (r.ok) notes.push(`ordered a strike on ${ladderRow(ctx.b, text(strike.targetId))?.name ?? "the target"}`);
        }
        const shell = params?.bombard as { toId?: unknown; which?: unknown; targetId?: unknown } | undefined;
        if (shell && text(shell.toId) && (CLAN_WORKS as readonly string[]).includes(text(shell.which))) {
          const r = await order(ctx, { kind: "strike", toId: text(shell.toId), what: text(shell.which), targetId: text(shell.targetId) || undefined, text: `Bombard their ${text(shell.which)}.` });
          if (r.ok) notes.push(`ordered their ${text(shell.which)} bombarded`);
        }
        if (notes.length) await ctx.refresh();
      }
      const now = leads(ctx);
      if (!now || !now.wars.length) return notes.length ? did(notes.join("; ")) : NO;

      // The tally sets the clan's posture.
      const tally = now.wars.map((w) => `${w.name} ${w.kills}–${w.losses}`).join(", ");
      const wanted = postureFor(now);
      const standing = standingPosture(ctx);
      if (wanted && standing?.what !== wanted) {
        if (standing) await ctx.act.ok("clanOrderCancel", { orderId: standing.id });
        const r = await order(ctx, { kind: "posture", toId: "all", what: wanted, forTicks: ORDER_TICKS, text: `The tally stands at ${tally}.` });
        if (r.ok) notes.push(`set the clan's posture to ${wanted} (${tally})`);
      }
      // Eyes on the softest enemy, for whoever strikes next.
      const target = scoutTarget(ctx, now);
      if (target) {
        const r = await order(ctx, { kind: "scout", toId: "all", targetId: target.id, forTicks: ORDER_TICKS, text: "Scout and share the report." });
        if (r.ok) notes.push(`named ${target.name} for scouting`);
      }
      if (notes.length) await ctx.refresh();
      return notes.length ? did(notes.join("; ")) : NO;
    },
  }),

  play(69, {
    want: (ctx) => {
      const c = leads(ctx);
      return c && unallocated(ctx, c).length ? 76 : 0;
    },
    run: async (ctx) => {
      const c = leads(ctx);
      if (!c) return NO;
      const notes: string[] = [];
      for (const r of unallocated(ctx, c)) {
        // The strongest armies deliver, each on the thinnest garrison left.
        const targets = softTargets(ctx, r.againstClanId);
        for (let i = 0; i < Math.min(r.left, r.able.length) && !ctx.act.spent; i++) {
          const who = r.able[i];
          const target = targets[i % targets.length];
          const reply = await order(ctx, {
            kind: "strike",
            toId: who.id,
            what: CLAN_REVENGE,
            targetId: target.id,
            forTicks: Math.max(1, r.expiresAtTick - tick(ctx.b)),
            text: "Deliver the clan's revenge.",
          });
          if (reply.ok) notes.push(`${who.name} to deliver the clan's revenge on ${target.name}`);
        }
      }
      if (notes.length) await ctx.refresh();
      return notes.length ? did(notes.join("; ")) : NO;
    },
  }),

  play(70, {
    want: (ctx) => {
      const c = leads(ctx);
      if (!c || !c.wars.length) return 0;
      const answerable = trucesOffered(ctx, c).some((w) => ctx.llmUp || lead(w) < WAR_WINNING_BY);
      return answerable || trucesToOffer(ctx, c).length ? 66 : 0;
    },
    run: async (ctx, params) => {
      const c = leads(ctx);
      if (!c) return NO;
      const notes: string[] = [];
      const says = (key: string, clanId: string): boolean => ctx.llmUp && text(params?.[key]) === clanId;
      // A truce offered is taken unless the war is clearly being won, or an
      // LLM says otherwise. One agreed is never broken: the directives see to it.
      for (const w of trucesOffered(ctx, c)) {
        if (says("decline", w.clanId)) {
          if (await ctx.act.ok("clanTruceDecline", { clanId: w.clanId })) notes.push(`set aside ${w.name}'s offer of truce`);
        } else if (says("accept", w.clanId) || lead(w) < WAR_WINNING_BY) {
          if (await ctx.act.ok("clanTruceAccept", { clanId: w.clanId })) notes.push(`accepted a truce with ${w.name}`);
        }
      }
      const losing = trucesToOffer(ctx, c).map((w) => w.clanId);
      for (const w of c.wars.filter((x) => x.truce === "none" && (losing.includes(x.clanId) || says("offer", x.clanId)))) {
        if (await ctx.act.ok("clanTruceOffer", { clanId: w.clanId })) notes.push(`offered ${w.name} a truce (${w.kills}–${w.losses})`);
      }
      if (notes.length) await ctx.refresh();
      return notes.length ? did(notes.join("; ")) : NO;
    },
  }),

  play(71, {
    want: (ctx) => {
      const c = leads(ctx);
      if (!c) return 0;
      // Offering and ending are judgements. On the rules alone only an offer is answered.
      return allianceOffers(ctx).length ? 50 : ctx.llmUp ? 12 : 0;
    },
    run: async (ctx, params) => {
      const c = leads(ctx);
      if (!c) return NO;
      const notes: string[] = [];
      const nameOf = (clanId: string) => ctx.b.ladder.find((r) => r.clanId === clanId)?.clan ?? "a clan";
      const says = (key: string): string => (ctx.llmUp ? text(params?.[key]) : "");
      for (const offer of allianceOffers(ctx)) {
        // A bot that never attacks unprovoked takes a friend when one offers;
        // the others wait for an LLM to weigh it.
        const accept = says("accept") === offer.fromClanId || (says("decline") !== offer.fromClanId && peaceable(ctx.char));
        if (accept && (await ctx.act.ok("clanAllyAccept", { clanId: offer.fromClanId }))) notes.push(`allied with ${nameOf(offer.fromClanId)}`);
        else if (says("decline") === offer.fromClanId && (await ctx.act.ok("clanAllyDecline", { clanId: offer.fromClanId }))) {
          notes.push(`declined ${nameOf(offer.fromClanId)}'s offer of alliance`);
        }
      }
      if (says("offer") && (await ctx.act.ok("clanAllyOffer", { clanId: says("offer") }))) notes.push(`offered ${nameOf(says("offer"))} an alliance`);
      if (says("end") && (await ctx.act.ok("clanAllyEnd", { clanId: says("end") }))) notes.push(`ended the alliance with ${nameOf(says("end"))}`);
      if (notes.length) await ctx.refresh();
      return notes.length ? did(notes.join("; ")) : NO;
    },
  }),

  play(72, {
    want: (ctx) => {
      const c = leads(ctx);
      if (!c) return 0;
      if (staleAsks(ctx, c).length) return 52;
      const p = plan(ctx);
      const unset = p && !p.covered && c.works.storage.level >= 1 && WORK_RES.some((r) => p.short[r] > 0 && !myOrders(ctx).some((o) => o.kind === "deposit" && o.what === r));
      return unset ? 48 : 0;
    },
    run: async (ctx) => {
      const c = leads(ctx);
      const rec = clanOf(ctx);
      if (!c || !rec) return NO;
      const notes: string[] = [];
      const quotas = await orderQuotas(ctx);
      if (quotas) notes.push(quotas);

      // A member nobody has helped: the leader gives, within its own caps.
      for (const ask of staleAsks(ctx, c)) {
        if (ctx.act.spent) break;
        ctx.db.set(ctx.bot.botId, "treasuryAnswered", [...ctx.db.get<string[]>(ctx.bot.botId, "treasuryAnswered", []), ask.id].slice(-60));
        const what = ask.what === "food" || ask.what === "wood" || ask.what === "stone" || ask.what === "ore" ? ask.what : "gold";
        const wanted = ask.amount ?? TREASURY_DEFAULT_GOLD;
        const n = await give(ctx, ask.byId, what, wanted);
        if (n <= 0) continue;
        await ctx.act.ok("clanAskAnswer", { askId: ask.id, ...(n >= wanted ? { close: "1" } : {}) });
        notes.push(`sent ${n} ${what} to ${c.members.find((m) => m.id === ask.byId)?.name ?? "a member"}`);
      }

      // Withdrawals: the game holds everyone to three times what they gave.
      // What is worth a line is a member who has drawn more than they put in.
      const drawn = c.members.filter((m) => {
        const l = rec.memberLedger[m.id];
        return l && l.withdrawn.gold > l.deposited.gold && l.withdrawn.gold > 0;
      });
      if (drawn.length && notes.length) notes.push(`${drawn.map((m) => m.name).join(", ")} drew more gold than they gave`);
      return notes.length ? did(notes.join("; ")) : NO;
    },
  }),

  play(73, {
    want: (ctx) => {
      const c = leads(ctx);
      if (!c) return 0;
      return mootOrders(ctx, c).length || unanswered(ctx, c).length ? 42 : ctx.llmUp ? 10 : 0;
    },
    run: async (ctx, params) => {
      const c = leads(ctx);
      if (!c) return NO;
      const notes: string[] = [];

      // An order an LLM composed, passed through as it stands.
      const kind = ctx.llmUp ? text(params?.kind) : "";
      if (kind) {
        const r = await order(ctx, {
          kind,
          toId: text(params?.toId, "all"),
          what: text(params?.what) || undefined,
          amount: int(params?.amount) || undefined,
          targetId: text(params?.targetId) || undefined,
          atTick: int(params?.atTick) || undefined,
          text: text(params?.text) || undefined,
        });
        if (r.ok) notes.push(`gave an order (${kind})`);
      }

      let withdrawn = 0;
      for (const o of mootOrders(ctx, c)) {
        if (ctx.act.spent) break;
        if (await ctx.act.ok("clanOrderCancel", { orderId: o.id })) withdrawn++;
      }
      if (withdrawn) notes.push(`withdrew ${withdrawn} order${withdrawn === 1 ? "" : "s"} with nothing left to ask`);

      // Chased once, in the hall, by name.
      const waiting = unanswered(ctx, c);
      if (waiting.length) {
        const names = [...new Set(waiting.map((o) => c.members.find((m) => m.id === o.toId)?.name ?? "?"))];
        const said = await ctx.act.ok("chat", { channel: "clan", body: `${names.join(", ")}: an order is waiting for your answer.` });
        if (said) {
          ctx.db.set(ctx.bot.botId, "chased", [...ctx.db.get<string[]>(ctx.bot.botId, "chased", []), ...waiting.map((o) => o.id)].slice(-60));
          notes.push(`chased ${names.join(", ")} for an answer`);
        }
      }
      if (notes.length) await ctx.refresh();
      return notes.length ? did(notes.join("; ")) : NO;
    },
  }),
];
