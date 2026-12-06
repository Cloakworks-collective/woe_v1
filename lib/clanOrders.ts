// Clan orders and requests, put into words and into form fields
// (spec/ai_bots.md, "Clan orders"). Pure: no world, no server, no engine code,
// so the order form (a client component) and the tests can both use it.

import { CLAN_ORDERS, TICKS_PER_HOUR, TURNS_PER_DAY } from "./constants/balance";
import type { ClanAsk, ClanAskKind, ClanOrder, ClanOrderKind } from "./engine/types";
import { onRulesChange } from "./constants/rules";

export const ORDER_KINDS: readonly ClanOrderKind[] = ["deposit", "build", "scout", "strike", "support", "posture", "note"];
export const ASK_KINDS: readonly ClanAskKind[] = ["goods", "scout", "support", "note"];

export const ORDER_KIND_LABEL: Record<ClanOrderKind, string> = {
  deposit: "Deposit",
  build: "Build",
  scout: "Scout",
  strike: "Strike",
  support: "Support",
  posture: "Posture",
  note: "Note",
};

export const ASK_KIND_LABEL: Record<ClanAskKind, string> = {
  goods: "Goods",
  scout: "Scouting",
  support: "Support",
  note: "Note",
};

/** What a member may be told to put into Clan Storage, or may ask for. */
export const ORDER_RESOURCES = ["gold", "food", "wood", "stone", "ore"] as const;

export const WORK_LABEL: Record<string, string> = {
  storage: "Clan Storage",
  hall: "Clan Hall",
  wonder: "Clan Wonder",
  beacon: "Clan Beacon",
};

/** The stances a posture order may set. The value is what is stored in `what`. */
export const POSTURES: readonly { value: string; label: string }[] = [
  { value: "stand_down", label: "Stand down" },
  { value: "shelter", label: "Shelter" },
  { value: "press", label: "Press the attack" },
];

/** The fields each kind of order needs, beyond the optional line of text. */
export type OrderField = "what" | "amount" | "target" | "when";

const ORDER_FIELDS: Record<ClanOrderKind, readonly OrderField[]> = {
  deposit: ["what", "amount"],
  build: ["what"],
  scout: ["target"],
  strike: ["target", "when"],
  support: ["target", "when"],
  posture: ["what"],
  note: [],
};

const ASK_FIELDS: Record<ClanAskKind, readonly OrderField[]> = {
  goods: ["what", "amount"],
  scout: ["target"],
  support: ["target"],
  note: [],
};

export const orderFields = (kind: ClanOrderKind): readonly OrderField[] => ORDER_FIELDS[kind] ?? [];
export const askFields = (kind: ClanAskKind): readonly OrderField[] => ASK_FIELDS[kind] ?? [];

/** The longest an order may stand, and so the furthest ahead one may be timed. */
export let ORDER_MAX_HOURS = (CLAN_ORDERS.ORDER_MAX_DAYS * TURNS_PER_DAY) / TICKS_PER_HOUR;
onRulesChange(() => {
  ORDER_MAX_HOURS = (CLAN_ORDERS.ORDER_MAX_DAYS * TURNS_PER_DAY) / TICKS_PER_HOUR;
});

/** Blank, nonsense and anything not above zero all mean "no hour given". */
function hoursGiven(hours: unknown): number {
  const h = typeof hours === "string" && hours.trim() === "" ? 0 : Number(hours);
  return Number.isFinite(h) && h > 0 ? Math.min(ORDER_MAX_HOURS, h) : 0;
}

/**
 * "In 3 hours" as the tick to act on. Returns 0 when no usable hour was given,
 * which the server reads as "no set time".
 */
export function hoursToTick(nowTick: number, hours: unknown): number {
  const h = hoursGiven(hours);
  if (!h) return 0;
  return nowTick + Math.max(1, Math.round(h * TICKS_PER_HOUR));
}

/**
 * How long a timed order must stand so that it is still standing at its hour:
 * an order lasts one day unless told otherwise, and one timed for the day after
 * would lapse first. Returns 0 when the default already covers it.
 */
export function standTicksFor(hours: unknown): number {
  const h = hoursGiven(hours);
  if (!h) return 0;
  const needed = Math.round(h * TICKS_PER_HOUR) + TICKS_PER_HOUR;
  return needed > TURNS_PER_DAY ? Math.min(CLAN_ORDERS.ORDER_MAX_DAYS * TURNS_PER_DAY, needed) : 0;
}

