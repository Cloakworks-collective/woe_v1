// The command pipeline (spec/architecture.md): auth happens in the caller;
// here we validate → apply (pure engine) → persist → record events.
// Used identically by API routes (cmd:*) and UI server actions.

import { cmdUuid } from "./determinism";
import {
  EngineError,
  addStandingOrder,
  answerQuestion,
  applyOnboardingRewards,
  payEndowment,
  retakeExam,
  assignWorkers,
  atWar,
  beaconWatch,
  holdsRevenge,
  mayDeliverClanRevenge,
  spendClanRevenge,
  chatLimitProblem,
  clanMuted,
  giftToMember,
  muteClanMember,
  recordChat,
  unmuteClanMember,
  warIsHot,
  worksLevel,
  bankGold,
  bankResource,
  build,
  dismissOnboarding as dismissOnboardingGrant,
  newEmpire,
  grantLateStart,
  daysLate,
  dequeueBuild,
  dequeueResearch,
  queueBuild,
  queueResearch,
  removeStandingOrder,
  dismissMercenaries,
  hireMercenaries,
  buySiegeGear,
  buySiegeCounter,
  acceptInvite,
  acceptJoinRequest,
  canJoin,
  canRequestJoin,
  clanBuildingLabel,
  clanRank,
  declineInvite,
  denyJoinRequest,
  invitePlayer,
  requestToJoin,
  withdrawJoinRequest,
  areAllied,
  acceptAlliance,
  crewGear,
  declareWar,
  declineAlliance,
  endAlliance,
  offerAlliance,
  departClan,
  departOnVacation,
  returnFromVacation,
  isLeadership,
  setMemberRole,
  transferLeadership,
  depositToClan,
  dischargeSpecialists,
  dischargeTroops,
  trainTroops,
  newClan,
  postOrder,
  buyFromMarket,
  blackMarketBuy,
  blackMarketSell,
  cancelOrder,
  clanCode,
  recordBattle,
  recordGiftFeat,
  recordSaleFeat,
  recordSpyFeat,
  newEraRecords,
  recordWarKills,
  repairBuilding,
  repairSiege,
  sellSiege,
  setSortie,
  setSallyOrder,
  setScoutOrder,
  setArcherOrder,
  setTrebuchetOrder,
  setBombardOrder,
  setTownAim,
  setCatapultOrder,
  setFirePotOrder,
  setFirePotsHeld,
  setParapetOrder,
  setRecruitHour,
  repairWalls,
  resolveBattle,
  resolveBombard,
  resolveClanBombard,
  restTroops,
  describeCovert,
  covertRecords,
  runCovertOp,
  setResearch,
  setTax,
  type OrderAction,
  type OrderCondition,
  trainScouts,
  trainSiegeEngineers,
  trainSpies,
  validateAttack,
  withdrawFromClan,
  wonderDiscount,
  type AttackMode,
  type Player,
  type Resource,
  type UnitLosses,
  tooLongProblem,
} from "../engine";
import {
  ACTION_TURNS,
  TURNS_PER_DAY,
  BUILD_BATCH_MAX,
  CHAT,
  WAR,
  TICKS_PER_HOUR,
  VACATION_DAYS_PER_ERA,
  VACATION_PRODUCTION_FACTOR,
  VACATION_RESEARCH_FACTOR,
  VACATION_TAX_FACTOR,
  VACATION_REATTACK_COOLDOWN_TICKS,
  VACATION_RETURN_SHIELD_MIN_TICKS,
  VACATION_RETURN_SHIELD_TICKS,
  VACATION_TICKS_PER_ERA,
} from "../constants";
import type { Race } from "../constants/races";
import { covertOp } from "../constants/espionage";
import { EXAM_REWARD } from "@/lib/constants";
import { activeWorldId, ageFrozen, dmChannel, pushBattle, pushChronicle, pushCovert, pushInbox, pushMessage, type World } from "./store";
import { preloadLogs, withPreloaded, type LogQuery } from "./logs";
import { num, str, type CommandResult } from "./args";

export type { CommandResult };
import { NOT_A_CLAN_COMMAND, TRUCE_WARNING, clanCommand } from "./clanCommands";
import { breakTheTruce, heldByReparations, settleVictory, strikeGate } from "./clanWorld";
import { REQUEST_CATCH_UP_CAP, REVENGE_WINDOW_TICKS, commitWithRetry, revengePendingOn, runDueTicks, updateCrown } from "./world";
import { forwardCommand, worldServiceEnabled } from "./worldClient";
import {
  NOT_AN_AGENT_COMMAND,
  agentRateProblem,
  isAgent,
  letterProblem,
  ordersCommand,
  rememberReply,
  rememberedReply,
} from "./agentRules";

function regularKills(l: UnitLosses): number {
  return l.footmen + l.archers + l.cavalry + l.engineers;
}

/**
 * The only commands that still work once the age has been won.
 *
 * An ALLOWLIST, deliberately — a denylist would silently admit every command
 * added afterwards, and the whole point is that a sealed final ladder stays
 * sealed. Nothing here can change the standings:
 *
 *   syncPlayer       page-load housekeeping; §14.2 breaks without it
 *   grantCharter     a payment that lands after the bell is still honoured
 *   revokeCharter    …and so is a refund
 *   chat             let people congratulate the winner
 *   dismissOnboarding / finishTour   dismissing a panel is not a game action
 *
 * Everything else — attacking, building, trading, training, clan politics —
 * is refused until an admin closes the age (`adminCloseAge`, which does not
 * route through here). The world's clock is stopped too: see `runDueTicks`.
 */
const ALLOWED_AFTER_VICTORY: ReadonlySet<string> = new Set([
  "syncPlayer",
  "grantCharter",
  "revokeCharter",
  "chat",
  "dismissOnboarding",
  // Reading is still allowed once the age is won — the endowment is worthless
  // by then, but a player who was mid-examination should not hit a wall.
  "examAnswer",
  "examRetake",
  "finishTour",
]);

/**
 * What a GUEST may do: anything that touches only their own realm and the
 * system (spec/auth.md §4).
 *
 * An ALLOWLIST, for the same reason `ALLOWED_AFTER_VICTORY` is one: a command
 * added later is closed to guests until somebody decides it is safe. Everything
 * absent from this set reaches another player or speaks in public — attacks,
 * scouts and spies, the Bazaar in both directions (gold is plentiful, so a
 * guest alt buying its owner's caravans at the top of the band is a transfer),
 * clans and aid, chat — or is the Charter's, which a guest cannot hold.
 *
 * This is a security boundary, not a balance number, and is deliberately not
 * tunable per age.
 */
