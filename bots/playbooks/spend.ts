// SPEND IT DOWN — playbook 81.
//
// Every bot raids now, so every bot is raided. A raid takes goods and a castle
// attack takes gold, and both take only what lies OUTSIDE the stores. A bot
// earns far faster than its other playbooks spend, so left alone it sits on
// millions that belong to whoever comes first. This playbook empties the pile,
// in this order of preference:
//
//   a. bank and vault what fits;
//   b. raise the store or the Counting House that is overflowing, when the
//      level shelters enough for its price;
//   c. turn gold and goods into things nobody can carry off and the bot needs:
//      soldiers for the wall, bunks and beds, producer levels, the war-works,
//      the Collegium, the siege train, the parapet, sellswords, the wall;
//   d. send the surplus to the Bazaar, or into Clan Storage within the daily cap;
//   e. for a large overflow, sell to the fence what the Counting House can
//      then shelter as gold.
//
// It stops when what lies outside each store is small, or when nothing more
// can usefully be bought. It never touches what the bot is deliberately
// saving (`savingFor`, the war chest) and never sells the granary's keep.

import { BLACK_MARKET, HOUSING_PER_HEARTHSTEAD, STORAGE_BUILDING } from "../../lib/constants";
import type { BuildingId } from "../../lib/constants";
import { buildingCost, level, shelterCapacity, type Player, type Resource } from "../../lib/engine";
import type { Ctx, Playbook } from "../types";
import { DAY, freeBeds, gold, goldReserve, inClan, inPeace, me, RESOURCES, revengesAgainst, settlersPerDay, shielded, stock, tick } from "../view";
import { army, armyShort, canBuy, canTrain, fillScreen, muster, nextTierUp, raiseWithin, reserved, type Purse } from "./army";
import { deposit } from "./clanMember";
import { bankAllGold, nextCost, roomToRaise } from "./common";
import { defence } from "./defence";
import { buyUpTo, EXPOSED_FLOOR, excess, exposed, fundTrainer, incomePerTurn, nextProducer, raiseStores, savingFor, wallWorthRaising, type Kind } from "./economy";
import { lootedSinceLogin, raiseMany, shelter } from "./housekeeping";
import { did, NO, play } from "./kit";
import { fenceSell, KINDS, market, surplus } from "./market";

// ── Thresholds. All placeholders for the owner to tune. ─────────────────────

// (What counts as "small" outside a store is EXPOSED_HOURS and EXPOSED_FLOOR, in economy.ts.)

/** An overflow this many days of income deep is large: the wall is raised unmanned and the fence is used. */
export const LARGE_OVERFLOW_DAYS = 0.5;
/** Days of settlers the bot builds Hearthsteads ahead of. */
export const BEDS_AHEAD_DAYS = 2;
/** Levels of one kind (producers, war-works, the Collegium) bought in one run. */
export const LEVELS_PER_RUN = 3;
/** Commands one run may issue, so the rest of the login still has a budget. */
export const SPEND_COMMANDS = 45;
/** Share of the gold lying outside the vault that may buy the goods the next producer level lacks. */
export const GOLD_FOR_GOODS_SHARE = 0.5;
/** How much the rules want this with a little exposed. */
export const WANT_SOME = 45;
/** Added as what is exposed grows to match all that the stores shelter. */
export const WANT_SPAN = 30;
/** How much the rules want this when a revenge is open against the bot or it was looted since its last login. */
export const WANT_THREATENED = 88;
/** After a run that could do nothing, the bot does not try again for this many turns. */
export const STUCK_TURNS = DAY / 4;

/** Where the tick of the last run that found nothing to do is kept. */
const STUCK_KEY = "spendStuckAt";

const GOODS = ["wood", "stone", "ore"] as const;
const LINES = ["gold", ...GOODS] as const;
type Bill = Partial<Purse>;

const storeOf = (kind: Kind): BuildingId => (kind === "gold" ? "counting_house" : STORAGE_BUILDING[kind]);
const looseOf = (p: Player, kind: Kind): number => (kind === "gold" ? p.gold : p.resources[kind]);

/** The excess is a large one: more than LARGE_OVERFLOW_DAYS of income. */
function large(p: Player, kind: Kind): boolean {
  return excess(p, kind) > Math.max(EXPOSED_FLOOR, incomePerTurn(p, kind) * DAY * LARGE_OVERFLOW_DAYS);
}

/** Everything is small enough: nothing left to spend down. */
export const settled = (p: Player): boolean => KINDS.every((k) => excess(p, k) === 0);

/** Would paying this bill draw on a pile that is too large? A purchase that only eats sheltered stock helps nobody. */
const helps = (p: Player, bill: Bill): boolean => LINES.some((k) => (bill[k] ?? 0) > 0 && excess(p, k) > 0);