/** "in 20m" · "in 5h" · "in 2d" · "now" — how far ahead a tick lies. */
export function ticksUntil(tick: number, nowTick: number): string {
  const mins = (tick - nowTick) * (60 / TICKS_PER_HOUR);
  if (mins <= 0) return "now";
  if (mins < 60) return `in ${Math.round(mins)}m`;
  const h = Math.floor(mins / 60);
  if (h < 48) return `in ${h}h`;
  return `in ${Math.floor(h / 24)}d`;
}

/** When an order or request lapses: "in 5h", or "expired". */
export function expiryLabel(expiresAtTick: number, nowTick: number): string {
  return expiresAtTick <= nowTick ? "expired" : ticksUntil(expiresAtTick, nowTick);
}

type Named = (id: string) => string;
const n = (v: number): string => Math.floor(v).toLocaleString("en-US");

function timed(atTick: number | undefined, nowTick: number): string {
  if (!atTick) return "";
  return atTick <= nowTick ? ", time passed" : `, ${ticksUntil(atTick, nowTick)}`;
}

/** An order in a few plain words: "Deposit 500 gold", "Strike Varn, in 3h". */
export function orderText(o: ClanOrder, nameOf: Named, nowTick: number): string {
  const target = o.targetId ? nameOf(o.targetId) : "a target to be named";
  switch (o.kind) {
    case "deposit":
      return `Deposit ${o.amount ? `${n(o.amount)} ` : ""}${o.what ?? "goods"} into Clan Storage`;
    case "build":
      return `Take a build turn on ${o.what ? `the ${WORK_LABEL[o.what] ?? o.what}` : "the clan works"}`;
    case "scout":
      return `Scout ${target}`;
    case "strike":
      return `Strike ${target}${timed(o.atTick, nowTick)}`;
    case "support":
      return `Support the strike on ${target}${timed(o.atTick, nowTick)}`;
    case "posture":
      return `Posture: ${(POSTURES.find((p) => p.value === o.what)?.label ?? o.what ?? "not set").toLowerCase()}`;
    case "note":
      return "Note";
    default:
      return o.kind;
  }
}

/** A request in a few plain words: "Asks for 2,000 food", "Asks for a scout of Varn". */
export function askText(a: ClanAsk, nameOf: Named): string {
  const target = a.targetId ? nameOf(a.targetId) : "a target to be named";
  switch (a.kind) {
    case "goods":
      return `Asks for ${a.amount ? `${n(a.amount)} ` : ""}${a.what ?? "goods"}`;
    case "scout":
      return `Asks for a scout of ${target}`;
    case "support":
      return `Asks for support against ${target}`;
    case "note":
      return "Note";
    default:
      return a.kind;
  }
}

/** Who has answered an order, in words: "Varn accepted · Oda done". */
export function answersText(o: ClanOrder, nameOf: Named): string {
  const got = Object.entries(o.answers ?? {});
  if (got.length === 0) return "No answer yet";
  return got.map(([id, a]) => `${nameOf(id)} ${a}`).join(" · ");
}

/** Whether this order concerns the viewer: to them, to everyone, or given by
 *  them. Leadership sees every order. The same rule the bots' briefing uses. */
export function orderConcerns(o: ClanOrder, viewerId: string, leadership: boolean): boolean {
  return leadership || o.toId === "all" || o.toId === viewerId || o.byId === viewerId;
}

/** Whether the viewer is one of those an order is addressed to, and so may
 *  answer it. The one who gave an order to everyone does not answer their own. */
export function mayAnswerOrder(o: ClanOrder, viewerId: string, nowTick: number): boolean {
  if (o.expiresAtTick <= nowTick) return false;
  if (o.toId === viewerId) return true;
  return o.toId === "all" && o.byId !== viewerId;
}

/**
 * The orders to show one member: standing ones first (newest first, as
 * stored), then those that lapsed within the last day, so an order that has
 * just run out is seen to have run out and does not simply vanish.
 */
export function ordersToShow(orders: ClanOrder[] | undefined, viewerId: string, leadership: boolean, nowTick: number): ClanOrder[] {
  const mine = (orders ?? []).filter((o) => orderConcerns(o, viewerId, leadership));
  const standing = mine.filter((o) => o.expiresAtTick > nowTick);
  const lapsed = mine.filter((o) => o.expiresAtTick <= nowTick && nowTick - o.expiresAtTick <= TURNS_PER_DAY);
  return [...standing, ...lapsed];
}

/** The requests still before the clan: neither closed nor lapsed. */
export function openAsks(asks: ClanAsk[] | undefined, nowTick: number): ClanAsk[] {
  return (asks ?? []).filter((a) => !a.closed && a.expiresAtTick > nowTick);
}
