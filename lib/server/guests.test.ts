// Guests, API keys and the claim — spec/auth.md §3–§5.
//
// Runs against the FILE store (no Supabase env in the test process).

import fs from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { newEmpire } from "../engine";
import { decodeClaim, encodeClaim } from "./claim";
import { listedPlayers, visibleTo } from "./listed";
import { GUEST_COMMANDS, GUEST_REFUSAL, INTERNAL_COMMANDS, applyOneCommand } from "./pipeline";
import type { World } from "./store";
import { expireGuests, seedWorld, updateCrown } from "./world";

const tmp = `/tmp/woe-guests-test-${process.pid}`;

beforeEach(() => {
  vi.resetModules();
  const g = globalThis as Record<string, unknown>;
  delete g.__woeForum;
  delete g.__woeKeys;
  delete g.__woeOperators;
  fs.rmSync(tmp, { recursive: true, force: true });
  vi.spyOn(process, "cwd").mockReturnValue(tmp);
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** A guest "G", a saved empire "S", and a second saved empire "T". */
function world(): World {
  const w = seedWorld();
  const tick = w.meta.tickNumber;
  const mk = (id: string, name: string, accountId: string, guest: boolean) => {
    const p = newEmpire({ id, name, race: "human", joinedAtTick: tick });
    p.accountId = accountId;
    if (guest) p.guest = true;
    return p;
  };
  w.players = {
    G: mk("G", "Guestholm", "acc-g", true),
    S: mk("S", "Savedkeep", "acc-s", false),
    T: mk("T", "Thirdmoor", "acc-t", false),
  };
  w.clans = {};
  return w;
}

const run = (w: World, who: string, name: string, args: Record<string, unknown> = {}) =>
  applyOneCommand(w, who, name, args).result;

describe("a guest reaches no further than their own walls", () => {
  it("is refused everything that touches another player or speaks in public", () => {
    const w = world();
    for (const cmd of [
      "attack", "covert", "marketPost", "marketBuy", "marketCancel", "chat",
      "clanCreate", "clanRequestJoin", "clanGift", "clanDeposit", "vacation",
      "queueBuild", "orderAdd",
    ]) {
      const r = run(w, "G", cmd, { targetId: "S" });
      expect(r.ok, cmd).toBe(false);
      expect(r.message, cmd).toBe(GUEST_REFUSAL);
      expect(r.guestBlocked, cmd).toBe(true);
    }
  });

  it("may still run its own realm", () => {
    const w = world();
    // The guest gate must not be what stops these; whatever the engine says
    // about cost is the engine's business.
    for (const cmd of ["setTax", "build", "assignWorkers", "blackMarketSell", "trainTroops", "setResearch"]) {
      expect(run(w, "G", cmd, {}).guestBlocked, cmd).toBeUndefined();
    }
    expect(run(w, "G", "setTax", { rate: 0.4 }).ok).toBe(true);
  });

  it("is closed by default — a command nobody listed is refused", () => {
    const w = world();
    expect(run(w, "G", "someCommandAddedNextYear").guestBlocked).toBe(true);
    // …and the same command is merely unknown to a saved empire.
    expect(run(w, "S", "someCommandAddedNextYear").guestBlocked).toBeUndefined();
  });

  it("never lists a command that moves value to another player", () => {
    for (const cmd of GUEST_COMMANDS) {
      expect(cmd, cmd).not.toMatch(/^(attack|covert|chat|market|clan|vacation|queue|order|grantCharter)/);
    }
  });
});

describe("a guest's kingdom is not there for anyone else", () => {
  it("is absent from every public listing", () => {
    const w = world();
    expect(listedPlayers(w).map((p) => p.id).sort()).toEqual(["S", "T"]);
  });

  it("is visible to its own ruler and to nobody else", () => {
    const w = world();
    expect(visibleTo(w.players.G, "G")).toBe(true);
    expect(visibleTo(w.players.G, "S")).toBe(false);
    expect(visibleTo(w.players.S, "G")).toBe(true);
    expect(visibleTo(undefined, "S")).toBe(false);
  });

  it("cannot be attacked, scouted or spied on — it does not exist", () => {
    const w = world();
    for (const cmd of ["attack", "covert"]) {
      const r = run(w, "S", cmd, { targetId: "G", mode: "raid", op: "surveyResources", agents: 5, turns: 5 });
      expect(r.ok, cmd).toBe(false);
      expect(r.message, cmd).toMatch(/no such empire/i);
    }
  });

  it("never holds the crown, however strong", () => {
    const w = world();
    w.players.G.army.footmen = { light: 500_000, medium: 0, heavy: 0 };
    updateCrown(w);
    expect(w.meta.crownHolderId).not.toBe("G");
  });
});

describe("saving a kingdom", () => {
  it("passes the empire to the account that signed in, and opens the realm", () => {
    const w = world();
    const r = run(w, "G", "claimEmpire", { accountId: "acc-new" });
    expect(r.ok).toBe(true);
    expect(w.players.G.accountId).toBe("acc-new");
    expect(w.players.G.guest).toBe(false);
    // No longer refused at the guest gate.
    expect(run(w, "G", "chat", { channel: "dm:S", body: "hello" }).guestBlocked).toBeUndefined();
    expect(listedPlayers(w).some((p) => p.id === "G")).toBe(true);
  });

  it("is refused when that account already rules an empire this age", () => {
    const w = world();
    const r = run(w, "G", "claimEmpire", { accountId: "acc-s" });
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/already rules Savedkeep/i);
    expect(w.players.G.guest).toBe(true);
    expect(w.players.G.accountId).toBe("acc-g");
  });

  it("cannot be used to steal a saved empire", () => {
    const w = world();
    const r = run(w, "S", "claimEmpire", { accountId: "acc-thief" });
    expect(r.ok).toBe(false);
    expect(w.players.S.accountId).toBe("acc-s");
  });

  it("is the server's command, never a client's", () => {
    expect(INTERNAL_COMMANDS.has("claimEmpire")).toBe(true);
  });
});

describe("a guest has as long as the newcomer shield", () => {
  it("survives until the shield runs out, then is deleted and noted for the sweep", () => {
    const w = world();
    w.meta.tickNumber = w.players.G.shieldUntilTick - 1;
    expect(expireGuests(w)).toBe(0);
    expect(w.players.G).toBeDefined();

    w.meta.tickNumber = w.players.G.shieldUntilTick;
    expect(expireGuests(w)).toBe(1);
    expect(w.players.G).toBeUndefined();
    expect(w.meta.expiredGuestAccounts).toEqual(["acc-g"]);
  });

  it("never touches a saved empire whose shield has lapsed", () => {
    const w = world();
    w.meta.tickNumber = w.players.S.shieldUntilTick + 1000;
    w.players.G.shieldUntilTick = w.meta.tickNumber + 10; // keep the guest alive
    expect(expireGuests(w)).toBe(0);
    expect(Object.keys(w.players).sort()).toEqual(["G", "S", "T"]);
  });

  it("founds a guest only when the caller says so, never by default", () => {
    const w = world();
    applyOneCommand(w, "N1", "createEmpire", { name: "Plainfield", race: "elf", accountId: "acc-1" });
    applyOneCommand(w, "N2", "createEmpire", { name: "Guestfield", race: "elf", accountId: "acc-2", guest: true });
    // A truthy string from a form is not `true`.
    applyOneCommand(w, "N3", "createEmpire", { name: "Formfield", race: "elf", accountId: "acc-3", guest: "true" });
    expect(w.players.N1.guest).toBeUndefined();
    expect(w.players.N2.guest).toBe(true);
    expect(w.players.N3.guest).toBeUndefined();
  });
});

describe("the claim cookie", () => {
  it("round-trips the guest it names", () => {
    expect(decodeClaim(encodeClaim("acc-g"))).toBe("acc-g");
  });

  it("refuses a forged, edited or malformed value", () => {
    const good = encodeClaim("acc-g");
    const [, expires, mac] = good.split(".");
    // Naming someone ELSE's guest account with a signature made for your own.
    expect(decodeClaim(`acc-victim.${expires}.${mac}`)).toBeNull();
    expect(decodeClaim(`acc-g.${Number(expires) + 60_000}.${mac}`)).toBeNull();
    expect(decodeClaim(`acc-g.${expires}.${"0".repeat(mac.length)}`)).toBeNull();
    expect(decodeClaim("acc-g")).toBeNull();
    expect(decodeClaim("")).toBeNull();
    expect(decodeClaim(undefined)).toBeNull();
  });

  it("expires", () => {
    const then = Date.now() - 16 * 60 * 1000;
    expect(decodeClaim(encodeClaim("acc-g", then))).toBeNull();
  });
});

describe("API keys", () => {
  it("are stored as a hash and resolve only by the secret", async () => {
    const keys = await import("./apiKeys");
    const { key, secret } = await keys.mintKey({ kind: "player", accountId: "acc-s", label: "laptop" });
    expect(secret).toMatch(/^woe_[0-9a-f]{40}$/);
    expect(await keys.findKey(secret)).toMatchObject({ id: key.id, accountId: "acc-s" });
    expect(await keys.findKey(`${secret}0`)).toBeNull();
    expect(await keys.findKey("hunter2")).toBeNull();
    // The secret is nowhere on disk.
    const onDisk = fs.readFileSync(`${tmp}/data/keys.json`, "utf8");
    expect(onDisk).not.toContain(secret);
    expect(onDisk).toContain(keys.hashKey(secret));
  });

  it("carry a prefix that says what they are", async () => {
    const keys = await import("./apiKeys");
    expect(keys.newKeySecret("agent")).toMatch(/^woe_agent_[0-9a-f]{40}$/);
    expect(keys.newKeySecret("operator")).toMatch(/^woe_op_[0-9a-f]{40}$/);
  });

  it("stop working the moment they are revoked — and only by their owner", async () => {
    const keys = await import("./apiKeys");
    const { key, secret } = await keys.mintKey({ kind: "player", accountId: "acc-s" });
    await keys.revokeKey(key.id, "acc-someone-else");
    expect(await keys.findKey(secret)).not.toBeNull();
    await keys.revokeKey(key.id, "acc-s");
    expect(await keys.findKey(secret)).toBeNull();
    expect(await keys.listKeysForAccount("acc-s")).toEqual([]);
  });
});

describe("who an API key is", () => {
  it("is the saved account it was minted for", async () => {
    const accounts = await import("./accounts");
    const keys = await import("./apiKeys");
    const { keyActor } = await import("./identity");
    await accounts.createAccount({ id: "acc-s", verified: true });
    const { secret } = await keys.mintKey({ kind: "player", accountId: "acc-s" });
    expect(await keyActor(secret)).toMatchObject({ accountId: "acc-s", kind: "human", verified: true, via: "key" });
    expect(await keyActor("woe_" + "0".repeat(40))).toBeNull();
  });

  it("an operator key cannot play", async () => {
    const keys = await import("./apiKeys");
    const ops = await import("./operators");
    const { keyActor } = await import("./identity");
    const op = await ops.createOperator("bot server");
    const { secret } = await keys.mintKey({ kind: "operator", operatorId: op.id });
    expect(await keyActor(secret)).toBeNull();
  });

  it("an agent key dies with its operator — no fan-out", async () => {
    const accounts = await import("./accounts");
    const keys = await import("./apiKeys");
    const ops = await import("./operators");
    const { keyActor } = await import("./identity");
    const op = await ops.createOperator("bot server");
    const bot = await accounts.createAccount({ kind: "agent", operatorId: op.id });
    const { secret } = await keys.mintKey({ kind: "agent", accountId: bot.id });
    expect(await keyActor(secret)).toMatchObject({ accountId: bot.id, kind: "agent", via: "key" });
    await ops.revokeOperator(op.id);
    // The key row was never touched; the operator's row is what it is checked against.
    expect(await keys.findKey(secret)).not.toBeNull();
    expect(await keyActor(secret)).toBeNull();
  });
});
