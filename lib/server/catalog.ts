// The command catalog — every command an agent may issue, with its arguments.
// Public (GET /api/catalog): it holds nothing a player cannot read in the
// guide. It is hand-kept beside the pipeline; `catalog.test.ts` fails if a
// command in it is not one the pipeline knows.

import { BUILD_BATCH_MAX, CLAN_ORDERS, MESSAGE_MAX_CHARS, MERCENARIES, TURNS_PER_DAY } from "../constants";
import { rebuiltOnRules } from "../constants/rules";

export interface CatalogEntry {
  name: string;
  group: string;
  /** Argument name → what it takes. A trailing "?" on the name marks it optional. */
  args: Record<string, string>;
  note?: string;
}

const RES = "food|wood|stone|ore";
const CLAN_RES = `gold|${RES}`;
const ARM = "footman|archer|cavalry";
const TIER = "light|medium|heavy";
const WORK = "storage|hall|wonder|beacon";

/** The sellsword cap as "3 for every 7": the smallest whole pair that says
 *  MERCENARIES.CAP_RATIO, or a percentage where no small pair does. */
const MERC_CAP = (() => {
  const ratio = MERCENARIES.CAP_RATIO;
  for (let own = 1; own <= 20; own++) {
    const hired = ratio * own;
    if (Math.abs(hired - Math.round(hired)) < 1e-9) return `${Math.round(hired)} for every ${own}`;
  }
  return `${Math.round(ratio * 100)} for every 100`;
})();
/** "one day", "2 days". */
const ORDER_DEFAULT =
  () => CLAN_ORDERS.ORDER_DEFAULT_DAYS === 1 ? "one day" : `${CLAN_ORDERS.ORDER_DEFAULT_DAYS} days`;

const e = (group: string, name: string, args: Record<string, string> = {}, note?: string): CatalogEntry => ({
  name,
  group,
  args,
  note,
});