const stuck = (ctx: Ctx): boolean => {
  const at = ctx.db.get<number | null>(ctx.bot.botId, STUCK_KEY, null);
  const ago = at === null ? -1 : tick(ctx.b) - at;
  return ago >= 0 && ago < STUCK_TURNS;
};

/** Run another playbook's own routine, by number: its budget and its rules still apply. */
const runOf = (list: Playbook[], id: number, ctx: Ctx) => list.find((x) => x.id === id)!.run(ctx);

export const spend: Playbook[] = [
  play(81, {
    want: (ctx) => {
      if (ctx.b.meta.winner) return 0;
      const p = me(ctx.b);
      if (settled(p)) return 0;
      const threatened = revengesAgainst(ctx.b) > 0 || lootedSinceLogin(ctx);
      // It tried a few hours ago and there was nothing to buy: let the others have the login.
      if (stuck(ctx) && !threatened) return 0;
      if (threatened) return WANT_THREATENED;
      const out = KINDS.reduce((sum, k) => sum + exposed(p, k), 0);
      const held = KINDS.reduce((sum, k) => sum + shelterCapacity(p, storeOf(k)), 0);
      return Math.round(WANT_SOME + WANT_SPAN * Math.min(1, out / Math.max(1, held)));
    },
    run: async (ctx) => {
      if (ctx.b.meta.winner) return NO;
      const notes: string[] = [];
      const first = ctx.act.count;
      const spent = () => ctx.act.spent || ctx.act.count - first >= SPEND_COMMANDS;
      const done = () => spent() || settled(me(ctx.b));
      const note = (line: string | null | undefined | false) => {
        if (line) notes.push(line);
      };
      // What the bot is saving on purpose. Taken once: nothing below spends into it.
      const keep = reserved(ctx);
      const affordable = (bill: Bill) => canBuy(ctx, keep, bill) >= 1 && helps(me(ctx.b), bill);
      const raiseUpTo = async (id: BuildingId | null, times: number): Promise<number> => {
        let n = 0;
        while (id && n < times && !spent() && affordable(nextCost(ctx, id)) && (await raiseWithin(ctx, keep, id))) n++;
        return n;
      };

      // a. What fits goes in.
      note(await shelter(ctx));

      // b. The store that overflows, when a level shelters enough for its price.
      if (!done()) {
        const raised = await raiseStores(ctx, LEVELS_PER_RUN);
        if (raised.length) {
          notes.push(`raised ${raised.join(", ")}`);
          await shelter(ctx);
        }
      }

      // c. Things nobody can carry off, most needed first.
      // The first Drill Yard: without it nothing below can be trained.
      if (!done() && savingFor(ctx)) note(await fundTrainer(ctx));

      // Soldiers, with their bunks: the garrison's share, then the wall's.
      if (!done() && canTrain(me(ctx.b))) {
        const n = Math.min(armyShort(me(ctx.b)), me(ctx.b).idlePeasants);
        const trained = n > 0 ? await muster(ctx, keep, n) : [];
        if (trained.length) notes.push(`trained ${trained.join(", ")}`);
      }

      // Beds ahead of the settlers: a peasant with no bed is turned away.
      if (!done()) {
        const cottage = buildingCost("hearthstead", level(me(ctx.b), "hearthstead") + 1);
        const short = Math.ceil((settlersPerDay(ctx.b) * BEDS_AHEAD_DAYS - freeBeds(ctx.b)) / HOUSING_PER_HEARTHSTEAD);
        const n = Math.min(short, canBuy(ctx, keep, cottage));
        if (n > 0 && helps(me(ctx.b), cottage)) {
          const built = await raiseMany(ctx, "hearthstead", n);
          if (built) notes.push(`${built} Hearthsteads ahead of the settlers`);
        }
      }

      // Producer levels: each lifts every worker and draws a settler a day.
      if (!done() && !savingFor(ctx)) {
        let raised = 0;
        for (let i = 0; i < LEVELS_PER_RUN && !done(); i++) {
          const id = nextProducer(ctx);
          if (!id) break;
          if (!affordable(nextCost(ctx, id)) && !(await buyTheLack(ctx, keep, id))) break;
          if (!(await raiseWithin(ctx, keep, id))) break;
          raised++;
        }
        if (raised) notes.push(`${raised} producer levels`);
      }

      // Trainers, the Forge and the Armoury.
      if (!done()) {
        let raised = 0;
        for (let i = 0; i < LEVELS_PER_RUN && !done(); i++) {
          const id = nextTierUp(ctx, keep);
          if (!id || (await raiseUpTo(id, 1)) === 0) break;
          raised++;
        }
        if (raised) notes.push(`${raised} war-work levels`);
      }

      // The Collegium: each level makes every scholar worth more.
      if (!done() && roomToRaise(ctx, "collegium") > 0) {
        const raised = await raiseUpTo("collegium", LEVELS_PER_RUN);
        if (raised) notes.push(`Collegium to ${level(me(ctx.b), "collegium")}`);
      }

      // The siege train and the parapet, each by its own playbook's rules.
      if (!done()) note((await runOf(army, 23, ctx)).note);
      if (!done() && !inPeace(ctx.b) && !shielded(ctx.b)) {
        note((await runOf(defence, 26, ctx)).note);
        // Sellswords cost gold alone, and stand in front of the regulars.
        if (!done() && excess(me(ctx.b), "gold") > 0) {
          const hired = await fillScreen(ctx, 1);
          if (hired.length) notes.push(`hired ${hired.join(", ")}`);
        }
      }

      // The wall: a level that draws settlers, or any level when the overflow is large.
      if (!done() && roomToRaise(ctx, "walls") > 0) {
        const p = me(ctx.b);
        const bigPile = LINES.some((k) => (nextCost(ctx, "walls")[k] ?? 0) > 0 && large(p, k));
        if ((wallWorthRaising(ctx) || bigPile) && (await raiseUpTo("walls", 1))) notes.push(`walls to ${level(me(ctx.b), "walls")}`);
      }

      // b again: the purchases may have made a store level affordable or worth it.
      if (!done()) {
        await shelter(ctx);
        const raised = await raiseStores(ctx, LEVELS_PER_RUN);
        if (raised.length) {
          notes.push(`raised ${raised.join(", ")}`);
          await shelter(ctx);
        }
      }

      // d. The Bazaar, by the sell-surplus playbook's own rules; then Clan Storage, within today's cap.
      if (!done() && RESOURCES.some((r) => excess(me(ctx.b), r) > 0)) note((await runOf(market, 50, ctx)).note);
      if (!done() && inClan(ctx.b)) {
        const put: string[] = [];
        for (const k of KINDS) {
          if (spent()) break;
          const over = excess(me(ctx.b), k);
          // Clan Storage takes loose goods only; nothing sheltered is drawn out for it.
          const n = over > 0 ? await deposit(ctx, k, Math.min(over, looseOf(me(ctx.b), k)), false) : 0;
          if (n > 0) put.push(`${n} ${k}`);
        }
        if (put.length) notes.push(`deposited ${put.join(", ")} in Clan Storage`);
      }

      // e. The fence, for a large overflow only, and only for gold the Counting House can then shelter.
      if (!done()) {
        const fenced: string[] = [];
        for (const r of RESOURCES) {
          if (spent()) break;
          const p = me(ctx.b);
          if (!large(p, r)) continue;
          const vaultRoom = Math.max(0, shelterCapacity(p, "counting_house") - p.bankedGold - p.gold);
          const n = Math.floor(Math.min(excess(p, r), p.resources[r], surplus(ctx, r), vaultRoom / BLACK_MARKET.SELL_PRICE));
          if (n > 0 && (await fenceSell(ctx, r, n)) > 0) fenced.push(`${n} ${r}`);
        }
        if (fenced.length) {
          await bankAllGold(ctx);
          notes.push(`fenced ${fenced.join(", ")}`);
        }
      }

      note(await shelter(ctx));
      if (!notes.length) {
        ctx.db.set(ctx.bot.botId, STUCK_KEY, tick(ctx.b));
        return NO;
      }
      const left = KINDS.filter((k) => excess(me(ctx.b), k) > 0);
      return did(`${notes.join("; ")}${left.length ? ` (still outside the stores: ${left.join(", ")})` : ""}`);
    },
  }),
];

/**
 * Buy, with gold that lies outside the vault, the wood, stone and ore the
 * next level of a building lacks. A bot that is rich in gold and short of
 * goods otherwise sits on the gold until someone storms the castle for it.
 * At most GOLD_FOR_GOODS_SHARE of the loose gold above the allowance, and
 * only when that covers the whole lack, so the level can be bought at once.
 */
async function buyTheLack(ctx: Ctx, keep: Purse, id: BuildingId): Promise<boolean> {
  const cost = nextCost(ctx, id);
  const lack = GOODS.map((r) => ({ r, n: Math.ceil((cost[r] ?? 0) + keep[r] - stock(ctx.b, r)) })).filter((x) => x.n > 0);
  if (!lack.length) return false;
  const bill = lack.reduce((sum, x) => sum + x.n, 0) * BLACK_MARKET.BUY_PRICE;
  const loose = excess(me(ctx.b), "gold") * GOLD_FOR_GOODS_SHARE;
  if (bill > loose || gold(ctx.b) - bill - (cost.gold ?? 0) < keep.gold + goldReserve(ctx.b)) return false;
  for (const x of lack) if (!(await buyUpTo(ctx, x.r as Resource, stock(ctx.b, x.r) + x.n))) return false;
  return true;
}
