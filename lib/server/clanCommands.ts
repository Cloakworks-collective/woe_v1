// Every command a clan answers to (spec/clans.md). Split from the pipeline's
// one long switch: the pipeline authenticates and persists, this decides.

import { randomUUID } from "node:crypto";
import {
  EngineError,
  acceptAlliance,
  acceptInvite,
  acceptJoinRequest,
  acceptTruce,
  areAllied,
  buildClanBuilding,
  canJoin,
  canRequestJoin,
  clanBuildingLabel,
  clanCode,
  clanRank,
  crewGear,
  declareWar,
  declineAlliance,
  declineInvite,
  denyJoinRequest,
  noteWarYields,
  depositToClan,
  dropTruceOffer,
  endAlliance,
  eraDay,
  giftToAlly,
  giftToMember,
  grantClanRevenge,
  invitePlayer,
  isLeadership,
  muteClanMember,
  newClan,
  newEraRecords,
  offerAlliance,
  offerTruce,
  pinMessage,
  recordGiftFeat,
  repairClanBuilding,
  requestToJoin,
  resolveClanBombard,
  setMemberRole,
  shareReport,
  spendGold,
  strikeBar,
  transferLeadership,
  unmuteClanMember,
  unpinMessage,
  unshareReport,
  warIsHot,
  withdrawFromClan,
  withdrawJoinRequest,
  worksLevel,
  type Clan,
  type CovertRecord,
  type ClanResource,
  type Player,
} from "../engine";
import { AGENTS_PER_HUMAN_CLAN, agentClanGate, markBotClan } from "./agentRules";
import { readLogsNow } from "./logs";
import {
  ACTION_TURNS,
  ALLIANCE,
  BUILDING_INTEGRITY_FLOOR,
  CLAN_FOUNDING_GOLD,
  CLAN_REVENGES_PER_BOMBARD,
  CLAN_WORKS,
  REVENGE_WINDOW_HOURS,
  TRUCE,
  TRUST,
  type ClanWork,
} from "../constants";
import { fmt, num, str, type CommandResult } from "./args";
import { breakTheTruce, dissolveIfEmpty, leaveNow, reparationHoursLeft, revengesOwed, tellClans } from "./clanWorld";
import { activeWorldId, pushChronicle, pushInbox, type ForumMessage, type World } from "./store";

/** Returned for a command that is not a clan's to answer. */
export const NOT_A_CLAN_COMMAND = Symbol("not a clan command");

const RESOURCES: readonly string[] = ["gold", "food", "wood", "stone", "ore"];

function resourceArg(v: unknown): ClanResource {
  const what = str(v);
  if (!RESOURCES.includes(what)) throw new EngineError("what", "Unknown resource");
  return what as ClanResource;
}

/** Validate rather than cast: an unrecognised work must never quietly become
 *  the wrong one. */
function workArg(v: unknown): ClanWork {
  const w = str(v);
  if (!(CLAN_WORKS as readonly string[]).includes(w)) throw new EngineError("which", "No such clan work");
  return w as ClanWork;
}