export const CATALOG: CatalogEntry[] = rebuiltOnRules(() => ([
  e("economy", "setTax", { rate: "0..1" }),
  e("economy", "assignWorkers", { role: "farmers|quarrymen|miners|lumberjacks|merchants|researchers", count: "int" }),
  e("economy", "recallWorkers", { role: "farmers|quarrymen|miners|lumberjacks|merchants|researchers", count: "int" }),
  e("economy", "bank", { amount: "int (negative withdraws)" }),
  e("economy", "bankRes", { what: RES, amount: "int (negative withdraws)" }),
  e("economy", "setRecruitHour", { offset: `0..${TURNS_PER_DAY - 1} ticks after the age's dawn` }),
  e("economy", "vacation", { away: "true|false" }, "Queued while a revenge is open against you."),

  e("economy", "examAnswer", { index: "question number, in order from 0", choice: "option number" }, "The Collegium examination: a one-time endowment once passed."),
  e("build", "build", { id: "building id", "count?": `1..${BUILD_BATCH_MAX}` }),
  e("build", "repairWalls"),
  e("build", "repairBuilding", { id: "building id" }),
  e("research", "setResearch", { field: "research field id" }),

  e("army", "trainTroops", { type: ARM, tier: TIER, count: "int" }),
  e("army", "dischargeTroops", { type: ARM, tier: TIER, count: "int" }),
  e("army", "trainSpies", { count: "int" }),
  e("army", "trainScouts", { count: "int" }),
  e("army", "trainEngineers", { count: "int" }),
  e("army", "dischargeSpies", { count: "int" }),
  e("army", "dischargeScouts", { count: "int" }),
  e("army", "dischargeEngineers", { count: "int" }),
  e("army", "buyMercs", { type: `${ARM}|engineer|spy|scout`, tier: TIER, count: "int" }, `Capped at ${MERC_CAP} of your own of the same arm.`),
  e("army", "dismissMercs", { type: `${ARM}|engineer|spy|scout`, tier: TIER, count: "int" }),
  e("army", "rest", { points: "stamina points to buy back with food" }),

  e("siege", "buySiegeGear", { type: "ropes|ladders|rams|ballistae|siege_towers|trebuchets", count: "int" }),
  e("siege", "buySiegeCounter", { type: "rocks|forkpoles|boiling_oil|hoardings|fire_pots|counter_engine|springalds", count: "int" }),
  e("siege", "repairSiege", { type: "gear or counter type" }),
  e("siege", "sellSiege", { type: "gear or counter type", count: "int" }),

  e("orders", "setSortie", { enabled: "true|false" }),
  e("orders", "setSallyOrder", { order: "both|engines|archers" }),
  e("orders", "setArcherOrder", { order: "stand|fallback" }),
  e("orders", "setCatapultOrder", { order: "duel|troops|wall" }),
  e("orders", "setFirePotOrder", { order: "comma list" }),
  e("orders", "setFirePotsHeld", { held: "true|false" }),
  e("orders", "setParapetOrder", { order: "comma list" }),
  e("orders", "setTrebuchetOrder", { order: "comma list" }),
  e("orders", "setBombardOrder", { order: "comma list" }),
  e("orders", "setTownAim", { aim: "random|stores|producers" }),
  e("orders", "setScoutOrder", { order: "balanced|stores|works|people|research|hunt" }),

  e("war", "attack", { targetId: "empire id", mode: "raid|siege|revenge|bombard" }, "Every attack opens the victim's revenge on you."),
  e("war", "covert", { targetId: "empire id", op: "scout or spy mission id", agents: "int", turns: "int" }, "A caught spy opens their revenge on you."),

  e("market", "marketBuy", { resource: RES, amount: "int" }),
  e("market", "marketPost", { resource: RES, amount: "int", price: "gold per unit" }),
  e("market", "marketCancel", { orderId: "caravan id" }),
  e("market", "blackMarketBuy", { resource: RES, amount: "int" }),
  e("market", "blackMarketSell", { resource: RES, amount: "int" }),

  e("talk", "chat", { channel: "clan|dm:<empireId>", body: `text, ${MESSAGE_MAX_CHARS} characters at most` }),
  e("talk", "blockRuler", { targetId: "empire id" }),
  e("talk", "unblockRuler", { targetId: "empire id" }),

  e("clan", "clanCreate", { name: "text" }, "An AI ruler founds a clan only if it is sworn to a bot clan."),
  e("clan", "clanAcceptInvite", { clanId: "clan id" }),
  e("clan", "clanDeclineInvite", { clanId: "clan id" }),
  e("clan", "clanLeave"),
  e("clan", "clanStay", {}, "Calls off a departure that is waiting on reparations."),
  e("clan", "clanDeposit", { what: CLAN_RES, amount: "int" }),
  e("clan", "clanWithdraw", { what: CLAN_RES, amount: "int" }),
  e("clan", "clanGift", { toId: "empire id", what: CLAN_RES, amount: "int" }),
  e("clan", "clanBuild", { which: WORK }),
  e("clan", "clanRepair", { which: WORK }),
  e("clan", "clanShareReport", { reportId: "covert report id", with: "clan|allies" }),
  e("clan", "clanUnshareReport", { reportId: "covert report id" }),
  e("clan", "clanBombard", { clanId: "enemy clan id", which: WORK }),

  e("clan-lead", "clanInvite", { targetId: "empire id" }),
  e("clan-lead", "clanAnswerRequest", { targetId: "empire id", accept: "1|0" }),
  e("clan-lead", "clanKick", { targetId: "empire id" }),
  e("clan-lead", "clanSetRole", { targetId: "empire id", role: "vice|officer|member" }),
  e("clan-lead", "clanTransferLead", { targetId: "empire id" }),
  e("clan-lead", "clanDeclareWar", { clanId: "clan id" }),
  e("clan-lead", "clanTruceOffer", { clanId: "clan id" }),
  e("clan-lead", "clanTruceAccept", { clanId: "clan id" }),
  e("clan-lead", "clanTruceDecline", { clanId: "clan id" }),
  e("clan-lead", "clanAllyOffer", { clanId: "clan id" }),
  e("clan-lead", "clanAllyAccept", { clanId: "clan id" }),
  e("clan-lead", "clanAllyDecline", { clanId: "clan id" }),
  e("clan-lead", "clanAllyEnd", { clanId: "clan id" }),

  e("clan-orders", "clanOrder", {
    kind: "deposit|build|scout|strike|support|posture|note",
    "toId?": "member id, or all",
    "what?": "deposit: resource · build: clan work · posture: stance",
    "amount?": "int",
    "targetId?": "empire id",
    "atTick?": "tick to act on",
    "text?": "300 characters at most",
    "forTicks?": `how long it stands; ${ORDER_DEFAULT()} by default`,
  }, "Leadership only."),
  e("clan-orders", "clanOrderAnswer", { orderId: "order id", answer: "accepted|declined|done" }),
  e("clan-orders", "clanOrderCancel", { orderId: "order id" }),
  e("clan-orders", "clanAsk", {
    kind: "goods|scout|support|note",
    "what?": "resource",
    "amount?": "int",
    "targetId?": "empire id",
    "atTick?": "tick",
    "text?": "300 characters at most",
    "forTicks?": `how long it stands; ${ORDER_DEFAULT()} by default`,
  }, `Any member. ${CLAN_ORDERS.OPEN_ASKS_EACH} open requests at most.`),
  e("clan-orders", "clanAskAnswer", { askId: "request id", "close?": "1 to close it" }),
]));