export const GUEST_COMMANDS: ReadonlySet<string> = new Set([
  // housekeeping and the tutorial
  "syncPlayer", "claimEmpire", "dismissGuest", "dismissOnboarding", "finishTour", "examAnswer", "examRetake",
  // the realm
  "setTax", "assignWorkers", "recallWorkers", "build", "repairWalls", "repairBuilding",
  "setResearch", "setRecruitHour", "bank", "bankRes",
  // the army — raised, kept and ordered, never marched
  "trainSpies", "trainScouts", "trainEngineers", "trainTroops",
  "dischargeSpies", "dischargeScouts", "dischargeEngineers", "dischargeTroops",
  "buyMercs", "dismissMercs", "rest",
  "buySiegeGear", "buySiegeCounter", "repairSiege", "sellSiege",
  "setSortie", "setTrebuchetOrder", "setBombardOrder", "setTownAim", "setArcherOrder",
  "setScoutOrder", "setSallyOrder", "setCatapultOrder", "setFirePotOrder", "setFirePotsHeld",
  "setParapetOrder",
  // the fence is the system, not a player
  "blackMarketSell", "blackMarketBuy",
]);

export const GUEST_REFUSAL =
  "Save your kingdom first — a guest may rule their own realm, but not reach beyond it.";

/**
 * Apply one command to an in-memory world (no persistence — the caller commits).
 * Returns the command's result plus whether the world changed. This is the
 * shared heart of both write models:
 *   - in-process store (§14.1): wrapped in `commitWithRetry` by `runCommand`.
 *   - single-writer service (§14.2): called directly on the service's world,
 *     serialized by its queue (see `worldService/main.ts`).
 * `createEmpire` is special — it has no existing player, so it's handled before
 * the player lookup.
 */
export function applyOneCommand(
  world: World,
  playerId: string,
  name: string,
  args: Record<string, unknown>,
): { result: CommandResult; dirty: boolean } {
  // No age is open: the world is an empty stand-in and nothing may land in it.
  if (world.meta.betweenAges) {
    return { result: { ok: false, message: "No age is open. The next one has not begun." }, dirty: false };
  }
  // The world moves before every command — but a page view or a button press
  // only absorbs a small hiccup inline (REQUEST_CATCH_UP_CAP). Deep catch-up
  // after real downtime belongs to the cron and the service loop, which run
  // uncapped; a random player's request should never stand behind a marathon.
  runDueTicks(world, new Date(), REQUEST_CATCH_UP_CAP);

  if (name === "createEmpire") {
    if (ageFrozen(world)) {
      return { result: { ok: false, message: "This age has ended. Found your realm when the next one opens." }, dirty: false };
    }
    try {
      const result = createEmpireCmd(world, playerId, args);
      updateCrown(world); // a founding shifts the ladder — recompute the crown
      return { result, dirty: true };
    } catch (e) {
      if (e instanceof EngineError) return { result: { ok: false, message: e.message }, dirty: true };
      throw e;
    }
  }

  const player = world.players[playerId];
  if (!player) return { result: { ok: false, message: "No such empire." }, dirty: false };
  if (player.banned) {
    return { result: { ok: false, message: "This empire has been banished by the crown." }, dirty: false };
  }
  player.lastSeenAtMs = Date.now(); // presence for the ladder's Online column
  // The regent is here, so bombarded housing stops being free. See intakeHousing.
  player.roofDamageUnseen = false;

  // A guest reaches no further than their own walls.
  // An agent's command may carry an idempotency key (spec/auth.md §5). The
  // key and its answer live on the empire, inside the same commit as the
  // command itself, so a retry after a lost reply is answered from the record
  // and never runs twice.
  const idem = isAgent(player) ? str(args.__idem).slice(0, 80) : "";
  if ("__idem" in args) {
    args = { ...args };
    delete args.__idem;
  }
  if (idem) {
    const earlier = rememberedReply(player, idem);
    if (earlier) return { result: { ...earlier, replayed: true }, dirty: false };
  }
  if (isAgent(player)) {
    if (world.meta.botsPaused) {
      return { result: { ok: false, message: "The crown has halted every AI ruler." }, dirty: false };
    }
    const slow = agentRateProblem(player);
    if (slow) return { result: { ok: false, message: slow }, dirty: true };
    // A person collects the opening charges by loading a page; an agent loads
    // none, so they are settled as it acts.
    applyOnboardingRewards(player);
  }

  if (player.guest && !GUEST_COMMANDS.has(name)) {
    return { result: { ok: false, message: GUEST_REFUSAL, guestBlocked: true }, dirty: true };
  }

  // The age is over. The final ladder is frozen, and it stays frozen — no
  // attack, trade or build can move it while the realm waits for the age to be
  // sealed. (Reads are untouched; the world is still fully browsable.)
  if (ageFrozen(world) && !ALLOWED_AFTER_VICTORY.has(name)) {
    return {
      result: {
        ok: false,
        message: world.meta.winner
          ? `The age has ended — ${world.meta.winner.name} is proclaimed victor. The ladder is sealed until the next era opens.`
          : "The age has ended. The ladder is sealed until the next one opens.",
      },
      dirty: true, // the presence stamp above still deserves persisting
    };
  }

  // `dispatch` may replace the empire's record, so the reply is written onto
  // whichever one the world holds afterwards.
  const settle = (result: CommandResult): { result: CommandResult; dirty: boolean } => {
    const now = world.players[playerId];
    if (idem && now) rememberReply(now, idem, result);
    return { result, dirty: true };
  };
  try {
    const result = dispatch(world, player, name, args);
    // §14.3: every command can reorder the ladder top — credit the crown-holder
    // by exact elapsed ms right now, not at the next 10-minute tick boundary.
    updateCrown(world);
    return settle(result ?? { ok: true });
  } catch (e) {
    // A user-level rejection still persists the ticks that ran this pass.
    if (e instanceof EngineError) return settle({ ok: false, message: e.message });
    throw e; // unexpected — bubble out (neither a conflict nor a user error)
  }
}