export function clanCommand(
  world: World,
  player: Player,
  name: string,
  args: Record<string, unknown>,
): CommandResult | void | typeof NOT_A_CLAN_COMMAND {
  const tick = world.meta.tickNumber;
  const mine = player.clanId ? world.clans[player.clanId] : undefined;
  const put = (p: Player) => (world.players[p.id] = p);
  const save = (...clans: Clan[]) => clans.forEach((c) => (world.clans[c.id] = c));

  /** The caller's clan, or the refusal for having none. */
  const own = (): Clan => {
    if (!mine) throw new EngineError("clan", "You have no clan");
    return mine;
  };
  /** The clan a command names. */
  const named = (): Clan => {
    const c = world.clans[str(args.clanId)];
    if (!c) throw new EngineError("clan", "No such clan");
    return c;
  };
  const ruler = (id: unknown): Player => {
    const p = world.players[str(id)];
    if (!p) throw new EngineError("target", "No such empire");
    return p;
  };

  /** A clan paying reparations takes nobody in: no one should pay for a war
   *  they were not in. */
  const gateOpen = (c: Clan) => {
    const hours = reparationHoursLeft(world, c.id, tick);
    if (hours) throw new EngineError("reparations", `${c.name} is paying war reparations. Nobody may join it for another ${hours} hours.`);
  };
  /** A new member is written onto the books of every war the clan is in. */
  const enlist = (c: Clan, who: Player) => {
    noteWarYields(c, [who]);
    return c;
  };

  agentClanGate(world, player, name, args);

  switch (name) {
    // ── Founding, joining, leaving ────────────────────────────────────
    case "clanCreate": {
      if (player.clanId) throw new EngineError("clan", "You already march under a banner");
      const title = str(args.name).trim().slice(0, 40);
      if (title.length < 3) throw new EngineError("name", "A clan needs a proper name");
      if (Object.values(world.clans).some((c) => c.name.toLowerCase() === title.toLowerCase())) {
        throw new EngineError("name", "That banner already flies");
      }
      if (!spendGold(player, CLAN_FOUNDING_GOLD)) {
        throw new EngineError("gold", `Founding costs ${fmt(CLAN_FOUNDING_GOLD)} gold`);
      }
      const c = markBotClan(player, newClan(randomUUID(), title, player));
      player.clanId = c.id;
      player.everJoinedClan = true; // founding counts — see ARMY_FLOORS
      save(c);
      put(player);
      return { ok: true, message: `${title} is founded. Up to ${AGENTS_PER_HUMAN_CLAN} AI rulers can join it — obedient members; invite them from the Hall.` };
    }
    case "clanRequestJoin": {
      const c = named();
      gateOpen(c);
      const err = canRequestJoin(player, c, tick);
      if (err) throw new EngineError("request", err);
      save(requestToJoin(player, c, tick));
      // Only those who can answer it need to hear about it.
      for (const id of [c.leaderId, c.viceLeaderId]) {
        if (id) pushInbox(world, id, { type: "clanEvent", detail: `${player.name} petitions to join ${c.name}.` });
      }
      return { ok: true, message: `Your petition has been sent to ${c.name}.` };
    }
    case "clanWithdrawRequest":
      save(withdrawJoinRequest(named(), player.id));
      return { ok: true, message: "Your petition has been withdrawn." };
    case "clanAnswerRequest": {
      const clan = own();
      const target = ruler(args.targetId);
      if (str(args.accept) === "1") {
        gateOpen(clan);
        const r = acceptJoinRequest(target, clan, player.id, tick);
        put(r.player);
        save(enlist(r.clan, r.player));
        tellClans(world, [r.clan], `${target.name} has joined ${clan.name}.`, "clanEvent");
        return { ok: true, message: `${target.name} now marches under your banner.` };
      }
      save(denyJoinRequest(clan, player.id, target.id));
      pushInbox(world, target.id, {
        type: "clanEvent",
        detail: `${clan.name} has refused your petition — you may not ask them again.`,
      });
      return { ok: true, message: `${target.name}'s petition is refused.` };
    }
    case "clanInvite": {
      const clan = own();
      const target = ruler(args.targetId);
      save(invitePlayer(clan, player.id, target, tick));
      pushInbox(world, target.id, {
        type: "clanEvent",
        detail: `${clan.name} invites you to march under their banner.`,
      });
      return { ok: true, message: `${target.name} has been invited.` };
    }
    case "clanAcceptInvite": {
      const c = named();
      gateOpen(c);
      const err = canJoin(player, c, tick);
      if (err) throw new EngineError("join", err);
      const r = acceptInvite(player, c, tick);
      put(r.player);
      save(enlist(r.clan, r.player));
      for (const m of r.clan.members) {
        if (m !== player.id) pushInbox(world, m, { type: "clanEvent", detail: `${player.name} has joined ${c.name}.` });
      }
      return { ok: true, message: `You now march under ${c.name}.` };
    }
    case "clanDeclineInvite":
      save(declineInvite(named(), player.id));
      return { ok: true, message: "Invitation declined." };
    case "clanLeave": {
      const clan = own();
      const hours = reparationHoursLeft(world, clan.id, tick);
      if (hours) {
        // Nobody walks out on a debt. The leaving is noted, and happens when
        // the last of the reparations is paid.
        const waiting = (clan.pendingExits ??= []);
        if (!waiting.some((x) => x.id === player.id)) waiting.push({ id: player.id });
        return {
          ok: true,
          message: `${clan.name} is paying war reparations, and nobody may leave until they are paid. You will leave in about ${hours} hours, unless you change your mind.`,
        };
      }
      const refused = leaveNow(world, player.id, clan.id, tick);
      if (refused) throw new EngineError("leave", refused);
      dissolveIfEmpty(world, clan.id);
      return { ok: true, message: `You have left ${clan.name}. What you gave it stays with it.` };
    }
    case "clanKick": {
      const clan = own();
      const target = ruler(args.targetId);
      if (target.id === player.id) throw new EngineError("target", "To depart yourself, use Leave the clan");
      if (!isLeadership(clan, player.id)) throw new EngineError("rank", "Only leadership may remove members");
      if (target.clanId !== clan.id) throw new EngineError("member", "Not a member of your clan");
      if (clanRank(clan, player.id) <= clanRank(clan, target.id)) {
        throw new EngineError("rank", "You can only remove members ranked below you");
      }
      const hours = reparationHoursLeft(world, clan.id, tick);
      if (hours) {
        const waiting = (clan.pendingExits ??= []).filter((x) => x.id !== target.id);
        clan.pendingExits = [...waiting, { id: target.id, byId: player.id }];
        return {
          ok: true,
          message: `${clan.name} is paying war reparations, and nobody may be removed until they are paid. ${target.name} will be removed in about ${hours} hours.`,
        };
      }
      const refused = leaveNow(world, target.id, clan.id, tick, player.id);
      if (refused) throw new EngineError("kick", refused);
      return { ok: true, message: `${target.name} has been removed from the clan.` };
    }
    case "clanStay": {
      // Call off a leaving, or a removal, that was waiting on reparations.
      const clan = own();
      const targetId = str(args.targetId) || player.id;
      const exit = (clan.pendingExits ?? []).find((x) => x.id === targetId);
      if (!exit) throw new EngineError("exit", "Nobody by that name is waiting to leave");
      const own_ = targetId === player.id && !exit.byId;
      if (!own_ && !isLeadership(clan, player.id)) throw new EngineError("rank", "Only leadership may call off a removal");
      clan.pendingExits = (clan.pendingExits ?? []).filter((x) => x.id !== targetId);
      return { ok: true, message: own_ ? `You will stay with ${clan.name}.` : "The removal is called off." };
    }

    // ── The roster ────────────────────────────────────────────────────
    case "clanSetRole": {
      const clan = own();
      const role = str(args.role);
      if (role !== "vice" && role !== "officer" && role !== "member") throw new EngineError("role", "Unknown role");
      const targetId = str(args.targetId);
      save(setMemberRole(clan, player.id, targetId, role));
      if (world.players[targetId]) {
        const titled = role === "member" ? "returned to the ranks" : `named ${role === "vice" ? "Vice-Leader" : "an Officer"}`;
        pushInbox(world, targetId, { type: "clanEvent", detail: `${clan.name}: you have been ${titled}.` });
      }
      return { ok: true, message: "Roster updated." };
    }
    case "clanTransferLead": {
      const clan = own();
      const target = world.players[str(args.targetId)];
      const next = transferLeadership(clan, player.id, str(args.targetId));
      save(next);
      tellClans(world, [next], `${target?.name ?? "A new leader"} now leads ${clan.name}.`, "clanEvent");
      return { ok: true, message: `You have passed the mantle to ${target?.name ?? "them"}.` };
    }
    case "clanMute": {
      const clan = own();
      if (!isLeadership(clan, player.id)) throw new EngineError("rank", "Only leadership may silence a member");
      const who = str(args.playerId);
      if (who === player.id) throw new EngineError("target", "Silence someone other than yourself");
      if (isLeadership(clan, who)) throw new EngineError("rank", "Leadership cannot be silenced");
      const days = num(args.days);
      save(days > 0 ? muteClanMember(clan, who, days, tick) : unmuteClanMember(clan, who));
      const whom = world.players[who]?.name ?? "They";
      return {
        ok: true,
        message: days > 0 ? `${whom} is silenced in the hall for ${days} day${days === 1 ? "" : "s"}.` : `${whom} may speak again.`,
      };
    }

    // ── Storage and the works ─────────────────────────────────────────
    case "clanDeposit": {
      const clan = own();
      const what = resourceArg(args.what);
      const r = depositToClan(player, clan, what, num(args.amount));
      put(r.player);
      save(r.clan);
      // Largesse toward the clan counts toward "the Generous"/"the Bountiful".
      const records = world.eraRecords ?? (world.eraRecords = newEraRecords());
      recordGiftFeat(records, player.id, player.name, clanCode(clan.name), what, num(args.amount));
      return;
    }
    case "clanWithdraw": {
      const what = resourceArg(args.what);
      const r = withdrawFromClan(player, own(), what, num(args.amount));
      put(r.player);
      save(r.clan);
      return { ok: true, message: `${fmt(r.received)} ${what} drawn from Storage. ${fmt(r.taxed)} lost to the levy.` };
    }
    case "clanBuild": {
      const r = buildClanBuilding(own(), player, workArg(args.which));
      put(r.player);
      save(r.clan);
      return;
    }
    case "clanRepair": {
      const r = repairClanBuilding(own(), player, workArg(args.which));
      put(r.player);
      save(r.clan);
      return;
    }

    // ── Aid: to a member of your own clan, or of an allied one ────────
    case "clanGift": {
      const clan = own();
      const to = ruler(args.toId);
      const what = resourceArg(args.what);
      const amount = num(args.amount);
      const theirs = to.clanId ? world.clans[to.clanId] : undefined;
      let sent: number;
      let taxed: number;
      if (theirs?.id === clan.id) {
        const r = giftToMember(player, to, clan, what, amount);
        put(r.sender);
        put(r.recipient);
        save(r.clan);
        ({ sent, taxed } = r);
      } else {
        if (!theirs || !areAllied(clan, theirs, tick)) {
          throw new EngineError("clan", "You may only aid your own clan and its allies");
        }
        const r = giftToAlly(player, to, theirs, what, amount, eraDay(tick, world.meta.eraStartedAtTick));
        put(r.sender);
        put(r.recipient);
        ({ sent, taxed } = r);
      }
      pushInbox(world, to.id, { type: "clanEvent", detail: `${player.name} sends you ${fmt(sent)} ${what} in aid.` });
      return { ok: true, message: `${fmt(sent)} ${what} sent. ${fmt(taxed)} lost to the levy.` };
    }

    // ── War ───────────────────────────────────────────────────────────
    case "clanDeclareWar": {
      const clan = own();
      if (clan.leaderId !== player.id && clan.viceLeaderId !== player.id) {
        throw new EngineError("rank", "Only the Leader or Vice may declare war");
      }
      const r = declareWar(clan, named(), tick);
      // What every realm makes today is written down. Reparations are measured
      // against it, so nobody can idle their yards once the war turns.
      for (const [c, foe] of [[r.clan, r.target], [r.target, r.clan]] as const) {
        noteWarYields(c, c.members.map((id) => world.players[id]).filter((p): p is Player => !!p), foe.id);
      }
      save(r.clan, r.target);
      tellClans(world, [r.clan, r.target], `${clan.name} declares war on ${r.target.name}!`);
      pushChronicle(world, "war", `⚔ ${clan.name} declares WAR upon ${r.target.name}!`);
      return { ok: true, message: `War is declared on ${r.target.name}.` };
    }
    case "clanBombard":
      return clanBombard(world, player, str(args.clanId), workArg(args.which), str(args.breakTruce) === "1");

    // ── Truce ─────────────────────────────────────────────────────────
    case "clanTruceOffer":
    case "clanTruceAccept": {
      const clan = own();
      const other = named();
      const owed = revengesOwed(world, clan, other, tick);
      const r =
        name === "clanTruceOffer"
          ? offerTruce(clan, other, player.id, tick, owed)
          : acceptTruce(clan, other, player.id, tick, owed);
      save(r.clan, r.other);
      if (r.state === "offered") {
        tellClans(world, [r.other], `${clan.name} offers your clan a truce. Your Leader or Vice may answer it.`);
        return { ok: true, message: `Truce offered to ${other.name}.` };
      }
      const line =
        r.state === "queued"
          ? `${clan.name} and ${other.name} have agreed a truce. It begins when the last revenge between you is spent. Until then no new fight may start: only rulers with a revenge between them may strike each other.`
          : `${clan.name} and ${other.name} are at truce. No blow can land for ${TRUCE.HARD_HOURS} hours, and if none lands for ${TRUCE.TOTAL_HOURS} the war is over. After the first ${TRUCE.HARD_HOURS}, one blow ends it.`;
      tellClans(world, [r.clan, r.other], line);
      pushChronicle(world, "clan", `🕊 ${clan.name} and ${other.name} agree a truce.`);
      return { ok: true, message: r.state === "queued" ? "Truce agreed. It waits on the last revenges." : "The truce begins." };
    }
    case "clanTruceDecline": {
      const clan = own();
      const other = named();
      const r = dropTruceOffer(clan, other, player.id);
      save(r.clan, r.other);
      tellClans(world, [r.other], `${clan.name} sets aside the offer of truce.`);
      return { ok: true, message: "The offer of truce is set aside." };
    }

    // ── Alliances ─────────────────────────────────────────────────────
    case "clanAllyOffer":
    case "clanAllyAccept": {
      const clan = own();
      const other = named();
      const owed = revengesOwed(world, clan, other, tick);
      const r =
        name === "clanAllyOffer"
          ? offerAlliance(clan, other, player.id, tick, owed)
          : acceptAlliance(clan, other, player.id, tick, owed);
      save(r.clan, r.target);
      // An offer folds straight into an accept when they had offered first, so
      // report what actually happened, not what was asked.
      if (!areAllied(r.clan, r.target, tick)) {
        tellClans(world, [r.target], `🤝 ${clan.name} offers your clan an alliance. Your Leader or Vice may answer it.`);
        return { ok: true, message: `Alliance offered to ${other.name}.` };
      }
      tellClans(
        world,
        [r.clan, r.target],
        `🤝 ${clan.name} and ${other.name} are now allied. Your members cannot strike each other, and may share reports and send aid.`,
      );
      pushChronicle(world, "clan", `🤝 ${clan.name} and ${other.name} are allied.`);
      return { ok: true, message: `Allied with ${other.name}.` };
    }
    case "clanAllyDecline": {
      const clan = own();
      const fromId = str(args.clanId);
      save(declineAlliance(clan, fromId, player.id));
      tellClans(world, [world.clans[fromId]], `${clan.name} declines your offer of alliance.`);
      return { ok: true, message: `Offer from ${world.clans[fromId]?.name ?? "that clan"} declined.` };
    }
    case "clanAllyEnd": {
      const clan = own();
      const other = named();
      const r = endAlliance(clan, other, player.id, tick);
      save(r.clan, r.target);
      tellClans(
        world,
        [r.clan, r.target],
        `🤝 ${clan.name} ends its alliance with ${other.name}. Nothing more is shared, and for ${ALLIANCE.ENDING_HOURS} hours neither side may strike the other.`,
      );
      pushChronicle(world, "clan", `🤝 ${clan.name} and ${other.name} go their separate ways — the alliance is ended.`);
      return { ok: true, message: `Alliance with ${other.name} ends in ${ALLIANCE.ENDING_HOURS} hours.` };
    }

    // ── Shared reports ────────────────────────────────────────────────
    case "clanShareReport": {
      const withAllies = str(args.with) === "allies";
      const [found] = readLogsNow<CovertRecord>(world, activeWorldId(), { kind: "covert", key: player.id, ids: [str(args.reportId)], limit: 1 });
      save(shareReport(own(), player, found, withAllies, tick));
      return { ok: true, message: withAllies ? "Shared with your clan and its allies." : "Shared with your clan." };
    }
    case "clanUnshareReport":
      save(unshareReport(own(), player.id, str(args.reportId)));
      return { ok: true, message: "The report is yours alone again." };

    // ── Pinned notices ────────────────────────────────────────────────
    case "clanPin": {
      const clan = own();
      const [msg] = readLogsNow<ForumMessage>(world, activeWorldId(), { kind: "message", key: `clan:${clan.id}`, ids: [str(args.messageId)], limit: 1 });
      if (!msg) throw new EngineError("pin", "That message is no longer in the hall");
      save(pinMessage(clan, player.id, { id: msg.id, authorName: msg.authorName, body: msg.body, tick: msg.tick }));
      return { ok: true, message: "Pinned above the hall." };
    }
    case "clanUnpin":
      save(unpinMessage(own(), player.id, str(args.pinId)));
      return { ok: true, message: "Unpinned." };

    default:
      return NOT_A_CLAN_COMMAND;
  }
}

