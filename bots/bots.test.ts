import { describe, expect, it } from "vitest";
import { CHARACTERS, dealCharacters } from "./character";
import { Store } from "./db";
import { foundMissing } from "./founder";
import { SandboxGame } from "./game/sandbox";
import { PLAYBOOKS } from "./playbooks";
import { entry } from "./playbooks/catalogue";
import { runSession, type SessionDeps } from "./session";
import { asleepAt, nextRegular } from "./scheduler";
import type { BotRow } from "./types";

function rngOf(seed: number) {
  let a = seed;
  return () => {
    a = (a * 1664525 + 1013904223) >>> 0;
    return a / 4294967296;
  };
}

async function world(bots: number, botClans = 0, botClanSize = 4) {
  const game = new SandboxGame();
  game.plan = { bots, botClans, botClanSize };
  const db = new Store();
  let now = Date.parse(game.world.meta.lastTickAt);
  const deps: SessionDeps = { game, db, brainFor: () => null, now: () => now };
  await foundMissing(game, db, { guideShare: 0, rng: rngOf(7), now: () => now });
  return {
    game,
    db,
    deps,
    advance(ticks: number) {
      now += ticks * 600_000;
      game.tick(ticks, now);
    },
    now: () => now,
  };
}

describe("characters", () => {
  it("deals exact thirds", () => {
    const dealt = dealCharacters(99, rngOf(1));
    for (const t of ["friendly", "neutral", "angry"] as const) {
      expect(dealt.filter((c) => c.temper === t)).toHaveLength(33);
    }
    expect(CHARACTERS.neutral.grudgeHelpAt).toBe(10);
    expect(CHARACTERS.neutral.grudgeRetaliateAt).toBe(20);
  });
});

describe("the schedule", () => {
  const bot = { wakeOffsetMin: 0 } as BotRow;
  it("logs in 4–5 times a day normally and 10–12 under the clock", () => {
    for (const [mode, lo, hi] of [["normal", 3.5, 5.5], ["clock", 9.5, 12.5]] as const) {
      const rng = rngOf(3);
      let t = 0;
      let logins = 0;
      while (t < 30 * 86_400_000) {
        t = nextRegular(bot, mode, t, rng);
        logins++;
      }
      expect(logins / 30).toBeGreaterThan(lo);
      expect(logins / 30).toBeLessThan(hi);
    }
  });
  it("never schedules an ordinary login inside the bot's night", () => {
    const rng = rngOf(9);
    let t = 0;
    for (let i = 0; i < 200; i++) {
      t = nextRegular(bot, "normal", t, rng);
      expect(asleepAt(bot, t, 7)).toBe(0);
    }
  });
});

describe("founding", () => {
  it("founds the plan, swears the clan bots and names one founder a clan", async () => {
    const w = await world(12, 2, 4);
    const bots = w.db.bots();
    expect(bots).toHaveLength(12);
    expect(bots.filter((b) => b.spokenFor === "botclan-1")).toHaveLength(4);
    expect(bots.filter((b) => b.spokenFor === "botclan-2")).toHaveLength(4);
    expect(bots.filter((b) => b.founder)).toHaveLength(2);
    expect(Object.values(w.game.world.players).filter((p) => p.isAgent)).toHaveLength(12);
    // Founding again changes nothing.
    await foundMissing(w.game, w.db, { guideShare: 0, rng: rngOf(8), now: w.now });
    expect(w.db.bots()).toHaveLength(12);
  });
});

describe("a bot on the rules alone", () => {
  it("agrees with the catalogue on every playbook it has", () => {
    for (const p of PLAYBOOKS) {
      const e = entry(p.id);
      expect({ key: p.key, title: p.title, group: p.group, tier: p.tier }, `playbook ${p.id}`).toEqual({
        key: e.key,
        title: e.title,
        group: e.group,
        tier: e.tier,
      });
    }
  });

  it("has unique playbook ids and keys", () => {
    expect(new Set(PLAYBOOKS.map((p) => p.id)).size).toBe(PLAYBOOKS.length);
    expect(new Set(PLAYBOOKS.map((p) => p.key)).size).toBe(PLAYBOOKS.length);
  });

  it("grows, feeds its people and never starves over five days", async () => {
    const w = await world(3);
    const start = Object.values(w.game.world.players)
      .filter((p) => p.isAgent)
      .map((p) => ({ id: p.id, pop: p.idlePeasants }));
    for (let t = 0; t < 5 * 144; t += 30) {
      for (const bot of w.db.bots()) {
        const r = await runSession(w.deps, w.db.bot(bot.botId)!);
        expect(r.end).toBe("done");
      }
      w.advance(30);
    }
    for (const s of start) {
      const p = w.game.world.players[s.id];
      expect(p.starving, `${p.name} starving`).toBe(false);
      expect(p.buildings.grange ?? 0, `${p.name} grange`).toBeGreaterThanOrEqual(1);
      expect(p.buildings.walls ?? 0).toBeGreaterThanOrEqual(1);
      const pop = p.idlePeasants + Object.values(p.workers).reduce((a, b) => a + b, 0);
      expect(pop, `${p.name} civilians`).toBeGreaterThan(100);
      expect(p.exam?.paid, `${p.name} exam`).toBe(true);
    }
    const sessions = w.db.sessions(w.db.bots()[0].botId, 50);
    expect(sessions.length).toBeGreaterThan(0);
    expect(sessions[0].brain).toBe("rules");
  });

  it("comes back later when the game is away, and plays on when it returns", async () => {
    const w = await world(1);
    const bot = w.db.bots()[0];
    w.game.down = true;
    const r = await runSession(w.deps, bot);
    expect(r.end).toBe("game-down");
    expect(w.db.bot(bot.botId)!.nextLoginMs).toBeGreaterThan(w.now());
    w.game.down = false;
    expect((await runSession(w.deps, w.db.bot(bot.botId)!)).end).toBe("done");
  });
});