/**
 * Execute one command for one player. Catches EngineError into {ok:false}.
 *
 * Two write models, chosen by env:
 *   - `WORLD_SERVICE_URL` set → forward the command to the single-writer world
 *     service (§14.2), which serializes it against every other mutation.
 *   - otherwise → apply locally under optimistic concurrency (§14.1):
 *     `commitWithRetry` reloads + replays on a lost compare-and-swap.
 */
export async function runCommand(
  playerId: string,
  name: string,
  args: Record<string, unknown>,
): Promise<CommandResult> {
  if (worldServiceEnabled()) return forwardCommand(playerId, name, args);
  const preloaded = await preloadLogs(activeWorldId(), logsForCommand(playerId, name, args));
  return commitWithRetry<CommandResult>((world) => withPreloaded(preloaded, () => applyOneCommand(world, playerId, name, args)));
}

/**
 * The log entries a command reads inside its synchronous step: a report to
 * share, a message to pin, the letters already sent today to an AI ruler. The
 * outbox holds whatever is newer.
 */
/** A battle reaches the realm's news when at least this many REGULARS die in
 *  it, the two sides together (hired mercenaries are not counted). */
export const NEWS_BATTLE_DEAD = 10;

export function logsForCommand(playerId: string, name: string, args: Record<string, unknown>): LogQuery[] {
  switch (name) {
    case "clanShareReport":
      return [{ kind: "covert", key: playerId, ids: [str(args.reportId)], limit: 1 }];
    case "clanPin":
      return [{ kind: "message", ids: [str(args.messageId)], limit: 1 }];
    case "chat": {
      // A letter to an AI ruler: the day's limit counts the letters already sent.
      const channel = str(args.channel);
      return channel.startsWith("dm:") ? [{ kind: "message", key: dmChannel(playerId, channel.slice(3)), limit: 50 }] : [];
    }
    default:
      return [];
  }
}

/**
 * Commands the SERVER issues to itself. Never reachable from a client.
 *
 * `runCommand` trusts its caller: it is how a verified payment becomes a
 * Charter and how a founding lands. The two client entry points — the form
 * action and `POST /api/cmd/[name]` — used to hand it whatever name the client
 * sent, so `grantCharter` was one request away for anyone signed in.
 *
 * A DENYLIST here, unlike `ALLOWED_AFTER_VICTORY`, because the default for a
 * new command is that players may issue it; what must be remembered is the
 * rare one they may not. Anything added below is a command whose authority
 * comes from somewhere other than the player asking.
 */
export const INTERNAL_COMMANDS: ReadonlySet<string> = new Set([
  "createEmpire", // founding goes through the sign-in flow, which owns the account
  "grantCharter", // only a verified payment may seal a Charter
  "revokeCharter", // …and only a refund or the admin may break it
  "syncPlayer", // page-load housekeeping
  "claimEmpire", // a guest's kingdom passing to the account that signed in
  "dismissGuest", // the keep-one choice: the guest kingdom is let go
  "abdicate", // the keep-one choice: the account's older empire is left unmanned
]);

/**
 * The one door for a command that arrived from OUTSIDE — a browser form, the
 * CLI, an agent. Refuses the internal set, then runs it as `runCommand` would.
 */
export async function runClientCommand(
  playerId: string,
  name: string,
  args: Record<string, unknown>,
): Promise<CommandResult> {
  if (INTERNAL_COMMANDS.has(name)) {
    return { ok: false, message: "That is not a command you may issue." };
  }
  return runCommand(playerId, name, args);
}

/**
 * Found a new empire — ONE per account per age.
 *
 * The id is generated by the caller (Next.js has crypto and owns the session),
 * so this stays a plain world mutation that both write models share.
 *
 * The one-per-age rule lives here rather than in the route because this is the
 * only place a founding can happen, and because it must be checked against the
 * same world snapshot it writes to. Under the compare-and-swap model (§14.1)
 * two simultaneous foundings from the same account both read a world without an
 * empire; the loser's commit fails the version check, replays against the
 * winner's world, and hits this line the second time around. Checking in the
 * action instead would let both through.
 */
function createEmpireCmd(world: World, id: string, args: Record<string, unknown>): CommandResult {
  const name = str(args.name).trim().slice(0, 30);
  const race = str(args.race || "human") as Race;
  const accountId = str(args.accountId);
  if (!accountId) throw new EngineError("account", "No account — sign in first.");
  if (name.length < 2) throw new EngineError("name", "Name your empire (2+ letters).");
  if (world.players[id]) throw new EngineError("id", "That empire already exists.");
  const existing = Object.values(world.players).find((p) => p.accountId === accountId);
  if (existing) {
    throw new EngineError("account", `You already rule ${existing.name} this age.`);
  }
  if (Object.values(world.players).some((p) => p.name.toLowerCase() === name.toLowerCase())) {
    throw new EngineError("name", "That name is taken.");
  }
  const p = newEmpire({ id, name, race, joinedAtTick: world.meta.tickNumber });
  // Founded after the age began: a head start scaled to the days missed,
  // much of it as an endowment no one else can touch (spec/ages.md §13).
  grantLateStart(p, daysLate(world.meta.tickNumber, world.meta.eraStartedAtTick, TURNS_PER_DAY));
  p.accountId = accountId;
  // Decided by the caller from the session, never by the client: only the two
  // founding paths (the sign-in flow, an operator founding a bot) reach here.
  if (args.guest === true) p.guest = true;
  if (args.agent === true) {
    p.isAgent = true;
    const tag = str(args.spokenFor).trim().slice(0, 40);
    if (tag) p.spokenFor = tag;
  }
  world.players[id] = p;
  return { ok: true, message: "Empire founded." };
}

