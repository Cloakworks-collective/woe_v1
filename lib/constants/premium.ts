// Premium — the Royal Charter (spec/premium.md). Gameplay caps live in
// balance.ts; the MONETIZATION values (prices, product copy) stay here — they
// are business decisions, not game balance.

/** One age: the Charter for the age that is open now. USD cents. */
export const CHARTER_PRICE_CENTS = 1499;
/** Lifetime: the Charter in every age, this one and every one after. USD cents. */
export const LIFETIME_PRICE_CENTS = 6900;

export const CHARTER_PRODUCT_NAME = "War of Empires — The Royal Charter (one age)";
export const CHARTER_PRODUCT_DESC =
  "The Steward for one age: build & research queues, standing orders, and auto-banking.";
export const LIFETIME_PRODUCT_NAME = "War of Empires — The Royal Charter (lifetime)";
export const LIFETIME_PRODUCT_DESC =
  "The Steward in every age, for the life of the game: build & research queues, standing orders, and auto-banking.";

export { STEWARD_QUEUE_CAP, WORK_QUEUE_CAP } from "./balance";