/**
 * Bombard an enemy clan's work: a war-only artillery strike. Costs ACTION_TURNS.CLAN_BOMBARD_COST turns
 * and crewed trebuchets, and grinds the chosen work toward its 50% floor. The
 * work cannot be touched until its clan's Beacon grace is spent, and each
 * bombardment hands that clan its revenges, deliverable by any member who was
 * there when the stones fell.
 */
function clanBombard(
  world: World,
  attacker: Player,
  targetClanId: string,
  target: ClanWork,
  confirmedBreak: boolean,
): CommandResult {
  const tick = world.meta.tickNumber;
  const aClan = attacker.clanId ? world.clans[attacker.clanId] : undefined;
  if (!aClan) throw new EngineError("clan", "You march under no banner");
  const tClan = world.clans[targetClanId];
  if (!tClan) throw new EngineError("clan", "No such clan");
  if (tClan.id === aClan.id) throw new EngineError("clan", "You cannot bombard your own works");
  if (!aClan.wars.some((w) => w.clanId === tClan.id)) {
    throw new EngineError("war", "You are not at war with that clan");
  }
  if (attacker.onVacation) throw new EngineError("vacation", "You are on vacation — come back to the world first");
  if (attacker.starving) throw new EngineError("starving", "Starving armies will not march");
  const cost = ACTION_TURNS.CLAN_BOMBARD_COST;
  if (attacker.turnsAvailable < cost) throw new EngineError("turns", `A bombardment costs ${cost} action turns`);

  // A clan's works are nobody's duel: a queued truce shuts them off entirely.
  const bar = strikeBar(aClan, tClan, tick, false);
  if (bar.refuse) throw new EngineError("truce", bar.refuse);
  if (bar.breaksTruce && !confirmedBreak) throw new EngineError("truce", TRUCE_WARNING(tClan.name));

  const label = clanBuildingLabel(target);
  if (!bar.breaksTruce && !warIsHot(aClan, tClan, tick)) {
    throw new EngineError("grace", `Their Beacon still burns. Their works cannot be bombarded until its grace is spent.`);
  }
  if (worksLevel(tClan, target) <= 0) throw new EngineError("target", `They have raised no ${label} to break`);
  if (tClan.buildings.integrity[target] <= BUILDING_INTEGRITY_FLOOR) {
    throw new EngineError("target", `Their ${label} is already cracked to its floor`);
  }
  if (crewGear(attacker.army.siegeGear, attacker.army.siegeEngineers).trebuchets <= 0) {
    throw new EngineError("gear", "You need crewed trebuchets — trebuchets plus engineers to work them");
  }

  const outcome = resolveClanBombard(attacker, tClan, target, { rng: Math.random, battleId: randomUUID(), tick });
  const a = outcome.attacker;
  a.turnsAvailable -= cost;
  a.shieldUntilTick = Math.min(a.shieldUntilTick, tick);
  world.players[a.id] = a;

  const damaged = outcome.clan;
  grantClanRevenge(damaged, aClan.id, tick);
  world.clans[damaged.id] = damaged;
  if (bar.breaksTruce) breakTheTruce(world, a, world.clans[aClan.id], world.clans[damaged.id], tick, `bombards the ${label}`);

  const pct = Math.round(outcome.integrityLost * 100);
  tellClans(
    world,
    [world.clans[damaged.id]],
    `${a.name} of ${aClan.name} bombards your ${label} (−${pct}%). Your clan holds ${CLAN_REVENGES_PER_BOMBARD} revenges against theirs for ${REVENGE_WINDOW_HOURS} hours. Any of you who were here may deliver them, on any of their members.`,
  );
  pushChronicle(world, "war", `🎯 ${aClan.name} bombards the ${label} of ${damaged.name} (−${pct}%).`);
  return {
    ok: true,
    message: `Your trebuchets crack the ${damaged.name} ${label} for −${pct}% health. Expect their revenge.`,
  };
}

/** What a ruler is told before a blow that would break a truce. The screens
 *  put this in front of them and send the blow again with `breakTruce=1`. */
export const TRUCE_WARNING = (clanName: string): string =>
  `A truce stands between your clan and ${clanName}. This blow would break it: the war resumes, your clan is marked untrustworthy and loses its Beacon grace, and you are marked ${TRUST.MEMBER_POINTS_PER_BREAK} times over. Confirm to strike anyway.`;