function dispatch(
  world: World,
  player: Player,
  name: string,
  args: Record<string, unknown>,
): CommandResult | void {
  const tick = world.meta.tickNumber;
  const clan = player.clanId ? world.clans[player.clanId] : undefined;
  const put = (p: Player) => (world.players[p.id] = p);

  switch (name) {
    // ── Account / session mutations (routed through the writer in §14.2) ──
    case "syncPlayer": {
      // Page-load housekeeping that must pass through the single writer: pay out
      // completed Regent's Charges (idempotent) and keep the presence stamp
      // fresh. There is no token to backfill any more — the credential belongs
      // to the account, not the empire.
      applyOnboardingRewards(player);
      return; // lastSeenAtMs already stamped by applyOneCommand
    }
    case "claimEmpire": {
      // "Save your kingdom": the guest signed in with a real identity, and this
      // empire passes to that account. One empire per account per age still
      // holds, checked against the same world this writes to.
      const to = str(args.accountId);
      if (!to) throw new EngineError("account", "No account to claim for.");
      if (!player.guest) throw new EngineError("guest", "This kingdom is already saved.");
      const theirs = Object.values(world.players).find((q) => q.accountId === to && q.id !== player.id);
      if (theirs) {
        throw new EngineError("account", `That account already rules ${theirs.name} this age.`);
      }
      player.accountId = to;
      player.guest = false;
      pushInbox(world, player.id, {
        type: "info",
        detail: "📜 Your kingdom is saved. The realm beyond your walls is open to you.",
      });
      return { ok: true, message: "Your kingdom is saved." };
    }
    case "dismissGuest": {
      // The keep-one choice, keeping the account's own empire: the guest
      // kingdom goes now, exactly as it would when its 72 hours ran out.
      if (!player.guest) throw new EngineError("guest", "Only a guest kingdom can be dismissed.");
      if (player.accountId) (world.meta.expiredGuestAccounts ??= []).push(player.accountId);
      delete world.players[player.id];
      return { ok: true, message: "The guest kingdom is dismissed." };
    }
    case "abdicate": {
      // The keep-one choice, keeping the guest kingdom: the account's older
      // empire stands unmanned until the age ends, like a retired AI ruler —
      // nothing is deleted, so no clan or battle loses its other side.
      if (player.guest) throw new EngineError("guest", "A guest kingdom cannot abdicate.");
      player.accountId = undefined;
      player.abdicated = true;
      pushInbox(world, player.id, { type: "info", detail: "👑 Your ruler has abdicated. This realm stands unmanned." });
      return { ok: true, message: `${player.name} is left unmanned.` };
    }
    case "grantCharter": {
      if (!player.premium) {
        player.premium = true;
        pushInbox(world, player.id, {
          type: "info",
          detail: "👑 The Royal Charter is sealed — the Steward enters your service.",
        });
      }
      return { ok: true, message: "The Royal Charter is sealed." };
    }
    case "revokeCharter":
      // A refund, or the admin. The queues and orders stay where they are,
      // asleep: they are the ruler's, and wake if the Charter returns.
      player.premium = false;
      return { ok: true, message: "The Royal Charter is withdrawn." };
    case "dismissOnboarding":
      return dismissOnboardingGrant(player), undefined;
    case "finishTour":
      player.onboarding = { claimed: [], ...player.onboarding, toured: true };
      return;
    case "examAnswer": {
      // The index is validated against the server's own position inside
      // answerQuestion — a client that could choose its own question could skip
      // to the last one and claim the endowment for a single lucky guess.
      // The examination raises its own error type; a bad answer over the API
      // is a refusal like any other, never a server fault.
      let next: Player;
      try {
        next = answerQuestion(player, Number(args.index), Number(args.choice));
      } catch (e) {
        throw new EngineError("exam", e instanceof Error ? e.message : "That answer cannot be taken.");
      }
      const { player: settled, paid } = payEndowment(next);
      put(settled);
      if (paid) {
        pushInbox(world, player.id, {
          type: "info",
          detail: `🎓 The Collegium seals your examination — ${EXAM_REWARD.gold.toLocaleString("en-US")} gold and ${EXAM_REWARD.resources.toLocaleString("en-US")} of every resource are endowed to your treasury.`,
        });
        return { ok: true, message: "The Collegium endows your treasury." };
      }
      return;
    }
    case "examRetake":
      put(retakeExam(player));
      return;

    // ── Economy & management ──────────────────────────────────────────
    case "setTax":
      return put(setTax(player, Number(args.rate)).player), undefined;
    case "assignWorkers":
      return put(assignWorkers(player, args.role as never, num(args.count)).player), undefined;
    case "recallWorkers":
      return put(assignWorkers(player, args.role as never, -num(args.count)).player), undefined;
    case "trainSpies":
      return put(trainSpies(player, num(args.count)).player), undefined;
    case "trainScouts":
      return put(trainScouts(player, num(args.count)).player), undefined;
    case "trainEngineers":
      return put(trainSiegeEngineers(player, num(args.count)).player), undefined;
    case "trainTroops":
      return (
        put(trainTroops(player, args.type as never, args.tier as never, num(args.count), tick).player),
        undefined
      );
    case "dischargeSpies":
      return put(dischargeSpecialists(player, "spy", num(args.count)).player), undefined;
    case "dischargeScouts":
      return put(dischargeSpecialists(player, "scout", num(args.count)).player), undefined;
    case "dischargeEngineers":
      return put(dischargeSpecialists(player, "engineer", num(args.count)).player), undefined;
    case "dischargeTroops":
      return (
        put(dischargeTroops(player, args.type as never, args.tier as never, num(args.count)).player),
        undefined
      );
    case "build": {
      // `count` lets the UI offer batch buttons (housing is built 1/5/10 at a
      // time). Each level is still paid at its own price — see build().
      const count = args.count === undefined ? 1 : Math.max(1, Math.min(BUILD_BATCH_MAX, num(args.count)));
      const r = build(player, args.id as never, count);
      put(r.player);
      for (const e of r.events) pushInbox(world, player.id, e);
      if (count > 1) {
        const built = r.events.length;
        return {
          ok: true,
          message:
            built === count
              ? `${built} raised.`
              : `${built} of ${count} raised — the treasury ran dry.`,
        };
      }
      return;
    }
    case "setRecruitHour": {
      const r = setRecruitHour(player, num(args.offset), tick);
      put(r.player);
      for (const e of r.events) pushInbox(world, player.id, e);
      return { ok: true, message: r.events[0]?.type === "info" ? "Your dawn is moved." : undefined };
    }
    case "repairWalls":
      return put(repairWalls(player).player), undefined;
    case "repairBuilding":
      return put(repairBuilding(player, args.id as never).player), undefined;
    case "setResearch":
      return put(setResearch(player, args.field as never).player), undefined;
    case "rest":
      // `points` is new; the bare "rest" of the old flat +20 button still
      // arrives from saved links and scripts, and means "one point".
      return put(restTroops(player, num(args.points ?? 1)).player), undefined;
    // "surrender" is the pre-rename wire name — kept so existing CLI scripts
    // and realm-token clients don't break. `flag` likewise aliases `away`.
    case "vacation":
    case "surrender":
      return doVacation(world, player, Boolean(args.away ?? args.flag));
    case "bank":
      return put(bankGold(player, num(args.amount)).player), undefined;
    case "bankRes": {
      const what = str(args.what);
      if (!["food", "wood", "stone", "ore"].includes(what))
        throw new EngineError("what", "Unknown resource");
      return put(bankResource(player, what as never, num(args.amount)).player), undefined;
    }
    case "buyMercs":
      return (
        put(
          hireMercenaries(
            player,
            args.type as never,
            args.tier as never,
            num(args.count),
            wonderDiscount(clan),
          ).player,
        ),
        undefined
      );
    // No refund — see dismissMercenaries. Frees the Muster Hall bed, nothing else.
    case "dismissMercs":
      return (
        put(
          dismissMercenaries(player, args.type as never, args.tier as never, num(args.count))
            .player,
        ),
        undefined
      );
    case "buySiegeGear":
      return (
        put(buySiegeGear(player, args.type as never, num(args.count), wonderDiscount(clan)).player),
        undefined
      );
    case "buySiegeCounter":
      return (
        put(buySiegeCounter(player, args.type as never, num(args.count), wonderDiscount(clan)).player),
        undefined
      );

    // ── The Steward (Royal Charter premium; spec/clans.md) ──────────
    case "queueBuild":
      return put(queueBuild(player, args.id as never).player), undefined;
    case "queueBuildCancel":
      return put(dequeueBuild(player, num(args.index)).player), undefined;
    case "queueResearch":
      return put(queueResearch(player, args.field as never).player), undefined;
    case "queueResearchCancel":
      return put(dequeueResearch(player, num(args.index)).player), undefined;
    case "orderAdd": {
      const when = parseCondition(args);
      const then = parseAction(args);
      return put(addStandingOrder(player, cmdUuid(), when, then).player), undefined;
    }
    case "orderRemove":
      return put(removeStandingOrder(player, str(args.orderId)).player), undefined;

    // ── The engine yard ───────────────────────────────────────────────
    // A long bombardment is a running expense: engines wear down, fire weaker
    // as they do, and must be mended between volleys or sold when the treasury
    // runs dry.
    case "repairSiege":
      return put(repairSiege(player, args.type as never).player), undefined;
    case "sellSiege":
      return put(sellSiege(player, args.type as never, num(args.count)).player), undefined;
    case "setSortie":
      return put(setSortie(player, str(args.enabled) === "true").player), undefined;
    case "setTrebuchetOrder":
      return put(setTrebuchetOrder(player, str(args.order)).player), undefined;
    case "setBombardOrder":
      return put(setBombardOrder(player, str(args.order)).player), undefined;
    case "setTownAim":
      return put(setTownAim(player, str(args.aim)).player), undefined;
    case "setArcherOrder":
      return put(setArcherOrder(player, str(args.order)).player), undefined;
    case "setScoutOrder":
      return put(setScoutOrder(player, str(args.order)).player), undefined;
    case "setSallyOrder":
      return put(setSallyOrder(player, str(args.order)).player), undefined;
    case "setCatapultOrder":
      return put(setCatapultOrder(player, str(args.order)).player), undefined;
    case "setFirePotOrder":
      return put(setFirePotOrder(player, str(args.order)).player), undefined;
    case "setFirePotsHeld":
      return put(setFirePotsHeld(player, str(args.held) === "true").player), undefined;
    case "setParapetOrder":
      return put(setParapetOrder(player, str(args.order)).player), undefined;

    // ── War ───────────────────────────────────────────────────────────
    case "attack":
      return doAttack(world, player, str(args.targetId), args.mode as AttackMode, args);

    // ── Espionage ─────────────────────────────────────────────────────
    // ── The shadow war ────────────────────────────────────────────────
    // One entry point for both arms. Scouts gather and counter; spies destroy
    // and steal. Both spend from the same scarce pool of spy turns.
    case "covert": {
      const target = world.players[str(args.targetId)];
      if (!target || target.guest) throw new EngineError("target", "No such empire");
      // Your own house and your own banner are both off limits. The attack
      // validator has always refused these; the shadow war never did, so a
      // player could scout themselves or read a clanmate's ledger.
      if (target.id === player.id)
        throw new EngineError("target", "You cannot spy on your own empire");
      if (player.clanId && player.clanId === target.clanId)
        throw new EngineError("clan", "They march under your own banner");
      if (target.shieldUntilTick > tick)
        throw new EngineError("shield", "That empire is under a shield.");
      // Vacation stops the shadow war too, not merely the army. A ruler who has
      // stepped out of the age cannot answer a scout or hunt a spy — there is
      // nobody home to catch anyone — so leaving covert work open would make an
      // absence a standing invitation to be read and robbed at no risk. It also
      // keeps one sentence true everywhere: while you are away, NOTHING lands.
      if (target.onVacation)
        throw new EngineError("vacation", "They are away from the world and cannot be touched.");

      // A clan war doubles wall and engine damage and catches more spies
      // (SPYING). Formally at war is not enough: the target's Beacon may still
      // be sounding, in which case their people take peacetime damage.
      const targetClan = target.clanId ? world.clans[target.clanId] : undefined;
      const covertWar = warIsHot(clan, targetClan, tick);
      const spying = covertOp(str(args.op))?.arm === "spy";
      // Scouts only look, so no alliance or truce stops them. Spies are a
      // blow like any other: refused against an ally and in a truce's first
      // day. After that they may try their luck, and a truce ends only if one
      // of them is caught.
      const gate = spying ? strikeGate(world, player, target, tick) : undefined;
      if (gate?.refuse) throw new EngineError("clan", gate.refuse);
      // The ruler names the turns, for scouts and spies alike. Too few and the
      // party refuses, which is theirs to learn.
      if (args.turns === undefined || args.turns === null || args.turns === "")
        throw new EngineError("turns", "Say how many spy turns they may take.");
      const offered = num(args.turns);
      const r = runCovertOp(
        player, target, str(args.op), num(args.agents), tick, Math.random, covertWar, offered,
        beaconWatch(targetClan),
      );
      // A caught spy opens a revenge window exactly as an attack does — and
      // like an attack, drops the entries whose window has already shut, so
      // the list cannot grow for the whole age.
      r.defender.recentAttackers = r.defender.recentAttackers.filter(
        (x) => tick - x.tick <= REVENGE_WINDOW_TICKS,
      );
      // Remember the order so the consoles can open on it next time.
      if (r.op.arm === "scout") {
        r.attacker.lastScoutOp = r.op.id;
        r.attacker.lastScoutAgents = r.sent;
        r.attacker.lastScoutTurns = offered;
      } else {
        r.attacker.lastSpyOp = r.op.id;
        r.attacker.lastSpyAgents = r.sent;
        r.attacker.lastSpyTurns = offered;
      }

      // File the reports BEFORE the players are stored, so what is persisted
      // carries them. A report is figures, never prose (describeCovert words
      // it on reading), and the figures are what was true at the time.
      const reportId = cmdUuid();
      const sufferedId = r.suffered ? cmdUuid() : undefined;
      const { sent: sentRecord, suffered: sufferedRecord } = covertRecords(
        r, { sent: reportId, suffered: sufferedId ?? "" }, tick, player, target,
      );
      pushCovert(world, player.id, sentRecord);
      if (sufferedRecord) pushCovert(world, target.id, sufferedRecord);
      const told = describeCovert(sentRecord);
      const toldThem = sufferedRecord ? describeCovert(sufferedRecord) : undefined;
      put(r.attacker);
      world.players[target.id] = r.defender;
      if (gate?.breaksTruce && r.exposed && clan && targetClan) {
        breakTheTruce(world, r.attacker, clan, targetClan, tick, `is caught with spies inside ${target.name}`);
      }

      if (!r.exposed && ((r.resourcesDestroyed ?? 0) > 0 || (r.gearDestroyed ?? 0) > 0)) {
        const records = world.eraRecords ?? (world.eraRecords = newEraRecords());
        recordSpyFeat(records, player.id, player.name, clanCode(clan?.name), {
          resourcesDestroyed: r.resourcesDestroyed,
          gearDestroyed: r.gearDestroyed,
        });
      }
      // One tiding each, a line and a link to the report.
      pushInbox(
        world,
        player.id,
        r.op.arm === "scout"
          ? { type: "scoutReport", targetName: target.name, detail: told.detail, reportId, opId: r.op.id }
          : { type: "spyReport", op: r.op.name, targetName: target.name, caught: r.exposed, detail: told.detail, reportId, opId: r.op.id },
      );
      if (toldThem) {
        pushInbox(
          world,
          target.id,
          r.exposed
            ? { type: "spiesCaught", attackerName: player.name, executed: r.intercepted, op: r.op.name, detail: toldThem.detail, reportId: sufferedId, opId: r.op.id }
            : { type: "sabotaged", detail: toldThem.detail, reportId: sufferedId, opId: r.op.id },
        );
      }
      // A refusal names the least the party will go for; that is how a ruler
      // learns the price, so it goes on the page and not only in the log.
      return { ok: true, message: r.outcome === "refused" || r.outcome === "failed" ? told.story : told.detail };
    }

    // ── The Grand Bazaar ──────────────────────────────────────────────
    case "marketPost": {
      const r = postOrder(
        player,
        world.orders,
        args.resource as Resource,
        num(args.amount),
        Math.floor(Number(args.price)), // ask prices are whole gold (2–50)
        cmdUuid(),
        tick,
      );
      put(r.seller);
      world.orders.push(r.order);
      return;
    }
    case "marketCancel": {
      const r = cancelOrder(player, world.orders, str(args.orderId));
      put(r.seller);
      world.orders = r.orders;
      return {
        ok: true,
        message: r.lost
          ? `The caravan turns for home — ${r.returned.toLocaleString("en-US")} recovered, ${r.lost.toLocaleString("en-US")} lost on the road.`
          : "The caravan turns for home.",
      };
    }
    case "marketBuy": {
      const r = buyFromMarket(player, world.orders, args.resource as Resource, num(args.amount), tick);
      put(r.buyer);
      world.orders = r.orders;
      // Pay sellers their net (the 5% fee is burned) — anonymously.
      const saleRecords = world.eraRecords ?? (world.eraRecords = newEraRecords());
      for (const f of r.fills) {
        const seller = world.players[f.sellerId];
        if (seller) {
          seller.gold += f.netGold;
          const sellerClan = seller.clanId ? world.clans[seller.clanId] : undefined;
          recordSaleFeat(saleRecords, seller.id, seller.name, clanCode(sellerClan?.name), f.netGold);
          pushInbox(world, seller.id, {
            type: "marketSale",
            resource: args.resource as Resource,
            amount: f.amount,
            goldNet: f.netGold, // already a whole number
          });
        }
      }
      return;
    }

    // ── The Black Market (the fence) ──────────────────────────────────
    // Settled against the SYSTEM, not a player: instant, unlimited, and
    // deliberately the worst price on both sides. No caravan, no travel,
    // no counterparty to race.
    case "blackMarketSell": {
      const resource = args.resource as Resource;
      const r = blackMarketSell(player, resource, num(args.amount));
      put(r.player);
      return {
        ok: true,
        message: `The fence takes ${num(args.amount).toLocaleString("en-US")} ${resource} for ${r.gold.toLocaleString("en-US")} gold.`,
      };
    }
    case "blackMarketBuy": {
      const resource = args.resource as Resource;
      const r = blackMarketBuy(player, resource, num(args.amount));
      put(r.player);
      return {
        ok: true,
        message: `${num(args.amount).toLocaleString("en-US")} ${resource} delivered for ${r.cost.toLocaleString("en-US")} gold.`,
      };
    }

    // ── Chat ──────────────────────────────────────────────────────────
    case "chat": {
      const body = str(args.body).trim();
      if (!body) throw new EngineError("body", "Say something");
      const long = tooLongProblem(body);
      if (long) throw new EngineError("body", long);
      let channel = str(args.channel);
      const isLetter = channel.startsWith("dm:");
      if (channel === "clan") {
        if (!clan) throw new EngineError("clan", "You have no clan");
        // Silenced members keep reading; they just cannot add to it.
        if (clanMuted(clan, player.id, tick)) {
          throw new EngineError("muted", "Your leadership has silenced you in the hall. You can still read it.");
        }
        channel = `clan:${clan.id}`;
      } else if (isLetter) {
        const other = channel.slice(3);
        const to = world.players[other];
        if (!to) throw new EngineError("dm", "No such empire");
        channel = dmChannel(player.id, other);
        const refused = letterProblem(world, player, to, tick, channel);
        if (refused) throw new EngineError("dm", refused);
      } else {
        // There is no public room: the wider conversation lives on Discord.
        throw new EngineError("channel", "There is no public chat. Write a letter, or speak in your clan hall.");
      }
      // Letters are exempt: a private thread with one other ruler is not a room
      // anyone can be shouted out of.
      if (!isLetter) {
        const now = Date.now();
        const tooSoon = chatLimitProblem(player, now);
        if (tooSoon) throw new EngineError("rate", tooSoon);
        recordChat(player, now);
      }
      pushMessage(world, {
        id: cmdUuid(),
        channel,
        authorId: player.id,
        authorName: player.name,
        body,
        tick,
      });
      return;
    }

    default: {
      const o = ordersCommand(world, player, name, args);
      if (o !== NOT_AN_AGENT_COMMAND) return o;
      const r = clanCommand(world, player, name, args);
      if (r === NOT_A_CLAN_COMMAND) throw new EngineError("command", `Unknown command: ${name}`);
      return r;
    }
  }
}

