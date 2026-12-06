// The Royal Charter on the account (spec/premium.md): what an account holds,
// recording a Stripe session once, refunds and revokes. Runs on the file store.

import fs from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { entitlementOf, holdsCharter, purchasesOf, recordPurchase, refundPayment, revokePurchase, type Purchase } from "./purchases";

const tmp = `/tmp/woe-purchases-test-${process.pid}`;

beforeEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
  vi.spyOn(process, "cwd").mockReturnValue(tmp);
});
afterEach(() => vi.restoreAllMocks());

const buy = (over: Partial<Parameters<typeof recordPurchase>[0]> = {}) =>
  recordPurchase({ accountId: "acc", kind: "age", ageId: "age-1", amountCents: 1499, source: "stripe", ...over });

describe("what an account holds", () => {
  const p = (over: Partial<Purchase>): Purchase =>
    ({ id: "x", accountId: "a", kind: "age", ageId: "age-1", amountCents: 0, currency: "usd", source: "stripe", status: "paid", stripeSession: null, stripePayment: null, note: null, createdAt: "", updatedAt: "", ...over }) as Purchase;

  it("one age covers that age only", () => {
    const e = entitlementOf([p({})]);
    expect(holdsCharter(e, "age-1")).toBe(true);
    expect(holdsCharter(e, "age-2")).toBe(false);
  });

  it("lifetime covers every age, including ones not yet opened", () => {
    const e = entitlementOf([p({ kind: "lifetime", ageId: null })]);
    expect(holdsCharter(e, "age-1")).toBe(true);
    expect(holdsCharter(e, "age-99")).toBe(true);
  });

  it("a refunded or revoked purchase holds nothing", () => {
    expect(holdsCharter(entitlementOf([p({ status: "refunded" })]), "age-1")).toBe(false);
    expect(holdsCharter(entitlementOf([p({ kind: "lifetime", ageId: null, status: "revoked" })]), "age-1")).toBe(false);
  });

  it("nobody holds the Charter between ages, except lifetime", () => {
    expect(holdsCharter(entitlementOf([p({})]), undefined)).toBe(false);
    expect(holdsCharter(entitlementOf([p({ kind: "lifetime", ageId: null })]), undefined)).toBe(true);
  });
});

describe("recording", () => {
  it("records a Stripe session once, however many times it lands", async () => {
    const a = await buy({ stripeSession: "cs_1", stripePayment: "pi_1" });
    const b = await buy({ stripeSession: "cs_1", stripePayment: "pi_1" });
    expect(b.id).toBe(a.id);
    expect(await purchasesOf("acc")).toHaveLength(1);
  });

  it("an age purchase must name its age; lifetime names none", async () => {
    await expect(buy({ ageId: null })).rejects.toThrow(/names its age/);
    const life = await buy({ kind: "lifetime", ageId: "ignored", amountCents: 6900 });
    expect(life.ageId).toBeNull();
  });

  it("a refund withdraws the purchase paid with that payment", async () => {
    await buy({ stripeSession: "cs_2", stripePayment: "pi_2" });
    const hit = await refundPayment("pi_2");
    expect(hit.map((p) => p.status)).toEqual(["refunded"]);
    expect(holdsCharter(entitlementOf(await purchasesOf("acc")), "age-1")).toBe(false);
  });

  it("the admin's grant is a purchase at $0, and can be revoked", async () => {
    const g = await buy({ source: "admin", amountCents: 0, note: "tester" });
    expect(holdsCharter(entitlementOf(await purchasesOf("acc")), "age-1")).toBe(true);
    await revokePurchase(g.id);
    expect(holdsCharter(entitlementOf(await purchasesOf("acc")), "age-1")).toBe(false);
  });

  it("purchases are listed newest first, one account's only", async () => {
    await buy({ stripeSession: "cs_a" });
    await new Promise((r) => setTimeout(r, 5));
    await buy({ stripeSession: "cs_b", kind: "lifetime", ageId: null });
    await buy({ accountId: "someone else", stripeSession: "cs_c" });
    expect((await purchasesOf("acc")).map((p) => p.stripeSession)).toEqual(["cs_b", "cs_a"]);
  });
});
