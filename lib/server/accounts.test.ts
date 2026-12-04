// One account for the whole system, and one empire per account per age.
//
// Runs against the FILE store (no Supabase env in the test process), which is
// the same code path a local dev machine takes.

import fs from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { playerIdForAccount } from "./auth";
import type { World } from "./store";

const tmp = `/tmp/woe-accounts-test-${process.pid}`;

beforeEach(() => {
  vi.resetModules();
  // The store caches the parsed file on globalThis; drop it between tests or
  // one test's accounts leak into the next.
  delete (globalThis as { __woeForum?: unknown }).__woeForum;
  fs.rmSync(tmp, { recursive: true, force: true });
  vi.spyOn(process, "cwd").mockReturnValue(tmp);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("an account", () => {
  it("takes the id it is given — a human's is their sign-in's id", async () => {
    const accounts = await import("./accounts");
    const a = await accounts.createAccount({ id: "11111111-1111-4111-8111-111111111111" });
    expect(a.id).toBe("11111111-1111-4111-8111-111111111111");
    expect(a.kind).toBe("human");
    // No real identity yet: a guest.
    expect(a.verifiedAt).toBeUndefined();
  });

  it("is created on first sight, and found — not duplicated — on the second", async () => {
    const accounts = await import("./accounts");
    const first = await accounts.ensureAccount("acc-1", false);
    const again = await accounts.ensureAccount("acc-1", false);
    expect(again.id).toBe(first.id);
    expect((await accounts.listAccounts()).length).toBe(1);
  });

  it("becomes verified once, and is never un-verified", async () => {
    const accounts = await import("./accounts");
    await accounts.ensureAccount("acc-1", false);
    const verified = await accounts.ensureAccount("acc-1", true);
    expect(verified.verifiedAt).toBeTruthy();
    // A later request whose session still reads as a guest (a stale tab) must
    // not take it back.
    const after = await accounts.ensureAccount("acc-1", false);
    expect(after.verifiedAt).toBe(verified.verifiedAt);
  });

  it("can be deleted outright", async () => {
    const accounts = await import("./accounts");
    await accounts.ensureAccount("acc-1", false);
    await accounts.deleteAccount("acc-1");
    expect(await accounts.findAccount("acc-1")).toBeNull();
  });
});

describe("the forum name", () => {
  it("is absent until claimed — an account that only plays has no handle", async () => {
    const accounts = await import("./accounts");
    const a = await accounts.createAccount({});
    expect(a.handle).toBeUndefined();

    expect(await accounts.claimHandle(a.id, "Tokenwright")).toBe(true);
    expect((await accounts.findAccount(a.id))!.handle).toBe("Tokenwright");
  });

  it("is claimed once and never renamed", async () => {
    const accounts = await import("./accounts");
    const a = await accounts.createAccount({});
    await accounts.claimHandle(a.id, "First");
    // A second claim is refused rather than silently overwriting — a poster who
    // can be renamed has no reputation to build.
    expect(await accounts.claimHandle(a.id, "Second")).toBe(false);
    expect((await accounts.findAccount(a.id))!.handle).toBe("First");
  });

  it("is unique, case-insensitively", async () => {
    const accounts = await import("./accounts");
    const a = await accounts.createAccount({});
    const b = await accounts.createAccount({});
    expect(await accounts.claimHandle(a.id, "Warlord")).toBe(true);
    expect(await accounts.claimHandle(b.id, "WARLORD")).toBe(false);
    expect(await accounts.findAccountByHandle("warlord")).toMatchObject({ id: a.id });
  });
});

describe("one empire per account per age", () => {
  const world = (players: Record<string, { id: string; accountId?: string; name: string }>) =>
    ({ players }) as unknown as World;

  it("finds the empire this account holds, and only theirs", () => {
    const w = world({
      p1: { id: "p1", accountId: "acc-a", name: "Alpha" },
      p2: { id: "p2", accountId: "acc-b", name: "Beta" },
      bot: { id: "bot", name: "Bot" }, // bots carry no account
    });
    expect(playerIdForAccount(w, "acc-a")).toBe("p1");
    expect(playerIdForAccount(w, "acc-b")).toBe("p2");
    expect(playerIdForAccount(w, "acc-c")).toBeNull();
  });

  it("refuses a second empire for the same account", async () => {
    const { runCommand } = await import("./pipeline");

    const first = await runCommand("e1", "createEmpire", {
      name: "Alpha",
      race: "human",
      accountId: "acc-a",
    });
    expect(first.ok).toBe(true);

    const second = await runCommand("e2", "createEmpire", {
      name: "Beta",
      race: "elf",
      accountId: "acc-a",
    });
    expect(second.ok).toBe(false);
    expect(second.message).toMatch(/already rule Alpha/i);
  });

  it("lets a DIFFERENT account found in the same age", async () => {
    const { runCommand } = await import("./pipeline");
    await runCommand("e1", "createEmpire", { name: "Alpha", race: "human", accountId: "acc-a" });
    const other = await runCommand("e2", "createEmpire", {
      name: "Beta",
      race: "elf",
      accountId: "acc-b",
    });
    expect(other.ok).toBe(true);
  });

  it("refuses a founding with no account at all", async () => {
    const { runCommand } = await import("./pipeline");
    const r = await runCommand("e1", "createEmpire", { name: "Nobody", race: "human" });
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/sign in/i);
  });

  it("frees the account when the age is sealed", async () => {
    const { runCommand } = await import("./pipeline");
    const { eraReset } = await import("./world");
    const { getWorld } = await import("./world");

    await runCommand("e1", "createEmpire", { name: "Alpha", race: "human", accountId: "acc-a" });
    const before = await getWorld({ forceReload: true });
    expect(playerIdForAccount(before, "acc-a")).toBe("e1");

    // The rule reads the world, and the world is rebuilt — so next age the same
    // account founds again, with a new name and race, and nothing had to be
    // swept to make that true.
    const fresh = eraReset(before);
    expect(playerIdForAccount(fresh, "acc-a")).toBeNull();
  });
});