// ── Standing-order form parsing (validated in the engine) ──────────────────

function parseCondition(args: Record<string, unknown>): OrderCondition {
  switch (str(args.whenKind)) {
    case "building":
      return { kind: "building", building: args.whenBuilding as never, level: num(args.whenLevel) };
    case "research":
      return { kind: "research", field: args.whenField as never, level: num(args.whenLevel) };
    case "gold":
      return { kind: "gold", amount: num(args.whenAmount) };
    case "resource":
      return { kind: "resource", resource: args.whenResource as never, amount: num(args.whenAmount) };
    default:
      throw new EngineError("condition", "Choose a condition");
  }
}

function parseAction(args: Record<string, unknown>): OrderAction {
  // Only the training actions carry a count; a build or a tax order sent
  // without one (the API, the CLI, a bot) must not fail on it.
  const count = () => num(args.thenCount);
  switch (str(args.thenKind)) {
    case "trainSpies":
    case "trainScouts":
    case "trainEngineers": {
      const n = count();
      return { kind: str(args.thenKind) as never, count: n, remaining: n };
    }
    case "trainTroops": {
      const n = count();
      return {
        kind: "trainTroops",
        type: args.thenType as never,
        tier: args.thenTier as never,
        count: n,
        remaining: n,
      };
    }
    case "build":
      return { kind: "build", building: args.thenBuilding as never };
    case "setTax": {
      // API sends thenRate (0–1); the UI form sends thenRatePct (0–100).
      const rate =
        args.thenRate !== undefined ? Number(args.thenRate) : Number(args.thenRatePct) / 100;
      return { kind: "setTax", rate };
    }
    default:
      throw new EngineError("action", "Choose an action");
  }
}

