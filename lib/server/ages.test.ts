// Ages from end to end (spec/ages.md §9, "Proof"), against the FILE store —
// the same path a local machine takes. Opening an age freezes its rules and the
// game charges and shows them; changing the compiled default moves nothing in
// an open age; amendments land and are logged; ending seals (a beta does not);
// deleting leaves no trace and, for the age in play, nothing open.

import fs from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chronicleOf } from "../testing/logs";

const tmp = `/tmp/woe-ages-test-${process.pid}`;

beforeEach(() => {
  vi.resetModules();
  const g = globalThis as Record<string, unknown>;
  for (const k of ["__woeAges", "__woeAgesAt", "__woeWorld", "__woeWorldLoadedAt", "__woeWorldId", "__woeBetween", "__woeForum"]) delete g[k];
  fs.rmSync(tmp, { recursive: true, force: true });
  vi.spyOn(process, "cwd").mockReturnValue(tmp);
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function load() {
  const ages = await import("./ages");
  const life = await import("./ageLifecycle");
  const world = await import("./world");
  const store = await import("./store");
  const rules = await import("../constants/rules");
  const constants = await import("../constants");
  const pipeline = await import("./pipeline");
  return { ages, life, world, store, rules, constants, pipeline };
}

const found = async (m: Awaited<ReturnType<typeof load>>, id: string, account: string) =>
  m.pipeline.runCommand(id, "createEmpire", { name: id, race: "human", accountId: account });

/** A draft with the newcomer shield set apart from the default. */
async function draftWithShield(m: Awaited<ReturnType<typeof load>>, name: string, hours: number, beta = false) {
  const d = await m.ages.createDraft({ name, beta });
  d.rules = { schema: 1, values: { ...m.rules.normalizeRules(d.rules), NEWCOMER_SHIELD_HOURS: hours } };
  await m.ages.saveDraft(d);
  return d;
}

describe("an age, from draft to deletion", () => {
  it("local play opens a first age by itself, on the compiled rules", async () => {
    const m = await load();
    const w = await m.world.getWorld();
    expect(w.meta.betweenAges).toBeUndefined();
    const all = await m.ages.listAges({ fresh: true });
    expect(all).toHaveLength(1);
    expect(all[0].status).toBe("open");
    expect(m.rules.diffRules(m.rules.currentRules())).toEqual({});
  });

  it("opening freezes the age's rules: the game charges them and says them", async () => {
    const m = await load();
    await m.world.getWorld();
    const firstAge = (await m.ages.listAges({ fresh: true }))[0];
    const draft = await draftWithShield(m, "The Second Dawn", 100);
    await m.life.endAge(firstAge.id);
    await m.life.openAge(draft.id);

    const w = await m.world.getWorld({ forceReload: true });
    expect(w.meta.eraName).toBe("The Second Dawn");
    expect(w.meta.tickNumber).toBe(0);
    expect(m.constants.NEWCOMER_SHIELD_HOURS).toBe(100); // in force
    expect(chronicleOf(w)?.[0].text).toMatch(/100-hour shield/); // said

    const r = await found(m, "keyholt", "acc-1");
    expect(r.ok).toBe(true);
    const p = (await m.world.getWorld({ forceReload: true })).players.keyholt;
    expect(p.shieldUntilTick).toBe(100 * m.constants.TICKS_PER_HOUR); // charged
  });

  it("a new compiled default does not move an open age: its own ruleset is put back in force", async () => {
    const m = await load();
    await m.world.getWorld();
    const firstAge = (await m.ages.listAges({ fresh: true }))[0];
    const draft = await draftWithShield(m, "The Held Age", 100);
    await m.life.endAge(firstAge.id);
    await m.life.openAge(draft.id);
    // A fresh process — a redeploy — starts on the compiled defaults…
    m.rules.resetRules();
    expect(m.constants.NEWCOMER_SHIELD_HOURS).toBe(m.rules.DEFAULT_RULES.NEWCOMER_SHIELD_HOURS);
    // …and its first read of the world puts the age's frozen rules back.
    await m.world.getWorld({ forceReload: true });
    expect(m.constants.NEWCOMER_SHIELD_HOURS).toBe(100);
  });

  it("an amendment changes a running age at once, bumps its version and is logged", async () => {
    const m = await load();
    await m.world.getWorld();
    const age = (await m.ages.listAges({ fresh: true }))[0];
    await expect(m.ages.amendAge(age.id, { GOLD_PER_CIVILIAN_AT_FULL_TAX: 60 }, "")).rejects.toThrow(/why/i);
    const a = await m.ages.amendAge(age.id, { GOLD_PER_CIVILIAN_AT_FULL_TAX: 60 }, "Gold was too scarce");
    expect(a.changes).toEqual([{ path: "GOLD_PER_CIVILIAN_AT_FULL_TAX", from: 50, to: 60 }]);
    const after = await m.ages.getAge(age.id);
    expect(after?.rulesVersion).toBe(2);
    expect(after?.amendments).toHaveLength(1);
    expect(m.constants.GOLD_PER_CIVILIAN_AT_FULL_TAX).toBe(60);
  });

  it("ending seals the age into the Annals and freezes its world; a beta leaves no page", async () => {
    const m = await load();
    await m.world.getWorld();
    const first = (await m.ages.listAges({ fresh: true }))[0];
    await found(m, "keyholt", "acc-1");
    await m.life.endAge(first.id);
    const w = await m.world.getWorld({ forceReload: true });
    expect(w.meta.endedAt).toBeTruthy();
    expect(m.world.ticksDue(w, new Date(Date.now() + 86_400_000))).toBe(0);
    expect((await m.pipeline.runCommand("keyholt", "setTax", { rate: 0.3 })).ok).toBe(false);
    expect(await m.ages.sealedAnnals()).toHaveLength(1);

    const beta = await m.ages.createDraft({ name: "The Beta", beta: true });
    await m.life.openAge(beta.id);
    await m.life.endAge(beta.id);
    expect(await m.ages.sealedAnnals()).toHaveLength(1); // still only the first
  });

  it("only one age is open at a time", async () => {
    const m = await load();
    await m.world.getWorld();
    const d = await m.ages.createDraft({ name: "Too Soon", beta: false });
    await expect(m.life.openAge(d.id)).rejects.toThrow(/still open/);
  });

  it("deleting the age in play leaves nothing open: an empty, closed world that refuses everything", async () => {
    const m = await load();
    await m.world.getWorld();
    const first = (await m.ages.listAges({ fresh: true }))[0];
    await found(m, "keyholt", "acc-1");
    const file = `${tmp}/data/world-${first.worldId?.replace(/[^a-zA-Z0-9-]/g, "_")}.json`;
    expect(fs.existsSync(file)).toBe(true);
    await m.life.deleteAge(first.id);
    expect(fs.existsSync(file)).toBe(false);
    expect(await m.ages.listAges({ fresh: true })).toHaveLength(0);
    const w = await m.world.getWorld({ forceReload: true });
    expect(w.meta.betweenAges).toBe(true);
    expect(Object.keys(w.players)).toHaveLength(0);
    const r = await found(m, "late", "acc-2");
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/No age is open/);
  });
});