// ── Attack orchestration ────────────────────────────────────────────────────

function doAttack(
  world: World,
  attacker: Player,
  targetId: string,
  mode: AttackMode,
  args: Record<string, unknown>,
): CommandResult {
  const tick = world.meta.tickNumber;
  const defender = world.players[targetId];
  // A guest's kingdom is unlisted and cannot be struck — to everyone else it
  // is simply not there.
  if (!defender || defender.guest) throw new EngineError("target", "No such empire");

  const aClan = attacker.clanId ? world.clans[attacker.clanId] : undefined;
  const dClan = defender.clanId ? world.clans[defender.clanId] : undefined;
  const clanWar = atWar(aClan, dClan);

  // An alliance or a truce may stand between these two banners. An ally
  // cannot be struck at all; a truce refuses the blow in its first day, and
  // after that the blow lands and ends it — which the ruler must have been
  // warned of and confirmed (`breakTruce`, from TruceStrikeDialog).
  const gate = strikeGate(world, attacker, defender, tick);
  if (gate.refuse) throw new EngineError("clan", gate.refuse);
  if (gate.breaksTruce && String(args.breakTruce ?? "") !== "1") {
    throw new EngineError("truce", TRUCE_WARNING(dClan!.name));
  }

  // Clan revenge (spec/clans.md): our clan's work was bombarded by the
  // defender's clan, this player was a member at that moment, and the window
  // is still open. Any such member may deliver one of the strikes.
  const clanRevengeAuthorized =
    mode === "revenge" && !!dClan && mayDeliverClanRevenge(aClan, dClan.id, attacker.id, tick);
  // A personal revenge is used first; the clan's is spent only when this
  // ruler has none of their own to take.
  const usesClanRevenge = clanRevengeAuthorized && !holdsRevenge(attacker, defender, tick);

  const err = validateAttack(attacker, defender, mode, {
    currentTick: tick,
    revengeWindowTicks: REVENGE_WINDOW_TICKS,
    clanRevengeAuthorized,
    vacationReattackCooldownTicks: VACATION_REATTACK_COOLDOWN_TICKS,
  });
  if (err) throw new EngineError("attack", err);

  // The truce dies with the blow, BEFORE it is weighed: the war has resumed,
  // the breaker's clan has thrown its grace away and the other side's starts
  // afresh, so this very blow lands at peacetime rates.
  if (gate.breaksTruce && aClan && dClan) {
    breakTheTruce(world, attacker, aClan, dClan, tick, `strikes ${defender.name}`);
  }
  const nowA = attacker.clanId ? world.clans[attacker.clanId] : undefined;
  const nowD = defender.clanId ? world.clans[defender.clanId] : undefined;
  //   clanWar  — are we formally at war? decides whether the kill counts for the war
  //   warHot   — has the defender's Beacon grace run out? decides how HARD the
  //              blow lands (double damage, 100% loot). See warIsHot.
  const warHot = warIsHot(nowA, nowD, tick);

  const battleId = cmdUuid();
  const opts = { rng: Math.random, warBonus: warHot, battleId, tick };
  const outcome =
    mode === "bombard"
      ? resolveBombard(attacker, defender, opts)
      : resolveBattle(attacker, defender, mode, opts);

  const a = outcome.attacker;
  const d = outcome.defender;

  // The attack itself: its action turns; attacking drops your own newcomer
  // shield. (You can't attack while onVacation, so there's no flag to lift.)
  a.turnsAvailable -= ACTION_TURNS.ATTACK_COST;
  a.shieldUntilTick = Math.min(a.shieldUntilTick, tick);

  // Revenge bookkeeping (combat.md): every attack opens the victim's window;
  // attacking someone anew re-arms their right to revenge you.
  // Public, like the War Ledger it summarises: when this realm was last struck.
  d.lastAttackedAtTick = tick;
  d.recentAttackers = [
    ...d.recentAttackers.filter((r) => tick - r.tick <= REVENGE_WINDOW_TICKS),
    { playerId: a.id, tick },
  ];
  d.revengeUsed = d.revengeUsed.filter((id) => id !== a.id);
  if (mode === "revenge") a.revengeUsed = [...a.revengeUsed, d.id];

  // One of the clan's revenges is spent by whoever delivers it.
  if (usesClanRevenge && nowA && dClan) spendClanRevenge(nowA, dClan.id);

  // The breaker's marks were written on the object the gate was handed; the
  // battle returned a copy made before them.
  a.trustPoints = attacker.trustPoints;
  world.players[a.id] = a;
  world.players[d.id] = d;
  pushBattle(world, outcome.report);

  // Tally this clash into the age's living War Records (Richest/Bloodiest
  // attacks, Feuds, Wars) — sealed into the history books when the age ends.
  const records = world.eraRecords ?? (world.eraRecords = newEraRecords());
  recordBattle(records, outcome.report, {
    attackerId: a.id,
    attackerClanName: aClan?.name,
    defenderId: d.id,
    defenderClanName: dClan?.name,
  });
  // No notices filed: both sides read theirs off the battle (readInbox).

  // A battle is world news only when it is a major one: NEWS_BATTLE_DEAD or
  // more regulars dead, the two sides together (hired mercenaries are not
  // counted). Everyday raiding stays between the two who fought it.
  const dead = outcome.report.regularsKilled.attacker + outcome.report.regularsKilled.defender;
  if (dead >= NEWS_BATTLE_DEAD) {
    const won = outcome.report.victor === "attacker";
    const what = mode === "siege" ? (won ? "storms the castle of" : "is thrown back from the walls of") : mode === "revenge" ? "takes revenge on" : won ? "routs" : "is beaten off by";
    pushChronicle(world, "danger", `⚔ ${a.name} ${what} ${d.name} — ${dead.toLocaleString("en-US")} regulars fall.`, battleId);
  }

  // Clan war ledger: regular kills decide wars.
  if (clanWar && nowA && nowD && mode !== "bombard") {
    // Only the attacker's kills are scored: a defender's are on nobody's tally.
    const r = recordWarKills(nowA, nowD, regularKills(outcome.report.defenderLosses), tick);
    world.clans[nowA.id] = r.ours;
    world.clans[nowD.id] = r.theirs;
    if (r.won) settleVictory(world, r.ours, r.theirs, r.won, tick);
  }

  return { ok: true, battleId, message: `Battle resolved: ${outcome.report.victor}` };
}

/**
 * Depart on, or return from, Vacation (spec/combat.md). This is the *standing*
 * withdrawal from the age — not a battlefield yield, which the engine decides
 * for you mid-fight (see `resolveBattle`). Vacation makes you untouchable by
 * everything — attacks, revenge, rangers and spies alike (the covert half is
 * enforced in the `covert` case above) — halves tax, cuts production by four
 * fifths and research by seven tenths, and spends an era-limited budget of
 * days. You can't depart while
 * a revenge hangs over you — it queues instead, taking effect once every such
 * window closes. Returning starts a re-attack cooldown so vacation can't be used
 * as a siege-dodge, and — for an absence of at least six hours — buys an hour of
 * shield so coming home is not itself a punishment.
 */
function doVacation(world: World, player: Player, away: boolean): CommandResult {
  const tick = world.meta.tickNumber;
  const p = player;

  if (!away) {
    const wasAway = p.onVacation;
    if (!wasAway) {
      p.vacationQueued = false;
      world.players[p.id] = p;
      return { ok: true, message: "Departure called off." };
    }
    const { shieldedUntilTick } = returnFromVacation(p, tick);
    world.players[p.id] = p;
    return {
      ok: true,
      message: shieldedUntilTick
        ? `You are back in the world under a ${VACATION_RETURN_SHIELD_TICKS / TICKS_PER_HOUR}-hour shield — bank your gold and muster while it holds. No fresh attacks of your own for ${VACATION_REATTACK_COOLDOWN_TICKS / TICKS_PER_HOUR} hours (revenge excepted).`
        : `You are back in the world — and you were away under ${VACATION_RETURN_SHIELD_MIN_TICKS / TICKS_PER_HOUR} hours, so there is NO shield. You are a target from this moment. No fresh attacks of your own for ${VACATION_REATTACK_COOLDOWN_TICKS / TICKS_PER_HOUR} hours (revenge excepted).`,
    };
  }

  if (p.onVacation) return { ok: true, message: "You are already away." };
  if ((p.vacationTicksUsed ?? 0) >= VACATION_TICKS_PER_ERA) {
    throw new EngineError(
      "vacation",
      `You have spent your ${VACATION_DAYS_PER_ERA} days of vacation for this age — there is no hiding now.`,
    );
  }
  if (heldByReparations(world, p.id, tick)) {
    p.vacationQueued = true;
    world.players[p.id] = p;
    return {
      ok: true,
      message:
        "You are paying war reparations and cannot leave the world until they are paid. Your vacation is queued, and you depart when the last of them ends.",
    };
  }
  if (revengePendingOn(world, p.id, tick)) {
    p.vacationQueued = true;
    world.players[p.id] = p;
    return {
      ok: true,
      message:
        "A revenge still hangs over you — your vacation is queued. You depart once every revenge window against you has closed.",
    };
  }
  departOnVacation(p, tick);
  world.players[p.id] = p;
  return {
    ok: true,
    message:
      `You have gone on vacation — nothing reaches you now: no attack, no revenge, no ranger, no spy. ${Math.round(VACATION_TAX_FACTOR * 100)}% of your tax, ${Math.round(VACATION_PRODUCTION_FACTOR * 100)}% of your production, ${Math.round(VACATION_RESEARCH_FACTOR * 100)}% of your research. Settlers keep arriving as long as you have beds for them.`,
  };
}
